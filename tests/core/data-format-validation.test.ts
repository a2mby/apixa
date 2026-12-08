import { ConfigError, defineApi, mockFiles } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";

/**
 * FILE-004b: a request that chooses its own encoding (`ctx.request({ dataFormat })`, a protocol
 * step) must choose `"json"` or `"multipart"`. Anything else is a `ConfigError` on live and mocked
 * resources alike; it never falls back to the automatic choice.
 */

const file = () => new File(["x"], "a.png", { type: "image/png" });

function build(mode: "live" | "mock", extra: Record<string, unknown> = {}) {
  const calls: unknown[] = [];
  const transport = createFakeTransport((request) => {
    calls.push(request);
    return { body: { id: 99 } };
  });
  const api = defineApi<{ items: { id: number } }>()({
    baseURL: "https://api.example.com",
    ...(mode === "live" ? { transport } : {}),
    resources: {
      items: {
        path: "/items",
        fileFields: ["avatar"],
        ...(mode === "mock" ? { mock: [{ id: 1, name: "Seed" }] } : {}),
        operations: {
          viaCtx: {
            kind: "write",
            run: (
              ctx: { request: (init: object) => Promise<unknown> },
              body: unknown,
              dataFormat?: unknown,
            ) => ctx.request({ method: "POST", path: "", body, dataFormat }),
          },
          ...extra,
        },
      },
    },
  } as never) as never as { items: Record<string, (...args: unknown[]) => Promise<unknown>> };
  return { api, calls, files: mode === "mock" ? mockFiles(api as never) : undefined };
}

describe.each(["live", "mock"] as const)("ctx.request dataFormat (%s)", (mode) => {
  it.each([
    ["an unknown word", "bogus"],
    ["a different case", "JSON"],
    ["multipart in another case", "Multipart"],
    ["an empty string", ""],
    ["null", null],
    ["a number", 5],
    ["an object", { format: "json" }],
    ["a boolean", false],
  ])("rejects %s with a ConfigError that names the valid values", async (_label, value) => {
    const { api, calls } = build(mode);
    const error = (await api.items.viaCtx!({ name: "a" }, value).catch((e) => e)) as ConfigError;
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.code).toBe("CONFIG");
    expect(error.message).toContain('must be "json" or "multipart"');
    expect(error.message).toContain("resources.items.operations.viaCtx");
    expect(calls).toHaveLength(0);
  });

  it("does not echo a rejected string value's type as the value of another type", async () => {
    const { api } = build(mode);
    const error = (await api.items.viaCtx!({ name: "a" }, 5).catch((e) => e)) as ConfigError;
    expect(error.message).toMatch(/got (a )?number/i);
    const named = (await api.items.viaCtx!({ name: "a" }, "bogus").catch((e) => e)) as ConfigError;
    expect(named.message).toContain('(got "bogus")');
  });

  it("rejects before any other check, even when the body is also invalid", async () => {
    const { api } = build(mode);
    const error = await api.items.viaCtx!({ n: 1n, avatar: file() }, "bogus").catch((e) => e);
    expect(error).toBeInstanceOf(ConfigError);
  });

  it("rejects without touching a mocked resource", async () => {
    const { api, files } = build(mode);
    await api.items.viaCtx!({ avatar: file() }, "bogus").catch(() => undefined);
    if (mode === "mock") {
      expect(files!.size).toBe(0);
      expect(((await api.items.create!({ name: "probe" })) as { id: number }).id).toBe(2);
    }
  });

  it("still accepts json and multipart, and an omitted dataFormat", async () => {
    const { api, calls } = build(mode);
    await expect(api.items.viaCtx!({ name: "a" }, "json")).resolves.toBeDefined();
    await expect(api.items.viaCtx!({ name: "a" }, "multipart")).resolves.toBeDefined();
    await expect(api.items.viaCtx!({ name: "a" })).resolves.toBeDefined();
    await expect(api.items.viaCtx!({ name: "a" }, undefined)).resolves.toBeDefined();
    if (mode === "live") {
      // What is sent, not just that the call resolved: json and the automatic choice are JSON text,
      // an explicit multipart is a form even though no file is in the body.
      const sent = (calls as Array<{ body: unknown }>).map((c) => c.body);
      expect(sent[0]).toBe('{"name":"a"}');
      expect(sent[1]).toBeInstanceOf(FormData);
      expect([...(sent[1] as FormData).entries()]).toEqual([["name", "a"]]);
      expect(sent[2]).toBe('{"name":"a"}');
      expect(sent[3]).toBe('{"name":"a"}');
    }
  });

  it("keeps the meaning of the valid values", async () => {
    const { api, calls } = build(mode);
    const asJson = (await api.items.viaCtx!({ avatar: file() }, "json").catch((e) => e)) as Error;
    expect(asJson.name).toBe("SerializationError"); // binary under json is still refused
    await expect(api.items.viaCtx!({ avatar: file() }, "multipart")).resolves.toBeDefined();
    if (mode === "live") {
      const form = (calls as Array<{ body: unknown }>)[0]!.body as FormData;
      expect(form).toBeInstanceOf(FormData);
      expect((form.get("avatar") as File).name).toBe("a.png");
    }
  });
});

describe("the same check covers the other ways to choose an encoding", () => {
  it("an operation definition still rejects an invalid dataFormat when the client is built", () => {
    expect(() =>
      build("live", { bad: { kind: "write", method: "POST", path: "/bad", dataFormat: "bogus" } }),
    ).toThrow(/must be "json" or "multipart" \(got "bogus"\)/);
  });

  it("an operation-level dataFormat on a read operation is still refused", () => {
    expect(() =>
      build("live", { bad: { kind: "read", method: "GET", path: "/bad", dataFormat: "json" } }),
    ).toThrow(/only write operations/);
  });

  it("a protocol step with an invalid dataFormat is rejected, not encoded automatically", async () => {
    const calls: unknown[] = [];
    const api = defineApi<Record<string, never>>()({
      baseURL: "https://api.example.com",
      transport: createFakeTransport((request) => {
        calls.push(request);
        return { body: { id: "s1" } };
      }),
      resources: {
        files: {
          path: "/files",
          fileFields: ["document"],
          operations: {
            upload: {
              kind: "write",
              method: "POST",
              path: "/upload",
              transfer: {
                strategy: "chunked",
                source: "document",
                chunkSize: 4,
                protocol: {
                  id: "synthetic",
                  version: 1,
                  emptyFile: "reject",
                  initiate: (ctx: { request: (init: object) => Promise<unknown> }) =>
                    ctx.request({
                      kind: "write",
                      method: "POST",
                      path: "/sessions",
                      body: { a: 1 },
                      dataFormat: "bogus",
                    }),
                  uploadPart: () => ({}),
                  complete: () => ({}),
                },
              },
            },
          },
        },
      },
    } as never) as never as { files: Record<string, (...args: unknown[]) => Promise<unknown>> };
    const error = await api.files.upload!({ document: new Blob(["0123456789"]) }).catch((e) => e);
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as Error).message).toContain('must be "json" or "multipart"');
    expect(calls).toHaveLength(0);
  });

  it("generated operations take no per-call dataFormat: it is not read and not a feature", async () => {
    const { api, calls } = build("live");
    await api.items.create!({ name: "a" }, { dataFormat: "multipart" });
    expect((calls[0] as { body: unknown }).body).toBe('{"name":"a"}'); // unchanged: JSON
  });
});
