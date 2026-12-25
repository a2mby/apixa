import {
  createFetchTransport,
  defineApi,
  describeApi,
  HttpError,
  ResponseShapeError,
  type ApiResponse,
  type BulkResult,
} from "@apixa/core";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { z } from "zod";
import type { TransportRequest } from "../../packages/core/src/index.js";
import { protocolServer, source } from "../helpers/advanced-transfer-protocol.js";
import { createFakeTransport, type FakeResult } from "../helpers/fake-transport.js";

// ADR 014 Tier 2, clusters C8 and C9: each test names its finding.
const baseURL = "https://api.example.com";

function server(reply: (path: string, request: TransportRequest) => FakeResult) {
  const sent: { method: string; path: string; body: unknown }[] = [];
  const transport = createFakeTransport((request) => {
    const path = request.url.slice(baseURL.length);
    const { body } = request;
    sent.push({
      method: request.method,
      path,
      body: typeof body === "string" && /^[[{"]/.test(body) ? JSON.parse(body) : body,
    });
    return reply(path, request);
  });
  return { transport, sent };
}
const buildOp =
  (op: Record<string, unknown>, name = "op") =>
  () =>
    defineApi({
      baseURL,
      resources: { items: { path: "/items", operations: { [name]: op } } },
    } as never);

describe("exists falseOn (F-064)", () => {
  it("maps the listed statuses to false and throws on the others", async () => {
    const { transport } = server((path) => ({ status: Number(path.split("/").at(-1)) }));
    const api = defineApi({
      baseURL,
      transport,
      resources: {
        items: { path: "/items", operations: { exists: { falseOn: [404, 410] } } },
        plain: { path: "/plain", operations: ["exists"] },
      },
    });
    expect(await api.items.exists(200)).toBe(true);
    expect(await api.items.exists(404)).toBe(false);
    expect(await api.items.exists(410)).toBe(false);
    await expect(api.items.exists(403)).rejects.toMatchObject({ status: 403 });
    expect(await api.plain.exists(404)).toBe(false);
    await expect(api.plain.exists(410)).rejects.toMatchObject({ status: 410 });
    expect(buildOp({ falseOn: [404] }, "getById")).toThrow(/only exists/);
    expect(buildOp({ falseOn: [200] }, "exists")).toThrow(/error statuses/);
  });
});

describe("request envelope (F-018, F-019)", () => {
  it("wraps a JSON body last: schema, middleware and transforms see the plain one", async () => {
    const { transport, sent } = server(() => ({ body: { id: 1 } }));
    const seen: unknown[] = [];
    const post = { method: "POST", path: "/x" } as const;
    const api = defineApi({
      baseURL,
      transport,
      request: { envelope: "data" },
      transforms: { request: { keys: "snake_case" } },
      middleware: { onRequest: [(request) => void seen.push(request.body)] },
      resources: {
        items: {
          path: "/items",
          operations: {
            create: { schema: { body: z.object({ firstName: z.string() }) } },
            nested: { ...post, request: { envelope: "input.attributes" } },
            bare: { ...post, request: { envelope: false } },
            remove: { method: "DELETE", path: "/gone", hasBody: false },
          },
        },
      },
    });
    await api.items.create({ firstName: "A" });
    await api.items.nested([1]);
    await api.items.bare({ a: 1 });
    await api.items.remove();
    expect(seen[0]).toEqual({ firstName: "A" });
    expect(sent.map((s) => s.body)).toEqual([
      { data: { first_name: "A" } },
      { input: { attributes: [1] } },
      { a: 1 },
      undefined,
    ]);
    const { operations } = describeApi(api).resources.items!;
    expect(operations.create).toMatchObject({ envelope: ["data"] });
    expect(operations.remove).not.toHaveProperty("envelope");
    expect(buildOp({ method: "POST", request: { envelope: "a..b" } })).toThrow(/envelope/);
    expect(buildOp({ method: "POST", request: { wrap: "a" } })).toThrow(/"wrap"/);
  });

  it("leaves multipart, text and binary bodies alone, and a mock sees the plain body", async () => {
    const { transport, sent } = server(() => ({ body: { id: 1 } }));
    const config = { path: "/items", request: { envelope: "data" } } as const;
    const api = defineApi({ baseURL, transport, resources: { items: config } });
    const file = new File(["x"], "a.txt");
    await api.items.create({ title: "Desk", file });
    expect((sent[0]?.body as FormData).get("title")).toBe("Desk");
    await api.items.create("plain" as never);
    expect(sent[1]?.body).toBe("plain");
    const mocked = defineApi({
      baseURL,
      resources: { items: { ...config, mock: [{ id: 1, title: "a" }] } },
    });
    expect(await mocked.items.create({ title: "b" })).toMatchObject({ title: "b" });
  });

  it("is not added to the steps of an advanced transfer", async () => {
    const steps = protocolServer();
    const api = defineApi<{ files: { id: string; document: string } }>()({
      baseURL,
      transport: steps.transport,
      request: { envelope: "data" },
      resources: {
        files: {
          path: "/files",
          fileFields: ["document"],
          operations: { create: { transfer: steps.config } },
        },
      },
    });
    await api.files.create({ document: source() });
    expect(JSON.parse(String(steps.requests[0]?.body))).toHaveProperty("size");
  });
});

describe("credentials (F-034)", () => {
  function fetching(redirect?: string) {
    const seen: [string, RequestCredentials | undefined][] = [];
    const impl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      seen.push([String(url), init?.credentials]);
      return redirect && seen.length === 1
        ? new Response(null, { status: 302, headers: { location: redirect } })
        : Response.json([]);
    });
    return { seen, transport: createFetchTransport(impl as typeof fetch) };
  }

  it("reaches fetch, the most specific scope wins and the default is unset", async () => {
    const { seen, transport } = fetching();
    const api = defineApi({
      baseURL,
      transport,
      credentials: "include",
      resources: { a: { path: "/a", operations: { getAll: true, op: { credentials: "omit" } } } },
    });
    await api.a.getAll();
    await api.a.op();
    await defineApi({ baseURL, transport, resources: { b: { path: "/b" } } }).b.getAll();
    expect(seen.map(([, credentials]) => credentials)).toEqual(["include", "omit", undefined]);
  });

  it("never follows a redirect to another origin", async () => {
    const { seen, transport } = fetching("https://cdn.example.net/x");
    const api = defineApi({
      baseURL,
      transport,
      credentials: "include",
      resources: {
        a: {
          path: "/a",
          operations: { getAll: { redirectOrigins: ["https://cdn.example.net"] } },
        },
      },
    });
    await api.a.getAll();
    expect(seen.map(([, credentials]) => credentials)).toEqual(["include", "omit"]);
  });

  it("is refused on a transport that does not declare it", async () => {
    const { transport } = server(() => ({ body: [] }));
    const resources = { a: { path: "/a" } };
    const api = defineApi({ baseURL, transport, credentials: "include", resources });
    await expect(api.a.getAll()).rejects.toThrow(/capabilities\.credentials/);
    expect(() => defineApi({ baseURL, credentials: "all" as never, resources })).toThrow(
      /credentials must be/,
    );
  });
});

describe("bulk (F-025)", () => {
  const results = [
    { status: 201, card: { id: 1 } },
    { status: 409, error: "duplicate" },
  ];
  const Item = z.object({ status: z.number(), card: z.object({ id: z.number() }).optional() });

  it("reports each item of a partial failure instead of throwing", async () => {
    const { transport } = server((path) =>
      path.includes("tasks")
        ? { body: [{ outcome: { code: "done" } }, { outcome: { code: "late" } }] }
        : { status: 207, body: { results } },
    );
    const api = defineApi<{ cards: { id: number } }>()({
      baseURL,
      transport,
      resources: {
        cards: {
          path: "/cards",
          schema: { response: z.object({ id: z.number() }) },
          operations: {
            createMany: { bulk: { itemsPath: "results" }, schema: { item: Item } },
            deleteMany: { bulk: { itemsPath: "results", okStatuses: [201, 409] } },
            tasks: {
              method: "POST",
              path: "/tasks",
              bulk: { statusPath: "outcome.code", okStatuses: ["done"] },
            },
            broken: { method: "POST", path: "/broken", bulk: {} },
          },
        },
      },
    });
    const created = await api.cards.createMany([{}, {}]);
    expectTypeOf(created).toEqualTypeOf<BulkResult<z.infer<typeof Item>>>();
    expect(created.ok).toBe(false);
    expect(created.items.map(({ index, ok, status }) => [index, ok, status])).toEqual([
      [0, true, 201],
      [1, false, 409],
    ]);
    expect(created.items[1]?.item).toEqual({ status: 409 });
    const deleted = await api.cards.deleteMany([1, 2]);
    expectTypeOf(deleted).toEqualTypeOf<BulkResult>();
    expect(deleted.ok).toBe(true);
    expect((await api.cards.tasks({})).items.map((i) => i.ok)).toEqual([true, false]);
    await expect(api.cards.broken({})).rejects.toBeInstanceOf(ResponseShapeError);
  });

  it("a mocked createMany and deleteMany report every record as done", async () => {
    const api = defineApi({
      baseURL,
      resources: {
        cards: {
          path: "/cards",
          mock: [{ id: 1, title: "a" }],
          operations: { createMany: { bulk: {} }, deleteMany: { bulk: {} } },
        },
      },
    });
    const created = await api.cards.createMany([{ title: "b" }]);
    expect(created).toMatchObject({ ok: true, items: [{ index: 0, ok: true, status: 200 }] });
    expect((await api.cards.deleteMany([1])).items).toEqual([
      { index: 0, ok: true, status: 200, item: 1 },
    ]);
  });

  it("is refused on a paginated or single-record operation", () => {
    expect(buildOp({ bulk: {} }, "create")).toThrow(/bulk is for/);
    expect(buildOp({ bulk: {}, pagination: true })).toThrow(/bulk is for/);
    expect(buildOp({ method: "POST", bulk: { path: "x" } })).toThrow(/"path"/);
  });
});

describe("notModified (F-032)", () => {
  it("resolves a 304 with full: true and still throws without it", async () => {
    const { transport } = server((_path, request) =>
      request.headers.has("if-none-match") ? { status: 304 } : { body: [{ id: 1 }] },
    );
    const Rows = z.array(z.object({ id: z.number() }));
    const api = defineApi({
      baseURL,
      transport,
      resources: {
        items: {
          path: "/items",
          operations: {
            getAll: { notModified: "result", schema: { response: Rows } },
            other: { path: "/other" },
          },
        },
      },
    });
    const headers = { "if-none-match": '"v1"' };
    const same = await api.items.getAll({ headers, full: true });
    expectTypeOf(same).toEqualTypeOf<ApiResponse<{ id: number }[] | undefined>>();
    expect(same).toMatchObject({ status: 304, data: undefined });
    expect((await api.items.getAll({ full: true })).data).toEqual([{ id: 1 }]);
    await expect(api.items.getAll({ headers })).rejects.toBeInstanceOf(HttpError);
    await expect(api.items.other({ headers, full: true })).rejects.toMatchObject({ status: 304 });
    expect(buildOp({ method: "POST", notModified: "result" })).toThrow(/on a read/);
  });
});

describe("retry.delayFrom (F-033)", () => {
  async function run(delayFrom: () => number | undefined, retryAfter?: string) {
    let calls = 0;
    const { transport } = server(() =>
      ++calls === 1
        ? { status: 429, headers: retryAfter ? { "retry-after": retryAfter } : undefined }
        : { body: [] },
    );
    const api = defineApi({
      baseURL,
      transport,
      retry: { count: 1, delay: 1, jitter: false, maxDelay: 50, delayFrom },
      resources: { items: { path: "/items" } },
    });
    const start = performance.now();
    const outcome = await api.items.getAll().catch((e: unknown) => (e as HttpError).status);
    return { calls, outcome, waited: performance.now() - start };
  }

  it("wins over Retry-After, and gives up when the wait is longer than maxDelay", async () => {
    const waited = await run(() => 30, "3600");
    expect(waited).toMatchObject({ calls: 2, outcome: [] });
    expect(waited.waited).toBeGreaterThanOrEqual(28);
    expect(await run(() => 60_000)).toMatchObject({ calls: 1, outcome: 429 });
    expect(await run(() => undefined, "3600")).toMatchObject({ calls: 1 });
    expect(await run(() => Number.NaN)).toMatchObject({ calls: 2 });
    expect(() =>
      defineApi({ baseURL, retry: { count: 1, delayFrom: 5 as never }, resources: {} }),
    ).toThrow(/delayFrom must be a function/);
  });
});

describe("literal colon and join (F-021)", () => {
  it("sends custom methods and keeps real parameters", async () => {
    const { transport, sent } = server(() => ({ body: {} }));
    const api = defineApi({
      baseURL,
      transport,
      resources: {
        cards: {
          path: "/cards",
          operations: {
            batchDelete: { method: "POST", path: "\\:batchDelete", join: "append" },
            archive: { method: "POST", path: "/:id\\:archive", hasBody: false },
            absolute: { method: "GET", path: "https://api.example.com/v2/cards\\:count" },
          },
        },
      },
    });
    await api.cards.batchDelete({ ids: [1] });
    await api.cards.archive({ params: { id: "a:b" } });
    await api.cards.absolute();
    expect(sent.map((s) => s.path)).toEqual([
      "/cards:batchDelete",
      "/cards/a%3Ab:archive",
      "/v2/cards:count",
    ]);
    expect(describeApi(api).resources.cards?.operations).toMatchObject({
      batchDelete: { path: "/cards\\:batchDelete", pathParams: [] },
      archive: { pathParams: ["id"] },
      absolute: { pathParams: [] },
    });
    // @ts-expect-error id is required
    void (() => api.cards.archive());
    expect(buildOp({ join: "append" })).toThrow(/join must be "append", together with a path/);
  });
});
