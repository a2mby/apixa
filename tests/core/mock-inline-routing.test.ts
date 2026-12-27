import {
  defineApi,
  HttpError,
  MockError,
  type Transport,
  type TransportRequest,
} from "@apixa/core";
import { describe, expect, it, vi } from "vitest";
import { createFakeTransport, type FakeResult } from "../helpers/fake-transport.js";

/**
 * Execution routing of an operation call: a resource with inline `mock` data runs against its
 * in-memory store and never reaches the transport; a resource without it is a normal HTTP request
 * and never starts the mock engine. Anything a mock cannot simulate fails with `MOCK_UNSUPPORTED`
 * instead of falling back to HTTP.
 */
type Row = { id: number; name: string; role: string };
const rows = (): Row[] => [
  { id: 1, name: "Ada", role: "admin" },
  { id: 2, name: "Bob", role: "editor" },
  { id: 3, name: "Cy", role: "viewer" },
  { id: 4, name: "Di", role: "admin" },
];

/** Loosely typed on purpose: these tests assert routing, not call typing. */
type Ops = Record<string, any>;
type Api = Record<"users" | "remote" | "cache" | "unused", Ops>;
type Ctx = any;

const sig = (request: TransportRequest) => `${request.method} ${new URL(request.url).pathname}`;

/** What the "server" answers for a live resource at `/v1/users`. */
function serve(request: TransportRequest): FakeResult {
  const pathname = new URL(request.url).pathname;
  if (!pathname.startsWith("/v1/users")) return { body: [] };
  const path = pathname.replace(/^\/v1\/users/, "");
  if (request.method === "DELETE") return { status: 204 };
  if (request.method === "GET") {
    if (path === "") {
      const { name } = Object.fromEntries(new URL(request.url).searchParams);
      return { body: name ? rows().filter((row) => row.name === name) : rows().slice(0, 2) };
    }
    if (path === "/count") return { body: { count: 7 } };
    if (path === "/stats") return { body: { total: 42 } };
    if (path === "/bad") return { body: { total: "many" } };
    if (path === "/404") return { status: 404, body: { message: "nope" } };
    if (/^\/\d+$/.test(path)) return { body: rows()[0] };
    return { body: {} };
  }
  if (request.method === "POST") return { status: 201, body: { id: 99, name: "Zed", role: "new" } };
  return { body: { id: Number(path.slice(1)) || 0, name: "Live", role: "admin" } };
}

/** A transport that records every request it receives and answers like a server would. */
function network(respond: (request: TransportRequest) => FakeResult = serve) {
  const sent: TransportRequest[] = [];
  const transport: Transport = createFakeTransport((request) => {
    sent.push(request);
    return respond(request);
  });
  return { sent, transport };
}

function build(
  resources: Record<string, unknown>,
  transport: Transport,
  extra: Record<string, unknown> = {},
) {
  return defineApi({
    baseURL: "https://api.example.com/v1",
    transport,
    ...extra,
    resources,
  } as never) as never as Api;
}

/** Mocked and live variants of the same resource definition (the live one has no `mock`). */
const mocked = (load: () => unknown, operations?: Record<string, unknown>) => ({
  path: "/users",
  mock: load,
  ...(operations ? { operations } : {}),
});
const live = (operations?: Record<string, unknown>) => ({
  path: "/users",
  ...(operations ? { operations } : {}),
});

