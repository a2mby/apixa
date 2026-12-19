# Recipes for common backend shapes

Definitions for wire formats that need more than the defaults. Each one comes from a working backend
of the field test and is run against that backend's wire shape in `tests/docs/recipes.test.ts`;
every block on this page is also type-checked. Only the part that is specific to the shape is shown.

| Backend shape                                         | What it needs                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------------ |
| [Strapi](#strapi)                                     | `strapi` preset, rows flattened by `response.parse`, body wrapped  |
| [JSON:API](#jsonapi)                                  | media type headers, `parseList` for `meta.page`, `response.unwrap` |
| [Laravel paginator](#laravel-paginator)               | `laravel-paginator` preset, `snake_case` transforms                |
| [NestJS](#nestjs-nestjs-typeorm-paginate)             | `nestjs` preset                                                    |
| [GitHub-style Link header](#github-style-link-header) | `parseList` reading the `Link` header, no totals                   |
| [JSON-RPC](#json-rpc)                                 | function operations over one endpoint, errors inside a `200`       |
| [Empty filter arrays](#filters-with-an-empty-array)   | `query.emptyArrays: "empty"`                                       |
| [ASP.NET](#aspnet)                                    | `PascalCase` bodies, a custom page envelope through `fields`       |

The presets and the `fields`, `params` and `parseList` options are described in
[pagination](./pagination.md); transforms in the [Core README](../../../packages/core/README.md).

## Strapi

Strapi v4 sends rows as `{ id, attributes }` inside `{ data, meta }` and expects a written body as
`{ data: body }`. `response.parse` receives the entity, or the whole page for a list, so the
flattening walks both. The body wrapper lives in the body schema's output.

```ts
import { defineApi } from "apixa";
import { z } from "zod";

type Row = { id: number; attributes: Record<string, unknown> };
const isRow = (v: unknown): v is Row =>
  typeof v === "object" && v !== null && "id" in v && "attributes" in v;

const flatten = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(flatten);
  if (isRow(v)) return { id: v.id, ...v.attributes };
  if (typeof v === "object" && v !== null)
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, flatten(x)]));
  return v;
};

export const api = defineApi({
  baseURL: "https://cms.example.com/api",
  response: { unwrap: "data", parse: flatten },
  resources: {
    articles: {
      path: "/articles",
      paginationConfig: "strapi",
      operations: {
        preset: ["getAll", "getById", "create"],
        create: {
          schema: { body: z.object({ title: z.string() }).transform((data) => ({ data })) },
        },
      },
    },
  },
});
```

## JSON:API

Resources arrive as `{ type, id, attributes }` and page metadata under `meta.page`. Page parameters
use bracket names, and the media type goes in `Accept`. Relationships and `included` can be
resolved in the same `fromJsonApi` function.

```ts
import { defineApi } from "apixa";

type Resource = { type: string; id: string; attributes?: Record<string, unknown> };

const fromJsonApi = (body: unknown): unknown => {
  const data = (body as { data?: Resource | Resource[] | null }).data;
  const flat = (r: Resource) => ({ id: r.id, ...r.attributes });
  return Array.isArray(data) ? data.map(flat) : data ? flat(data) : data;
};

export const api = defineApi({
  baseURL: "https://booking.example.com",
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
```

## Laravel paginator

A paginator returned straight from `paginate()` has `data`, `total`, `current_page` and `per_page`
at the top level. Use `laravel` instead for an API resource collection (`meta.total`).

```ts
import { defineApi } from "apixa";

export const api = defineApi({
  baseURL: "https://inventory.example.com",
  transforms: { request: { keys: "snake_case" }, response: { keys: "camelCase" } },
  resources: {
    skus: {
      path: "/skus",
      paginationConfig: "laravel-paginator",
      operations: { preset: ["getAll", "create"] },
    },
  },
});
```

## NestJS (`nestjs-typeorm-paginate`)

`{ items, meta: { totalItems, currentPage, itemsPerPage } }`, queried with `page` and `limit`.

```ts
import { defineApi } from "apixa";

export const api = defineApi({
  baseURL: "https://admin.example.com",
  resources: { users: { path: "/users", paginationConfig: "nestjs" } },
});
```

## GitHub-style Link header

The body is a bare array, and the only paging signal is `Link: <…?page=2>; rel="next"`. There is no
total, so the page has `hasMore` and no `total`. In a browser the backend must list `Link` in
`Access-Control-Expose-Headers`.

```ts
import { defineApi } from "apixa";

export const api = defineApi({
  baseURL: "https://issues.example.com/repos/octo/hello",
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
```

## JSON-RPC

Every call is a `POST` to one endpoint, and an application error comes back inside a `200`. Function
operations (`{ kind, run }`) send the envelope through `ctx.request` and turn `error` into your own
exception. A `POST` is `kind: "write"`, so a read over RPC is a write operation. Builtin names such as
`create` take a bare function instead of `{ kind, run }`.

```ts
import { defineApi, type OperationFnContext } from "apixa";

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

export const api = defineApi({
  baseURL: "https://crm.example.com",
  resources: {
    contacts: {
      path: "/rpc",
      operations: {
        preset: [],
        get: {
          kind: "write",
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
```

## ASP.NET

Bodies are `PascalCase` and the page envelope has its own names. This backend reads query names in
`camelCase`, so the list call opts out of the request transform.

```ts
import { defineApi } from "apixa";

export const api = defineApi({
  baseURL: "https://hr.example.com/api",
  transforms: { request: { keys: "PascalCase" }, response: { keys: "camelCase" } },
  resources: {
    employees: {
      path: "/employees",
      idKey: "employeeId",
      paginationConfig: {
        strategy: "page",
        fields: { data: "Items", page: "PageNumber", pageSize: "PageSize", total: "TotalCount" },
        params: { page: "pageNumber", pageSize: "pageSize" },
      },
      operations: {
        preset: ["getAll", "create"],
        getAll: { transforms: { request: false } },
      },
    },
  },
});
```

## Filters with an empty array

By default an empty array in `query` is left out of the URL, so a filter UI that sends
`{ status: [] }` asks for everything. When an empty selection must reach the backend, send it as an
empty parameter (`?status=`):

```ts
import { defineApi } from "apixa";

export const api = defineApi({
  baseURL: "https://shop.example.com",
  query: { emptyArrays: "empty" },
  resources: { items: { path: "/items" } },
});
```

Errors in `application/problem+json` work with `schema.error`, as in [errors](./errors.md).
