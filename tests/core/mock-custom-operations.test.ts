import {
  ConfigError,
  HttpError,
  MockError,
  ParseError,
  ValidationError,
  defineApi,
} from "apixa/core";
import { describe, expect, it, vi } from "vitest";
import { protocolServer } from "../helpers/advanced-transfer-protocol.js";
import { createFakeTransport } from "../helpers/fake-transport.js";

/**
 * Custom operations on a mocked resource, beyond the per-feature files: the exact context a
 * declarative handler receives, serialized custom writes, function operations (each
 * `ctx.request()` is its own transaction; errors propagate unchanged; a kind mismatch rejects),
 * `ctx.transfer()` (never simulated), and the pagination contract a handler result must satisfy.
 * Behavior only; the call types are loosened on purpose (`as never`, `any`).
 */
type Row = { id: number; name: string; role: string };
const rows = (): Row[] => [
  { id: 1, name: "Ada", role: "admin" },
  { id: 2, name: "Bob", role: "editor" },
  { id: 3, name: "Cy", role: "viewer" },
  { id: 4, name: "Di", role: "admin" },
];

type Ops = Record<string, any>;
const BASE = "https://x.dev";

/** A transport that records every request it receives (a mocked resource must never use it). */
function silentNetwork() {
  const sent: string[] = [];
  const transport = createFakeTransport((request) => {
    sent.push(`${request.method} ${new URL(request.url).pathname}`);
    return { body: [] };
  });
  return { sent, transport };
}

function users(
  operations: Record<string, unknown>,
  resource: Record<string, unknown> = { mock: rows() },
  transport = silentNetwork().transport,
): Ops {
  const api = defineApi({
    baseURL: BASE,
    transport,
    resources: { users: { path: "/users", ...resource, operations } },
  } as never) as never as { users: Ops };
  return api.users;
}

describe("the context a declarative handler receives", () => {
  it("carries params (resource and operation), query, body, names and a live signal", async () => {
    // Everything is captured inside the handler: the context belongs to the call.
    let seen: any;
    const api = defineApi({
      baseURL: BASE,
      resources: {
        members: {
          path: "/orgs/:orgId/members",
          mock: rows(),
          operations: {
            rename: {
              kind: "write",
              method: "PATCH",
              path: "/:id/rename",
              mock: ({ params, query, body, resource, operation, signal, records, files }: any) => {
                seen = {
                  params,
                  query,
                  body,
                  resource,
                  operation,
                  isSignal: signal instanceof AbortSignal,
                  aborted: signal.aborted,
                  recordCount: records.length,
                  hasFiles: typeof files.has,
                };
                return { ok: true };
              },
            },
          },
        },
      },
    } as never) as never as { members: Ops };

    const result = await api.members.rename(
      { name: "Eve" },
      { params: { orgId: 7, id: 2 }, query: { note: "n" } },
    );

    expect(result).toEqual({ ok: true });
    expect(seen).toEqual({
      params: { orgId: 7, id: 2 },
      query: { note: "n" },
      body: { name: "Eve" },
      resource: "members",
      operation: "rename",
      isSignal: true,
      aborted: false,
      recordCount: 4,
      hasFiles: "function",
    });
  });
});

describe("concurrent custom writes", () => {
  const bump = {
    kind: "write",
    method: "POST",
    path: "/bump",
    mock: async ({ store, body }: any) => {
      const row = store.get(1);
      // Yield between the read and the write: unserialized calls would both read the same score.
      await Promise.resolve();
      await Promise.resolve();
      const next = store.patch(1, { score: row.score + 1 });
      if (body?.fail) throw new Error("boom");
      return next;
    },
  };
  const seed = () => ({ mock: [{ id: 1, name: "Ada", score: 0 }] });

  it("run one after another, so no read-modify-write is lost", async () => {
    const api = users({ bump }, seed());
    await Promise.all([api.bump({}), api.bump({}), api.bump({})]);
    expect((await api.getById(1)).score).toBe(3);
  });

  it("a failing call leaves its own draft out and loses none of the others", async () => {
    const api = users({ bump }, seed());
    const results = await Promise.allSettled([
      api.bump({}),
      api.bump({ fail: true }),
      api.bump({}),
    ]);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
    expect((results[1] as PromiseRejectedResult).reason).toMatchObject({ message: "boom" });
    expect((await api.getById(1)).score).toBe(2);
  });
});

