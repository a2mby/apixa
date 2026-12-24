import { defineApi, mockFiles, SchemaValidationError } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";

/**
 * TX-01. A mock mutation behaves like a server: it commits once the handler has run and the managed
 * data is valid. Everything the *client* then does with the response (size limits, schema,
 * middleware) can fail the call but cannot undo the mutation. Everything before that point rolls
 * back.
 */
const Strict = z.object({ id: z.number(), name: z.string(), strict: z.literal(true) });
const seed = () => [{ id: 1, name: "Ada" }];

function setup() {
  const gate: { release: () => void; promise: Promise<void> } = {} as never;
  gate.promise = new Promise<void>((r) => {
    gate.release = r;
  });
  const api = defineApi({
    baseURL: "https://example.test",
    resources: {
      users: {
        path: "/users",
        fileFields: ["avatar"] as never,
        mock: seed(),
        operations: {
          // builtin create, but the client's response contract cannot be met by the record
          create: { schema: { response: Strict } },
          // handler-level failures (before commit)
          boom: {
            kind: "write",
            method: "POST",
            path: "/boom",
            mock: ({ store }: { store: { create(r: object): unknown } }) => {
              store.create({ id: 10, name: "ghost" });
              throw new Error("handler failed");
            },
          },
          // managed store validation failure after an earlier successful write in the same call
          duplicate: {
            kind: "write",
            method: "POST",
            path: "/duplicate",
            mock: ({ store }: { store: { create(r: object): unknown } }) => {
              store.create({ id: 11, name: "first" });
              store.create({ id: 1, name: "collides with the seed" });
              return { ok: true };
            },
          },
          // successful mutation whose handler result fails the client's response schema
          badShape: {
            kind: "write",
            method: "POST",
            path: "/bad-shape",
            schema: { response: z.object({ ok: z.literal(true) }) },
            mock: ({ store }: { store: { create(r: object): unknown } }) => {
              store.create({ id: 12, name: "kept" });
              // Deliberately off-contract: the handler result is typed against `schema.response`.
              return { ok: "nope" } as never;
            },
          },
          // successful mutation whose response middleware then throws
          hooked: {
            kind: "write",
            method: "POST",
            path: "/hooked",
            middleware: {
              onResponse: [
                () => {
                  throw new Error("middleware rejected the response");
                },
              ],
            },
            mock: ({ store }: { store: { create(r: object): unknown } }) => {
              store.create({ id: 15, name: "kept" });
              return { ok: true };
            },
          },
          // successful mutation whose response is larger than the client accepts
          tooBig: {
            kind: "write",
            method: "POST",
            path: "/too-big",
            responseType: "blob",
            maxResponseSize: 1,
            mock: ({ store }: { store: { create(r: object): unknown } }) => {
              store.create({ id: 13, name: "kept", avatar: new Blob(["bytes"]) });
              return new Blob(["too large"]);
            },
          },
          // reply type outside `responseAccept`: still judged before commit (semantics under review)
          wrongType: {
            kind: "write",
            method: "POST",
            path: "/wrong-type",
            responseType: "blob",
            responseAccept: ["application/pdf"],
            mock: ({ store }: { store: { create(r: object): unknown } }) => {
              store.create({ id: 16, name: "ghost" });
              return new Blob(["text"], { type: "text/plain" });
            },
          },
          // aborted after the handler finished, before commit
          slow: {
            kind: "write",
            method: "POST",
            path: "/slow",
            mock: async ({ store }: { store: { create(r: object): unknown } }) => {
              store.create({ id: 14, name: "pending" });
              await gate.promise;
              return { ok: true };
            },
          },
        },
      },
    },
  });
  return { api, gate };
}

const ids = async (api: ReturnType<typeof setup>["api"]) =>
  ((await api.users.getAll()) as { id: number }[]).map((row) => row.id);

describe("before commit: failures roll the whole call back", () => {
  it("a handler exception", async () => {
    const { api } = setup();
    await expect(api.users.boom({})).rejects.toThrow("handler failed");
    expect(await ids(api)).toEqual([1]);
  });

  it("a store validation failure (duplicate id) after an earlier write in the same call", async () => {
    const { api } = setup();
    await expect(api.users.duplicate({})).rejects.toMatchObject({ code: "MOCK_DUPLICATE_ID" });
    expect(await ids(api)).toEqual([1]);
  });

  it("a failing managed file operation", async () => {
    const { api } = setup();
    const broken = new Blob(["x"]);
    broken.arrayBuffer = () => Promise.reject(new Error("disk error"));
    await expect(api.users.create({ name: "Bob", avatar: broken } as never)).rejects.toThrow();
    expect(await ids(api)).toEqual([1]);
    expect(mockFiles(api)!.size).toBe(0);
  });

  it("a reply type outside responseAccept (kept before commit pending review)", async () => {
    const { api } = setup();
    await expect(api.users.wrongType({})).rejects.toMatchObject({ code: "VALIDATION" });
    expect(await ids(api)).toEqual([1]);
  });

  it("cancellation before commit", async () => {
    const { api, gate } = setup();
    const controller = new AbortController();
    const pending = api.users.slow({}, { signal: controller.signal }).catch((e: unknown) => e);
    await new Promise((r) => setTimeout(r, 5));
    controller.abort();
    gate.release();
    expect(((await pending) as Error).name).toBe("AbortError");
    await new Promise((r) => setTimeout(r, 5));
    expect(await ids(api)).toEqual([1]);
  });
});

describe("after commit: client-side response failures leave the mutation in place", () => {
  it("response schema failure on a builtin create", async () => {
    const { api } = setup();
    await expect(api.users.create({ name: "Bob" } as never)).rejects.toBeInstanceOf(
      SchemaValidationError,
    );
    expect(await ids(api)).toEqual([1, 2]);
  });

  it("response schema failure on a custom operation", async () => {
    const { api } = setup();
    await expect(api.users.badShape({})).rejects.toBeInstanceOf(SchemaValidationError);
    expect(await ids(api)).toEqual([1, 12]);
  });

  it("response middleware failure", async () => {
    const { api } = setup();
    await expect(api.users.hooked({})).rejects.toThrow("middleware rejected the response");
    expect(await ids(api)).toEqual([1, 15]);
  });

  it("a response larger than maxResponseSize, with its managed file reference intact", async () => {
    const { api } = setup();
    await expect(api.users.tooBig({})).rejects.toMatchObject({ code: "RESPONSE_TOO_LARGE" });
    const rows = (await api.users.getAll()) as { id: number; avatar?: string }[];
    expect(rows.map((row) => row.id)).toEqual([1, 13]);
    const ref = rows[1]!.avatar!;
    expect(mockFiles(api)!.has(ref)).toBe(true);
    expect(mockFiles(api)!.size).toBe(1);
  });

  it("later calls see the committed mutation and a consistent store", async () => {
    const { api } = setup();
    await api.users.badShape({}).catch(() => undefined);
    await api.users.badShape({}).catch((error: unknown) => error);
    expect(await ids(api)).toEqual([1, 12]);
  });
});
