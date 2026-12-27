import {
  defineApi,
  getOperationMetadata,
  HttpError,
  MockError,
  SchemaValidationError,
  type TransportRequest,
} from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeTransport, type FakeResult } from "../helpers/fake-transport.js";

/**
 * Runtime conformance of the built-in operations: one resource definition, executed once against a
 * fake HTTP backend and once against an inline mock, must give the caller the same names, the same
 * arguments and the same results. The compile-time half of this contract lives in
 * `mock-inline-public-contract.test.ts`; custom operations are compared in
 * `mock-handler-live-parity.test.ts`.
 *
 * What is intentionally NOT compared:
 *  - failures: HTTP answers become `HttpError`, the mock's become `MockError` (checked below as a
 *    difference, not as parity);
 *  - transport details: the mock never sends a request, and a live response carries headers;
 *  - mock-only capabilities (`resetMock`, `mock.idKey`, file storage).
 */
type Row = { id: number; name: string; role: string };
const seed = (): Row[] => [
  { id: 1, name: "Ada", role: "admin" },
  { id: 2, name: "Bob", role: "editor" },
  { id: 3, name: "Cy", role: "admin" },
];

/** A tiny REST backend that follows the conventions Core uses for every built-in operation. */
function backend(initial: Row[], log: TransportRequest[]) {
  let rows = initial.map((row) => ({ ...row }));
  const nextId = () => Math.max(0, ...rows.map((row) => row.id)) + 1;
  const matches = (url: URL) => {
    let found = rows;
    for (const field of ["name", "role"] as const) {
      const wanted = url.searchParams.getAll(field);
      if (wanted.length) found = found.filter((row) => wanted.includes(row[field]));
    }
    const ids = url.searchParams.getAll("id");
    if (ids.length) found = found.filter((row) => ids.includes(String(row.id)));
    return found;
  };
  return (request: TransportRequest): FakeResult => {
    log.push(request);
    const url = new URL(request.url);
    const segments = url.pathname.split("/").filter(Boolean).slice(1);
    const body = request.body === undefined ? undefined : JSON.parse(String(request.body));
    const method = request.method;
    const [first] = segments;
    if (method === "GET" && first === undefined) {
      const page = Number(url.searchParams.get("page"));
      const found = matches(url);
      if (!page) return { body: found };
      const pageSize = Number(url.searchParams.get("pageSize") ?? 10);
      return {
        body: {
          data: found.slice((page - 1) * pageSize, page * pageSize),
          total: found.length,
          page,
          pageSize,
        },
      };
    }
    if (method === "GET" && first === "count") return { body: matches(url).length };
    if (method === "POST" && first === "bulk") {
      const created: Row[] = [];
      for (const input of body as Omit<Row, "id">[]) {
        const row = { ...input, id: nextId() };
        rows = [...rows, row];
        created.push(row);
      }
      return { body: created };
    }
    if (method === "DELETE" && first === "bulk") {
      rows = rows.filter((row) => !(body as number[]).includes(row.id));
      return { status: 204 };
    }
    if (method === "POST") {
      const created = { ...body, id: body.id ?? nextId() } as Row;
      rows = [...rows, created];
      return { status: 201, body: created };
    }
    const existing = rows.find((row) => String(row.id) === first);
    if (!existing) return { status: 404, body: { message: "not found" } };
    if (method === "GET") return { body: existing };
    if (method === "PUT") {
      const replaced = { ...body, id: existing.id } as Row;
      rows = rows.map((row) => (row === existing ? replaced : row));
      return { body: replaced };
    }
    if (method === "PATCH") {
      const merged = { ...existing, ...body } as Row;
      rows = rows.map((row) => (row === existing ? merged : row));
      return { body: merged };
    }
    rows = rows.filter((row) => row !== existing);
    return { status: 204 };
  };
}

function build(mocked: boolean, paginated = false) {
  const requests: TransportRequest[] = [];
  const api = defineApi<{ users: Row }>()({
    baseURL: "https://x.dev",
    transport: createFakeTransport(backend(seed(), requests)),
    resources: {
      users: {
        path: "/users",
        ...(paginated ? { paginationConfig: "page" as const } : {}),
        ...(mocked ? { mock: seed() } : {}),
      },
    },
  });
  return { api, requests };
}
type Users = ReturnType<typeof build>["api"]["users"];