describe("built-in operations", () => {
  it("a mocked resource runs every builtin against the store and never sends a request", async () => {
    const { sent, transport } = network();
    const load = vi.fn(rows);
    const { users } = build({ users: mocked(load) }, transport);

    expect((await users.getAll()).map((r: Row) => r.id)).toEqual([1, 2, 3, 4]);
    expect(await users.getById(1)).toMatchObject({ name: "Ada" });
    expect(await users.getBy("name", "Cy")).toMatchObject({ id: 3 });
    expect(await users.findFirst({ query: { role: "admin" } })).toMatchObject({ id: 1 });
    expect((await users.getMany([2, 4])).map((r: Row) => r.id)).toEqual([2, 4]);
    expect(await users.count()).toBe(4);
    expect(await users.exists(1)).toBe(true);
    expect(await users.exists(99)).toBe(false);
    expect(await users.create({ name: "Ed", role: "viewer" })).toMatchObject({ id: 5, name: "Ed" });
    expect(await users.update(2, { name: "Bobby", role: "editor" })).toMatchObject({
      id: 2,
      name: "Bobby",
    });
    expect(await users.patch(3, { role: "admin" })).toMatchObject({ id: 3, role: "admin" });
    await expect(users.delete(1)).resolves.toBeUndefined();

    // The writes landed in the one shared store, the data provider ran once, nothing hit HTTP.
    expect((await users.getAll()).map((r: Row) => r.id)).toEqual([2, 3, 4, 5]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(sent).toEqual([]);
  });

  it("a live resource sends one HTTP request per builtin and never starts a mock store", async () => {
    const { sent, transport } = network();
    const load = vi.fn(rows);
    // A mocked sibling proves the live calls leave other stores (and any store) untouched.
    const { users } = build({ users: live(), cache: mocked(load) }, transport);

    await users.getAll();
    await users.getById(1);
    await users.getBy("name", "Cy");
    await users.findFirst({ query: { role: "admin" } });
    await users.getMany([1, 2]);
    expect(await users.count()).toBe(7);
    expect(await users.exists(1)).toBe(true);
    await users.create({ name: "Zed", role: "new" });
    await users.update(2, { name: "Live", role: "admin" });
    await users.patch(3, { role: "admin" });
    await users.delete(1);

    expect(sent.map(sig)).toEqual([
      "GET /v1/users",
      "GET /v1/users/1",
      "GET /v1/users",
      "GET /v1/users",
      "GET /v1/users",
      "GET /v1/users/count",
      "GET /v1/users/1",
      "POST /v1/users",
      "PUT /v1/users/2",
      "PATCH /v1/users/3",
      "DELETE /v1/users/1",
    ]);
    expect(load).not.toHaveBeenCalled();
  });

  it("the same call arguments are honoured in both environments", async () => {
    const liveNet = network();
    const liveApi = build({ users: live() }, liveNet.transport);
    await liveApi.users.getAll({ query: { role: "admin" } });
    expect(new URL(liveNet.sent[0]!.url).searchParams.get("role")).toBe("admin");

    const mockedNet = network();
    const mockedApi = build({ users: mocked(rows) }, mockedNet.transport);
    const admins = await mockedApi.users.getAll({ query: { role: "admin" } });
    expect(admins.map((r: Row) => r.id)).toEqual([1, 4]);
    expect(mockedNet.sent).toEqual([]);
  });

  it("each environment reports failures through its own error contract", async () => {
    const mockedNet = network();
    const { users: mockedUsers } = build({ users: mocked(rows) }, mockedNet.transport);
    const missing = await mockedUsers.getById(99).catch((e: unknown) => e);
    expect(missing).toBeInstanceOf(HttpError);
    expect(missing).toMatchObject({ status: 404, code: "MOCK_NOT_FOUND" });
    expect(mockedNet.sent).toEqual([]);

    const liveNet = network();
    const { users: liveUsers } = build({ users: live() }, liveNet.transport);
    await expect(liveUsers.getById(404)).rejects.toMatchObject({ status: 404 });
    expect(liveNet.sent).toHaveLength(1);
  });
});

describe("declarative custom operations", () => {
  const stats = vi.fn(({ records }: Ctx) => ({ total: records.length }));
  const purge = vi.fn(({ store }: Ctx) => {
    store.delete(1);
    return null;
  });
  const operations = () => ({
    stats: { kind: "read", method: "GET", path: "/stats", mock: stats },
    purge: { kind: "write", method: "DELETE", path: "/purge", hasBody: false, mock: purge },
  });

  it("on a mocked resource the operation's own handler runs, never the transport", async () => {
    stats.mockClear();
    purge.mockClear();
    const { sent, transport } = network();
    const { users } = build({ users: mocked(rows, operations()) }, transport);

    expect(await users.stats()).toEqual({ total: 4 });
    const response = await users.purge({ full: true });
    expect(response.status).toBe(204);
    expect(await users.count()).toBe(3);
    expect(stats).toHaveBeenCalledTimes(1);
    expect(purge).toHaveBeenCalledTimes(1);
    expect(sent).toEqual([]);
  });

  it("on a live resource the same definition is an HTTP request and the handler never runs", async () => {
    stats.mockClear();
    purge.mockClear();
    const { sent, transport } = network();
    const { users } = build({ users: live(operations()) }, transport);

    expect(await users.stats()).toEqual({ total: 42 });
    await users.purge();
    expect(sent.map(sig)).toEqual(["GET /v1/users/stats", "DELETE /v1/users/purge"]);
    expect(stats).not.toHaveBeenCalled();
    expect(purge).not.toHaveBeenCalled();
  });

  it("without a handler a mocked operation fails explicitly, even when its path looks like a builtin", async () => {
    const { sent, transport } = network();
    const load = vi.fn(rows);
    const { users } = build(
      {
        users: mocked(load, {
          stats: { kind: "read", method: "GET", path: "/stats" },
          total: { kind: "read", method: "GET", path: "/count" },
          archive: { kind: "write", method: "POST", path: "/:id/archive" },
        }),
      },
      transport,
    );
    for (const call of [
      () => users.stats(),
      () => users.total(),
      () => users.archive(undefined, { params: { id: "1" } }),
    ]) {
      const error = await call().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(MockError);
      expect(error).toMatchObject({ code: "MOCK_UNSUPPORTED", status: 501 });
    }
    expect(sent).toEqual([]);
    expect(await users.count()).toBe(4); // the builtin is untouched
  });

  it("the same handler-less operation on a live resource is sent over HTTP", async () => {
    const { sent, transport } = network();
    const { users } = build(
      { users: live({ stats: { kind: "read", method: "GET", path: "/stats" } }) },
      transport,
    );
    expect(await users.stats()).toEqual({ total: 42 });
    expect(sent.map(sig)).toEqual(["GET /v1/users/stats"]);
  });
});

describe("function-based operations", () => {
  const operations = () => ({
    byRole: {
      kind: "read",
      run: (ctx: Ctx, role: string) => ctx.request({ method: "GET", query: { role } }),
    },
    byId: { kind: "read", run: (ctx: Ctx, id: number) => ctx.request({ path: `/${id}` }) },
    total: { kind: "read", run: (ctx: Ctx) => ctx.request({ path: "/count" }) },
    add: {
      kind: "write",
      run: (ctx: Ctx, body: Row) => ctx.request({ method: "POST", body }),
    },
    nested: { kind: "read", run: (ctx: Ctx) => ctx.request({ path: "/stats/summary" }) },
    external: {
      kind: "read",
      run: (ctx: Ctx) => ctx.request({ path: "https://evil.example/x" }),
    },
    replaceAll: { kind: "write", run: (ctx: Ctx) => ctx.request({ method: "PUT", body: [] }) },
    pure: { kind: "read", run: (_ctx: Ctx, n: number) => n * 2 },
  });

  it("ctx.request() on a mocked resource is routed to the store by method and path", async () => {
    const { sent, transport } = network();
    const { users } = build({ users: mocked(rows, operations()) }, transport);

    expect((await users.byRole("admin")).map((r: Row) => r.id)).toEqual([1, 4]);
    expect(await users.byId(2)).toMatchObject({ name: "Bob" });
    expect(await users.total()).toBe(4);
    expect(await users.add({ name: "Ed", role: "viewer" })).toMatchObject({ name: "Ed" });
    expect(await users.count()).toBe(5);
    expect(sent).toEqual([]);
  });

  it("ctx.request() the store cannot simulate fails with MOCK_UNSUPPORTED and sends nothing", async () => {
    const { sent, transport } = network();
    const { users } = build({ users: mocked(rows, operations()) }, transport);

    for (const call of [() => users.nested(), () => users.external(), () => users.replaceAll()]) {
      const error = await call().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(MockError);
      expect(error).toMatchObject({ code: "MOCK_UNSUPPORTED" });
    }
    expect(sent).toEqual([]);
    expect(await users.count()).toBe(4);
  });

  it("ctx.request() on a live resource goes through the transport, including a path a mock rejects", async () => {
    const { sent, transport } = network();
    const { users } = build({ users: live(operations()) }, transport);

    await users.byRole("admin");
    await users.byId(1);
    expect(await users.total()).toEqual({ count: 7 });
    await users.add({ name: "Ed", role: "viewer" });
    await users.nested();

    expect(sent.map(sig)).toEqual([
      "GET /v1/users",
      "GET /v1/users/1",
      "GET /v1/users/count",
      "POST /v1/users",
      "GET /v1/users/stats/summary",
    ]);
    expect(new URL(sent[0]!.url).searchParams.get("role")).toBe("admin");
  });

  it("a function that never calls ctx.request() touches neither the transport nor the store", async () => {
    const mockedNet = network();
    const load = vi.fn(rows);
    const mockedApi = build({ users: mocked(load, operations()) }, mockedNet.transport);
    expect(await mockedApi.users.pure(3)).toBe(6);
    expect(load).not.toHaveBeenCalled();
    expect(mockedNet.sent).toEqual([]);

    const liveNet = network();
    const liveApi = build({ users: live(operations()) }, liveNet.transport);
    expect(await liveApi.users.pure(3)).toBe(6);
    expect(liveNet.sent).toEqual([]);
  });
});

describe("presigned destinations", () => {
  const url = "https://storage.example.com/key?sig=1";
  const policy = { origins: ["https://storage.example.com"], headers: ["content-type"] };

  it("a mocked resource rejects them instead of mistaking them for a collection route", async () => {
    const { sent, transport } = network();
    const handler = vi.fn(() => "never");
    const load = vi.fn(rows);
    const api = build(
      {
        users: mocked(load, {
          viaRequest: {
            kind: "read",
            presigned: policy,
            run: (ctx: Ctx) => ctx.request({ presigned: { url } }),
          },
          declared: { kind: "read", method: "GET", path: "/dl", presigned: policy, mock: handler },
        }),
      },
      { ...transport, capabilities: { presigned: true } },
    );

    await expect(api.users.viaRequest()).rejects.toMatchObject({ code: "MOCK_UNSUPPORTED" });
    await expect(api.users.declared({ presigned: { url } })).rejects.toMatchObject({
      code: "MOCK_UNSUPPORTED",
    });
    expect(handler).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });
});

describe("shared behavior in both environments", () => {
  it("runs request middleware once per call, with the transport used only when live", async () => {
    const seen: string[] = [];
    const middleware = {
      onRequest: [(request: { method: string }) => void seen.push(request.method)],
    };

    const mockedNet = network();
    const mockedApi = build({ users: mocked(rows) }, mockedNet.transport, { middleware });
    await mockedApi.users.getAll();
    expect(seen).toEqual(["GET"]);
    expect(mockedNet.sent).toEqual([]);

    seen.length = 0;
    const liveNet = network();
    const liveApi = build({ users: live() }, liveNet.transport, { middleware });
    await liveApi.users.getAll();
    expect(seen).toEqual(["GET"]);
    expect(liveNet.sent).toHaveLength(1);
  });

  it("an already-aborted signal rejects with ABORT in both environments", async () => {
    const controller = new AbortController();
    controller.abort();

    const mockedNet = network();
    const mockedApi = build({ users: mocked(rows) }, mockedNet.transport);
    await expect(mockedApi.users.getAll({ signal: controller.signal })).rejects.toMatchObject({
      code: "ABORT",
    });
    expect(mockedNet.sent).toEqual([]);

    const liveNet = network();
    const liveApi = build({ users: live() }, liveNet.transport);
    await expect(liveApi.users.getAll({ signal: controller.signal })).rejects.toMatchObject({
      code: "ABORT",
    });
  });

  it("a timeout rejects with TIMEOUT in both environments", async () => {
    const mockedNet = network();
    const mockedApi = build(
      {
        users: mocked(rows, {
          slow: {
            kind: "write",
            method: "POST",
            path: "/slow",
            mock: () => new Promise((resolve) => setTimeout(resolve, 50)),
          },
        }),
      },
      mockedNet.transport,
    );
    await expect(mockedApi.users.slow(undefined, { timeout: 5 })).rejects.toMatchObject({
      code: "TIMEOUT",
    });
    expect(mockedNet.sent).toEqual([]);

    const sent: TransportRequest[] = [];
    const hanging = createFakeTransport((request) => {
      sent.push(request);
      return new Promise<FakeResult>(() => undefined);
    });
    const liveApi = build({ users: live() }, hanging);
    await expect(liveApi.users.getAll({ timeout: 5, retry: false })).rejects.toMatchObject({
      code: "TIMEOUT",
    });
    expect(sent).toHaveLength(1);
  });
});

describe("one client with mocked and live resources", () => {
  it("routes each call by its own resource and initializes only the mocked store that is used", async () => {
    const { sent, transport } = network();
    const usersLoad = vi.fn(rows);
    const unusedLoad = vi.fn(() => [{ id: 1 }]);
    const api = build(
      { users: mocked(usersLoad), remote: { path: "/remote" }, unused: mocked(unusedLoad) },
      transport,
    );

    await api.remote.getAll();
    expect(sent.map(sig)).toEqual(["GET /v1/remote"]);
    expect(usersLoad).not.toHaveBeenCalled();

    expect(await api.users.count()).toBe(4);
    expect(sent).toHaveLength(1);
    expect(usersLoad).toHaveBeenCalledTimes(1);
    expect(unusedLoad).not.toHaveBeenCalled();
  });
});
