/** @vitest-environment jsdom */
import {
  MockError,
  ValidationError,
  createFetchTransport,
  defineApi,
  mockFiles,
} from "@apixa/core";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { useResourceMutation } from "../../packages/react/src/use-resource-mutation.js";
import { newClient, wrap } from "../helpers/query.js";

/**
 * Retries and idempotency across Core, Mocking, Files and TanStack. What the implementation
 * provides today, and what it deliberately does not:
 *
 * - Core retries only transient transport failures, and only for methods in `retry.methods`. A
 *   mocked call has no transport, so Core never retries it: a failing mock runs once.
 * - A failed managed mock write (validation, abort, store refusal, handler throw) changes no record,
 *   id or virtual file, so an opt-in TanStack mutation retry of it has no side effect.
 * - A mock write that commits and then fails (for example `schema.response`, documented) is not
 *   undone. A TanStack retry then writes again. The mock receives an `Idempotency-Key` but does not
 *   deduplicate on it; only a real backend can.
 */

afterEach(cleanup);

const png = (bytes = 4) => new File([new Uint8Array(bytes)], "p.png", { type: "image/png" });

function mutationHook<R extends object>(resource: R, retry: number) {
  const client = newClient();
  const { result } = renderHook(
    () =>
      useResourceMutation(resource, {
        queryKey: ["r"],
        mutations: { create: { retry, retryDelay: 0 } } as never,
      }),
    { wrapper: wrap(client) },
  );
  return { client, result };
}

describe("Core retry and mocked calls", () => {
  it("a mocked failure is never retried by Core, even with POST in retry.methods", async () => {
    let runs = 0;
    const api = defineApi({
      baseURL: "https://api.example.test",
      retry: { count: 3, methods: ["GET", "POST"] },
      resources: {
        jobs: {
          path: "/jobs",
          mock: [{ id: 1 }],
          operations: {
            start: {
              method: "POST",
              path: "/start",
              mock: ({ store }: { store: { create(input: object): unknown } }) => {
                runs++;
                store.create({ run: runs });
                throw new Error("handler failed after a draft write");
              },
            },
          },
        },
      },
    });
    await expect(api.jobs.start({})).rejects.toThrow("handler failed");
    expect(runs).toBe(1);
    expect(await api.jobs.count()).toBe(1); // the draft write was discarded
  });

  it("live default: a failing POST is sent once (no retry without retry.methods)", async () => {
    let posts = 0;
    const api = defineApi({
      baseURL: "https://api.example.test",
      transport: createFetchTransport((async () => {
        posts++;
        return new Response("busy", { status: 503 });
      }) as unknown as typeof fetch),
      resources: { jobs: { path: "/jobs", fileFields: ["file"] } },
    });
    await expect(api.jobs.create({ file: png() } as never)).rejects.toThrow();
    expect(posts).toBe(1);
  });
});

describe("TanStack mutation retry over a mocked file write", () => {
  type Item = { id: number; file?: string | null };

  it("failures before the commit are retried without writing a record, an id or a file", async () => {
    const api = defineApi<{ items: Item }>()({
      baseURL: "https://api.example.test",
      resources: {
        items: { path: "/items", fileFields: { file: { maxSize: 2 } }, mock: [{ id: 1 }] },
      },
    });
    const { client, result } = mutationHook(api.items, 2);
    let failure: unknown;
    await act(async () => {
      await result.current.create({ file: png(10) }).catch((e: unknown) => (failure = e));
    });
    expect(failure).toBeInstanceOf(ValidationError);
    expect(client.getMutationCache().getAll()[0]!.state.failureCount).toBe(3);
    expect(await api.items.getAll()).toEqual([{ id: 1 }]);
    expect(mockFiles(api).size).toBe(0);
    expect((await api.items.create({})).id).toBe(2); // no id was consumed
  });

  it("a store refusal (duplicate id) is retried without staging any file", async () => {
    const api = defineApi<{ items: Item }>()({
      baseURL: "https://api.example.test",
      resources: { items: { path: "/items", fileFields: ["file"], mock: [{ id: 1 }] } },
    });
    const { result } = mutationHook(api.items, 2);
    let failure: unknown;
    await act(async () => {
      await result.current.create({ id: 1, file: png() }).catch((e: unknown) => (failure = e));
    });
    expect((failure as MockError).code).toBe("MOCK_DUPLICATE_ID");
    expect(mockFiles(api).size).toBe(0);
    expect(await api.items.count()).toBe(1);
  });

  it("documented difference: a write that committed before failing is written again on each retry", async () => {
    const api = defineApi({
      baseURL: "https://api.example.test",
      resources: {
        items: {
          path: "/items",
          fileFields: ["file"],
          mock: [{ id: 1, file: null }],
          // Type-compatible with the records, but always rejects at runtime: the write commits first.
          schema: {
            response: z.object({ id: z.number(), file: z.string().nullable() }).refine(() => false),
          },
        },
      },
    });
    const { result } = mutationHook(api.items, 2);
    await act(async () => {
      await result.current.create({ file: png() } as never).catch(() => undefined);
    });
    // Three attempts, three committed rows, each owning its own file: duplicates, but no orphan.
    // (`getAll` fails the same response schema, so the store is read through count and files.)
    expect(await api.items.count()).toBe(4);
    const files = mockFiles(api).list();
    expect(files).toHaveLength(3);
    expect(new Set(files.map((meta) => meta.ref)).size).toBe(3);
  });

  it("documented difference: the mock receives the Idempotency-Key but does not deduplicate on it", async () => {
    const keys: Array<string | null> = [];
    const api = defineApi({
      baseURL: "https://api.example.test",
      middleware: {
        onRequest: [
          (request: { headers: Headers }) => {
            keys.push(request.headers.get("idempotency-key"));
          },
        ],
      },
      resources: {
        items: { path: "/items", mock: [{ id: 1 }], operations: { create: { idempotency: true } } },
      },
    });
    await api.items.create({}, { idempotencyKey: "same-key" });
    await api.items.create({}, { idempotencyKey: "same-key" });
    expect(keys).toEqual(["same-key", "same-key"]);
    expect(await api.items.count()).toBe(3);
  });
});