describe("built-in operations behave the same on a live backend and an inline mock", () => {
  it("exposes the same operation names and metadata", () => {
    const live = build(false).api.users;
    const mocked = build(true).api.users;
    expect(Object.keys(mocked).sort()).toEqual(Object.keys(live).sort());
    expect(getOperationMetadata(mocked)).toEqual(getOperationMetadata(live));
  });

  it("reads: getAll, getById, getBy, findFirst, getMany, count, exists", async () => {
    const reads = async (users: Users) => ({
      all: await users.getAll(),
      filtered: await users.getAll({ query: { role: "admin" } }),
      byId: await users.getById(2),
      byField: await users.getBy("name", "Cy"),
      byFieldMissing: await users.getBy("name", "Nobody"),
      first: await users.findFirst({ query: { role: "editor" } }),
      firstMissing: await users.findFirst({ query: { role: "viewer" } }),
      many: await users.getMany([3, 1]),
      manyEmpty: await users.getMany([]),
      count: await users.count(),
      countFiltered: await users.count({ query: { role: "admin" } }),
      exists: await users.exists(1),
      missing: await users.exists(99),
    });
    const live = build(false);
    const mocked = build(true);
    const fromHttp = await reads(live.api.users);
    const fromMock = await reads(mocked.api.users);
    expect(fromMock).toEqual(fromHttp);
    expect(fromHttp.byId).toEqual({ id: 2, name: "Bob", role: "editor" });
    expect(fromHttp.count).toBe(3);
    expect(fromHttp.countFiltered).toBe(2);
    expect(fromHttp.byFieldMissing).toBeNull();
    expect(fromHttp.missing).toBe(false);
    // The mock never reaches the transport; the live client did.
    expect(mocked.requests).toEqual([]);
    expect(live.requests.length).toBeGreaterThan(0);
  });

  it("writes: create, createMany, update, patch, delete, deleteMany", async () => {
    const writes = async (users: Users) => {
      const created = await users.create({ name: "Di", role: "viewer" });
      const batch = await users.createMany([
        { name: "Ed", role: "viewer" },
        { name: "Flo", role: "editor" },
      ]);
      const updated = await users.update(1, { name: "Ada L.", role: "owner" });
      const patched = await users.patch(2, { role: "admin" });
      const removed = await users.delete(created.id);
      const removedMany = await users.deleteMany(batch.map((row) => row.id));
      return {
        created,
        batch,
        updated,
        patched,
        removed,
        removedMany,
        after: await users.getAll(),
      };
    };
    const fromHttp = await writes(build(false).api.users);
    const fromMock = await writes(build(true).api.users);
    expect(fromMock).toEqual(fromHttp);
    expect(fromHttp.created).toEqual({ id: 4, name: "Di", role: "viewer" });
    expect(fromHttp.updated).toEqual({ id: 1, name: "Ada L.", role: "owner" });
    expect(fromHttp.removed).toBeUndefined();
    expect(fromHttp.after.map((row) => row.id)).toEqual([1, 2, 3]);
  });

  it("returns the full response in the same shape", async () => {
    const live = await build(false).api.users.getById(1, { full: true });
    const mocked = await build(true).api.users.getById(1, { full: true });
    expect(mocked.data).toEqual(live.data);
    expect(mocked.status).toBe(live.status);
    expect(Object.keys(mocked).sort()).toEqual(Object.keys(live).sort());
    expect(live.request.mocked).toBe(false);
    expect(mocked.request.mocked).toBe(true);
  });

  it("paginates getAll with the same page contract", async () => {
    const list = (users: Users) =>
      (users.getAll as unknown as (o: unknown) => Promise<unknown>)({
        query: { page: 2, pageSize: 2 },
      });
    const fromHttp = await list(build(false, true).api.users);
    const fromMock = await list(build(true, true).api.users);
    expect(fromMock).toEqual(fromHttp);
    expect(fromHttp).toEqual({
      data: [{ id: 3, name: "Cy", role: "admin" }],
      total: 3,
      page: 2,
      pageSize: 2,
    });
  });
});

describe("intentional differences", () => {
  it("fails a missing record with the same HttpError live and on the mock", async () => {
    const fromHttp = await build(false)
      .api.users.getById(99)
      .catch((error: unknown) => error);
    const fromMock = await build(true)
      .api.users.getById(99)
      .catch((error: unknown) => error);
    expect(fromHttp).toBeInstanceOf(HttpError);
    expect((fromHttp as HttpError).status).toBe(404);
    expect(fromMock).toBeInstanceOf(HttpError);
    expect((fromMock as HttpError).status).toBe(404);
    expect((fromMock as HttpError).code).toBe("MOCK_NOT_FOUND");
  });
});

describe("schemas apply the same way live and mocked", () => {
  const Entity = z.object({ id: z.number(), name: z.string(), role: z.string() });
  const build_ = (mocked: boolean, rows: unknown[]) =>
    defineApi({
      baseURL: "https://x.dev",
      transport: createFakeTransport(() => ({ body: rows })),
      resources: {
        users: {
          path: "/users",
          schema: { response: Entity },
          ...(mocked ? { mock: rows as Row[] } : {}),
        },
      },
    });

  it("returns valid rows unchanged", async () => {
    expect(await build_(true, seed()).users.getAll()).toEqual(
      await build_(false, seed()).users.getAll(),
    );
  });

  it("rejects an invalid row with a response SchemaValidationError", async () => {
    const bad = [{ id: "one", name: "Ada", role: "admin" }];
    const fromHttp = await build_(false, bad)
      .users.getAll()
      .catch((error: unknown) => error);
    const fromMock = await build_(true, bad)
      .users.getAll()
      .catch((error: unknown) => error);
    expect(fromHttp).toBeInstanceOf(SchemaValidationError);
    expect(fromMock).toBeInstanceOf(SchemaValidationError);
    expect((fromMock as SchemaValidationError).phase).toBe(
      (fromHttp as SchemaValidationError).phase,
    );
  });
});
