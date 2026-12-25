import {
  createFetchTransport,
  defineApi,
  type OperationFnContext,
  type TransportRequest,
} from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeTransport, type FakeResult } from "../helpers/fake-transport.js";

/**
 * The definitions of `docs/guides/features/recipes.md`, run against a fake transport that answers
 * with each backend's wire shape (taken from the field test's working backends). The page's code
 * blocks are type-checked by `tests/docs/examples.test.ts`; this file proves they behave. Keep the
 * two in step: a change to a recipe changes both.
 */
const baseURL = "https://api.example.com";

function backend(answer: (request: TransportRequest) => FakeResult) {
  const calls: TransportRequest[] = [];
  const transport = createFakeTransport((request) => {
    calls.push(request);
    return answer(request);
  });
  return { calls, transport };
}

const bodyOf = (request: TransportRequest) => JSON.parse(String(request.body));

describe("recipes", () => {
  it("Strapi: flattens { id, attributes } rows and wraps the body in { data }", async () => {
    type Row = { id: number; attributes: Record<string, unknown> };
    const isRow = (v: unknown): v is Row =>
      typeof v === "object" && v !== null && "id" in v && "attributes" in v;
    // `response.parse` sees the single entity and, for a list, the whole page; walk both.
    const flatten = (v: unknown): unknown => {
      if (Array.isArray(v)) return v.map(flatten);
      if (isRow(v)) return { id: v.id, ...v.attributes };
      if (typeof v === "object" && v !== null)
        return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, flatten(x)]));
      return v;
    };

    const { calls, transport } = backend((request) =>
      request.method === "GET"
        ? {
            body: {
              data: [{ id: 1, attributes: { title: "Hello" } }],
              meta: { pagination: { page: 1, pageSize: 25, pageCount: 1, total: 1 } },
            },
          }
        : { body: { data: { id: 2, attributes: { title: "New" } }, meta: {} } },
    );
    const api = defineApi({
      baseURL,
      transport,
      request: { envelope: "data" },
      response: { unwrap: "data", parse: flatten },
      resources: {
        articles: {
          path: "/articles",
          paginationConfig: "strapi",
          operations: {
            preset: ["getAll", "getById", "create"],
            create: { schema: { body: z.object({ title: z.string() }) } },
          },
        },
      },
    });

    const page = await api.articles.getAll({ pagination: { page: 1 } });
    expect(page.data).toEqual([{ id: 1, title: "Hello" }]);
    expect(page.total).toBe(1);
    expect(calls[0]?.url).toContain("pagination%5Bpage%5D=1");

    expect(await api.articles.create({ title: "New" })).toEqual({ id: 2, title: "New" });
    expect(bodyOf(calls[1]!)).toEqual({ data: { title: "New" } });
  });

  it("JSON:API: flattens resources, reads meta.page and sends the media type", async () => {
    type Resource = { type: string; id: string; attributes?: Record<string, unknown> };
    const fromJsonApi = (body: unknown): unknown => {
      const data = (body as { data?: Resource | Resource[] | null }).data;
      const flat = (r: Resource) => ({ id: r.id, ...r.attributes });
      return Array.isArray(data) ? data.map(flat) : data ? flat(data) : data;
    };

    const { calls, transport } = backend(() => ({
      headers: { "content-type": "application/vnd.api+json" },
      body: {
        data: [{ type: "rooms", id: "1", attributes: { name: "Blue" } }],
        meta: { page: { total: 7, currentPage: 2, perPage: 5 } },
      },
    }));
    const api = defineApi({
      baseURL,
      transport,
      headers: { Accept: "application/vnd.api+json" },
      response: { unwrap: fromJsonApi },
      resources: {
        rooms: {
          path: "/rooms",
          paginationConfig: {
            strategy: "page",
            params: { page: "page[number]", pageSize: "page[size]" },
            parseList: (body) => ({
              data: fromJsonApi(body),
              total: body.meta.page.total,
              page: body.meta.page.currentPage,
              pageSize: body.meta.page.perPage,
            }),
          },
          operations: { preset: ["getAll", "getById"] },
        },
      },
    });

    const page = await api.rooms.getAll({ pagination: { page: 2, pageSize: 5 } });
    expect(page.data).toEqual([{ id: "1", name: "Blue" }]);
    expect(page.total).toBe(7);
    expect(calls[0]?.url).toContain("page%5Bnumber%5D=2");
    expect(new Headers(calls[0]?.headers).get("accept")).toBe("application/vnd.api+json");
  });

  it("Laravel paginator: snake_case on the wire, camelCase in the app", async () => {
    const { calls, transport } = backend(() => ({
      body: {
        data: [{ id: 1, reorder_level: 5 }],
        total: 1,
        current_page: 1,
        per_page: 15,
      },
    }));
    const api = defineApi({
      baseURL,
      transport,
      transforms: { request: { keys: "snake_case" }, response: { keys: "camelCase" } },
      resources: {
        skus: {
          path: "/skus",
          paginationConfig: "laravel-paginator",
          operations: { preset: ["getAll", "create"] },
        },
      },
    });

    const page = await api.skus.getAll({ pagination: { pageSize: 15 } });
    expect(page.data).toEqual([{ id: 1, reorderLevel: 5 }]);
    expect(calls[0]?.url).toContain("per_page=15");
  });

  it("NestJS: the nestjs preset reads { items, meta }", async () => {
    const { calls, transport } = backend(() => ({
      body: {
        items: [{ id: 1 }],
        meta: { totalItems: 1, currentPage: 1, itemsPerPage: 10, totalPages: 1, itemCount: 1 },
      },
    }));
    const api = defineApi({
      baseURL,
      transport,
      resources: { users: { path: "/users", paginationConfig: "nestjs" } },
    });

    const page = await api.users.getAll({ pagination: { pageSize: 10 } });
    expect(page.data).toEqual([{ id: 1 }]);
    expect(page.total).toBe(1);
    expect(calls[0]?.url).toContain("limit=10");
  });

  it("GitHub-style Link header: no totals, hasMore from rel=next", async () => {
    const { transport } = backend(() => ({
      headers: { link: '<https://api.example.com/issues?page=2>; rel="next"' },
      body: [{ number: 1 }],
    }));
    const api = defineApi({
      baseURL,
      transport,
      resources: {
        issues: {
          path: "/issues",
          idKey: "number",
          paginationConfig: {
            strategy: "page",
            params: { pageSize: "per_page" },
            parseList: (body, { headers, request }) => ({
              data: body,
              page: request.pagination.page ?? 1,
              pageSize: request.pagination.pageSize ?? 30,
              hasMore: /rel="next"/.test(headers.get("link") ?? ""),
            }),
          },
        },
      },
    });

    const page = await api.issues.getAll();
    expect(page.data).toEqual([{ number: 1 }]);
    expect(page.hasMore).toBe(true);
  });

  it("JSON-RPC: one endpoint through function operations, errors inside a 200", async () => {
    class RpcError extends Error {
      constructor(
        readonly code: number,
        message: string,
      ) {
        super(message);
      }
    }
    type RpcReply = { result?: unknown; error?: { code: number; message: string } };
    let id = 0;
    async function rpc<T>(ctx: OperationFnContext, method: string, params: unknown): Promise<T> {
      const reply = await ctx.request<RpcReply>({
        method: "POST",
        path: "",
        body: { jsonrpc: "2.0", id: ++id, method, params },
      });
      if (reply.error) throw new RpcError(reply.error.code, reply.error.message);
      return reply.result as T;
    }

    const { calls, transport } = backend((request) =>
      bodyOf(request).method === "contacts.get"
        ? { body: { jsonrpc: "2.0", id: 1, result: { id: 7, name: "Ada" } } }
        : { body: { jsonrpc: "2.0", id: 2, error: { code: -32601, message: "Method not found" } } },
    );
    const api = defineApi({
      baseURL,
      transport,
      resources: {
        contacts: {
          path: "/rpc",
          operations: {
            preset: [],
            get: {
              kind: "read",
              readOnly: true,
              run: (ctx, contactId: number) =>
                rpc<{ id: number; name: string }>(ctx, "contacts.get", { id: contactId }),
            },
            merge: {
              kind: "write",
              run: (ctx, ids: number[]) => rpc<unknown>(ctx, "contacts.merge", { ids }),
            },
          },
        },
      },
    });

    expect(await api.contacts.get(7)).toEqual({ id: 7, name: "Ada" });
    expect(bodyOf(calls[0]!)).toMatchObject({ jsonrpc: "2.0", method: "contacts.get" });
    await expect(api.contacts.merge([1, 2])).rejects.toBeInstanceOf(RpcError);
  });

  it("Empty filter arrays (F-041): omitted by default, sent with query.emptyArrays", async () => {
    const { calls, transport } = backend(() => ({ body: [] }));
    const resources = { items: { path: "/items" } };
    await defineApi({ baseURL, transport, resources }).items.getAll({ query: { status: [] } });
    await defineApi({
      baseURL,
      transport,
      query: { emptyArrays: "empty" },
      resources,
    }).items.getAll({
      query: { status: [] },
    });
    expect(calls[0]?.url).toBe(`${baseURL}/items`);
    expect(calls[1]?.url).toBe(`${baseURL}/items?status=`);
  });

  it("Cookies and CSRF (F-034): credentials go out, and each attempt reads the current token", async () => {
    let token = "old";
    const seen: [string | null, RequestCredentials | undefined][] = [];
    const impl = async (_url: RequestInfo | URL, init?: RequestInit) => {
      seen.push([new Headers(init?.headers).get("x-xsrf-token"), init?.credentials]);
      token = "new";
      return seen.length === 1 ? new Response(null, { status: 503 }) : Response.json({ id: 1 });
    };
    const api = defineApi({
      baseURL,
      transport: createFetchTransport(impl as typeof fetch),
      credentials: "include",
      retry: { count: 1, delay: 1 },
      middleware: {
        onAttempt: [
          ({ request }) => {
            if (request.method !== "GET") request.headers.set("X-XSRF-TOKEN", token);
          },
        ],
      },
      resources: { orders: { path: "/orders" } },
    });
    await api.orders.update(1, { paid: true });
    expect(seen).toEqual([
      ["old", "include"],
      ["new", "include"],
    ]);
  });

  it("Idempotent writes: one key for every retry of a call", async () => {
    let failed = false;
    const { calls, transport } = backend(() =>
      failed ? { body: { id: 1 } } : ((failed = true), { status: 503 }),
    );
    const api = defineApi({
      baseURL,
      transport,
      retry: { count: 2, delay: 1 },
      resources: {
        payments: {
          path: "/payments",
          operations: { preset: ["create"], create: { idempotency: true, safeToRetry: true } },
        },
      },
    });
    await api.payments.create({ amount: 5 });
    const keys = calls.map((call) => new Headers(call.headers).get("idempotency-key"));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it("Sparse fields (F-015): select drops and untypes the rest", async () => {
    const { calls, transport } = backend(() => ({ body: [{ id: 1, name: "Ada", extra: true }] }));
    const api = defineApi<{ users: { id: number; name: string; bio: string } }>()({
      baseURL,
      transport,
      resources: { users: { path: "/users" } },
    });
    const users = await api.users.getAll({ query: { fields: "id,name" }, select: ["id", "name"] });
    expect(users).toEqual([{ id: 1, name: "Ada" }]);
    expect(calls[0]?.url).toBe(`${baseURL}/users?fields=id%2Cname`);
  });

  it("ASP.NET: PascalCase on the wire with a custom page envelope", async () => {
    const { calls, transport } = backend((request) =>
      request.method === "GET"
        ? {
            body: {
              Items: [{ EmployeeId: 1, FirstName: "Ada" }],
              PageNumber: 1,
              PageSize: 20,
              TotalCount: 1,
            },
          }
        : { body: { EmployeeId: 2, FirstName: "Grace" } },
    );
    const api = defineApi({
      baseURL,
      transport,
      transforms: { request: { keys: "PascalCase" }, response: { keys: "camelCase" } },
      resources: {
        employees: {
          path: "/employees",
          idKey: "employeeId",
          paginationConfig: {
            strategy: "page",
            fields: {
              data: "Items",
              page: "PageNumber",
              pageSize: "PageSize",
              total: "TotalCount",
            },
            params: { page: "pageNumber", pageSize: "pageSize" },
          },
          operations: {
            preset: ["getAll", "create"],
            // query names stay camelCase for this backend; only bodies are PascalCase
            getAll: { transforms: { request: false } },
          },
        },
      },
    });

    const page = await api.employees.getAll({ pagination: { page: 1, pageSize: 20 } });
    expect(page.data).toEqual([{ employeeId: 1, firstName: "Ada" }]);
    expect(calls[0]?.url).toContain("pageNumber=1");
    expect(await api.employees.create({ firstName: "Grace" })).toEqual({
      employeeId: 2,
      firstName: "Grace",
    });
    expect(bodyOf(calls[1]!)).toEqual({ FirstName: "Grace" });
  });
});