describe("function operations on a mocked resource", () => {
  const operations = () => ({
    addThenFail: {
      kind: "write",
      run: async (ctx: any, body: Row) => {
        await ctx.request({ method: "POST", body });
        return ctx.request({ method: "PUT", body: [] });
      },
    },
    missing: { kind: "read", run: (ctx: any) => ctx.request({ path: "/99" }) },
    boom: {
      kind: "read",
      run: () => {
        throw new RangeError("from run");
      },
    },
    names: { kind: "read", run: (ctx: any) => [ctx.resource, ctx.operation] },
    wrongKind: {
      kind: "read",
      run: async (ctx: any) => ({
        caught: await ctx.request({ method: "POST", body: { name: "x" } }).catch((e: unknown) => e),
      }),
    },
  });

  it("each ctx.request() is its own transaction: an earlier write stays when a later request fails", async () => {
    const { sent, transport } = silentNetwork();
    const api = users(operations(), { mock: rows() }, transport);

    const error = await api
      .addThenFail({ id: 9, name: "Ed", role: "viewer" })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(MockError);
    expect(error).toMatchObject({ code: "MOCK_UNSUPPORTED" });
    expect(await api.count()).toBe(5);
    expect(await api.exists(9)).toBe(true);
    expect(sent).toEqual([]);
  });

  it("errors from ctx.request() and from run itself reach the caller unchanged", async () => {
    const api = users(operations());

    const missing = await api.missing().catch((e: unknown) => e);
    expect(missing).toBeInstanceOf(HttpError);
    expect(missing).toMatchObject({ status: 404, code: "MOCK_NOT_FOUND" });

    const thrown = await api.boom().catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(RangeError);
    expect(thrown.message).toBe("from run");
  });

  it("ctx.resource and ctx.operation name the resource and the operation", async () => {
    expect(await users(operations()).names()).toEqual(["users", "names"]);
  });

  it("a kind mismatch rejects (catchable on the promise) in both environments and does nothing", async () => {
    for (const resource of [{ mock: rows() }, {}]) {
      const { sent, transport } = silentNetwork();
      const api = users(operations(), resource, transport);

      const { caught } = await api.wrongKind();

      expect(caught).toBeInstanceOf(ConfigError);
      expect(String((caught as Error).message)).toMatch(/incompatible with HTTP method "POST"/);
      expect(sent).toEqual([]);
      if ("mock" in resource) expect(await api.count()).toBe(4);
    }
  });
});

describe("ctx.transfer() on a mocked resource", () => {
  it("is never simulated: it fails with MOCK_UNSUPPORTED and no network is used", async () => {
    let sends = 0;
    const server = protocolServer();
    const api = defineApi({
      baseURL: "https://api.example.com",
      transport: {
        async request() {
          sends++;
          throw new Error("network fallback");
        },
      },
      resources: {
        files: {
          path: "/files",
          mock: [{ id: "one", document: "seed" }],
          fileFields: ["document"],
          operations: {
            upload: {
              kind: "write",
              run: (ctx: any, blob: Blob) => ctx.transfer(server.config, { document: blob }),
            },
          },
        },
      },
    } as never) as never as { files: Ops };

    const error = await api.files.upload(new Blob(["x"])).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(MockError);
    expect(error).toMatchObject({ code: "MOCK_UNSUPPORTED" });
    expect(sends).toBe(0);
    expect(await api.files.getAll()).toEqual([{ id: "one", document: "seed" }]);
  });
});

describe("a paginated handler result must satisfy the pagination contract", () => {
  const list = (pagination: unknown, mock: (context: any) => unknown) => ({
    list: { kind: "read", method: "GET", path: "/list", pagination, mock },
  });

  it("rejects a result that is not a page: null, a string or a number", async () => {
    for (const value of [null, "x", 42]) {
      const api = users(list("page", () => value));
      await expect(api.list()).rejects.toBeInstanceOf(ParseError);
    }
  });

  it("rejects a page whose data is not an array", async () => {
    const api = users(list("page", () => ({ data: "x", page: 1, pageSize: 2, total: 1 })));
    await expect(api.list()).rejects.toBeInstanceOf(ParseError);
  });

  it("rejects a cursor page without nextCursor", async () => {
    const api = users(list("cursor", () => ({ data: [] })));
    await expect(api.list()).rejects.toBeInstanceOf(ParseError);
  });

  it("applies the operation's defaultPageSize and maxPageSize to the array it paginates", async () => {
    const mock = vi.fn(({ records }: any) => records);
    const api = users(list({ strategy: "page", defaultPageSize: 2, maxPageSize: 3 }, mock));

    expect(await api.list()).toMatchObject({ pageSize: 2, total: 4 });
    expect((await api.list({ query: { page: 2 } })).data.map((r: Row) => r.id)).toEqual([3, 4]);

    const calls = mock.mock.calls.length;
    await expect(api.list({ query: { pageSize: 4 } })).rejects.toThrow(/maxPageSize/);
    await expect(api.list({ query: { page: 0 } })).rejects.toBeInstanceOf(ValidationError);
    expect(mock).toHaveBeenCalledTimes(calls);
  });
});

describe("a `mock` handler outside a custom declarative operation is rejected when the API is built", () => {
  const build = (operations: Record<string, unknown>) => () =>
    defineApi({
      baseURL: BASE,
      resources: { users: { path: "/users", mock: rows(), operations } },
    } as never);

  it("on a builtin name: Core simulates builtins", () => {
    expect(build({ getAll: { mock: () => [] } })).toThrow(ConfigError);
    expect(build({ getAll: { mock: () => [] } })).toThrow(/simulated by Core/);
  });

  it("when it is not a function", () => {
    const config = { stats: { kind: "read", method: "GET", path: "/stats", mock: 1 } };
    expect(build(config)).toThrow(ConfigError);
    expect(build(config)).toThrow(/must be a function/);
  });

  it("on a function operation, which executes its own code", () => {
    const config = { stats: { kind: "read", run: () => 1, mock: () => 1 } };
    expect(build(config)).toThrow(ConfigError);
    expect(build(config)).toThrow(/unknown option "mock"/);
  });
});
