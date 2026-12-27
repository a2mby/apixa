# Schemas and `ApiState` (ADR-006)

Implemented and released in stable `apixa@3.0.0`; see [ADR-006](../../decisions/006-operation-schema-and-simplified-api-state.md).

## `ApiState` is a map of entities

```ts
// before (removed)
interface ApiState {
  products: {
    entity: Product;
    operations: { setStock: { body: StockBody; response: Product } };
  };
}

// after
interface ApiState {
  products: Product;
}
```

The entity is compile-time metadata for built-in operations only. Runtime resources need no entry;
an entry for a resource that does not exist at runtime is still a type error. Old `{ entity, list,
query, operations }` wrappers are rejected with a migration message. `query` serialization options
(`queryArrayFormat`, `query: { nulls, ... }`, `querySerializer`) are unaffected; only the _type_ of a
list query moved to `schema.query`.

## `schema` on an operation

```ts
import { defineApi } from "apixa";
import { z } from "zod"; // or Valibot, ArkType, any Standard Schema V1 validator

const api = defineApi<ApiState>()({
  baseURL: "/api",
  resources: {
    products: {
      path: "/products",
      operations: {
        preset: "all",
        create: { schema: { body: CreateProduct, response: ProductSchema } },
        getAll: { schema: { query: ProductFilters } },
        setStock: {
          method: "PATCH",
          path: "/:id/stock",
          schema: { body: StockSchema, response: ProductSchema },
        },
      },
    },
  },
});
```

- Explicit object only: `{ body?, query?, response?, item?, error?, entity? }`. A bare `schema: X` is rejected.
  `entity: false` is the only `entity` value. `error: false` turns off an inherited resource error schema.
- Types: body and query = schema **input**; response = schema **output**. Without a schema, custom
  payloads are `unknown`. An operation `schema.response` replaces that operation's result type.
- Runtime: `body` and `query` run before anything is sent or mocked, once per call. The parsed value is
  used from then on. `body` and `response` may be async; `query` must be synchronous (an async query
  validator is a `ConfigError`). A missing body or query is validated as `undefined`.
- `response` runs **after** `unwrap`, key transforms, pagination normalization, `response.parse`,
  `response.validate`, and `middleware.onResponse`, and **before** final built-in structural and
  pagination contract enforcement. It validates what the call returns; for a paginated `getAll` that
  is the whole page object. The resource entity schema is not also applied.
- `response.parse` (including `settings.response.parse`) and `schema.response` compose. Parse runs
  before `onResponse`. The schema then validates the post-middleware value, and its output is the
  result. A resource entity schema's output stays the builtin result type when that schema actually
  runs. `schema: { entity: false }` skips it, so the result type is the parsed value instead.

- `item` validates and types each row where `response` would see the whole result: the `data` of a paginated operation, or
  the items of a [`bulk`](./custom-operations.md#partial-failures) one. It runs before `response` and replaces the entity schema.
- `query: "infer"` on a list types the filters from the entity (its plain fields) and checks nothing at runtime.

## Resource `schema`

```ts
products: {
  path: "/products",
  schema: { entity: ProductSchema, error: LaravelErrorSchema },
}
```

`schema.entity` (or its older name `schema.response`) is the entity validator and the inferred entity type. It applies to `getById`,
`create`, `update`, and `patch`; to `getBy` and `findFirst` (or `null`); and to each item of
`getAll`, `getMany`, and `createMany` (`data` items when paginated). It does not apply to `count`,
`exists`, `delete`, `deleteMany`, or custom operations. `schema: { entity: false }` on a builtin
skips it for that operation. Resource `body` and `query` are rejected; put those on the operation.

`schema.input` is what a write sends when it differs from the entity. It types and validates `create` and each record of
`createMany`, and types `update` and `patch` as a partial of it. An operation's own `schema.body` replaces it. A name in
`fileFields` may belong to the input only.

`schema.error` validates a non-success JSON body. The call still fails. A match becomes
`HttpError.data` (the parsed value). A mismatch is `SchemaValidationError` with `phase: "error"`,
the HTTP status, and the original body ([`edition: "next"`](../migrations/edition-next.md) keeps the `HttpError`). `schema: { error: false }` disables an inherited error schema.
Protocol steps of an advanced transfer do not inherit the resource entity schema, error schema, or a
custom response order. The outer operation still does.

The API can declare one too: `defineApi({ schema: { error: Problem } })`. Resources and operations merge over it, and
`schema: { error: false }` on a resource drops it there. An operation that does not read JSON ignores `schema.error`.

`error` takes one validator (every non-2xx status), or a status map with one validator per status:

```ts
schema: { error: { 404: NotFound, 422: Invalid, "5XX": ServerError, default: Problem } }
```

- Keys are an exact status from `300` to `599` (`404` or `"404"`), a range (`"3XX"`, `"4XX"`, `"5XX"`) or
  `default`. A success status is not a key: the success body is `schema.response`.
- For a failed response Core uses the **first** match: the exact status, then its range, then `default`.
  Entries are never combined, so only the `404` entry sees a `404` body.
- A value is a validator, or `false` to skip validation for that status (it does not fall through to a
  wider entry). A status with no entry is not validated: the call fails with a plain `HttpError` that
  carries the raw body. Add `default` to validate everything else.
- A single validator is the same as `{ default: validator }`, so existing configuration keeps its meaning.
- On an operation, a status map is merged over the resource's key by key (the operation wins, the other
  resource keys stay, a resource validator stays as `default`). An operation validator replaces the whole
  resource configuration, and `error: false` turns every inherited entry off.
- An unknown key, a `1xx` or `2xx` status or a value that is not a validator or `false` is a `ConfigError`
  when the client is built.

- Use `emptyResponse` (`import { emptyResponse } from "apixa"`) as `schema: { response: emptyResponse }`
  on operations that return no payload (`204`, `205`, empty body, or `null`/`undefined`) to type the
  operation as `Promise<void>` and reject non-empty bodies with `SchemaValidationError`.
- `{ kind, run }` operations cannot declare a schema. Body schemas need an operation that sends a body.
- Failures are `SchemaValidationError` (extends `ValidationError`, `code: "VALIDATION_ERROR"`):
  `phase` (`"body" | "query" | "response" | "error"`), `resource`, `operation`, `issues`. Not retried.
  `"error"` is a non-success HTTP body, not a successful result.
- Pagination controls (`page`, `pageSize`, ...) bypass `schema.query`; do not declare them in it.

## `apixa/validation` (Zod)

```ts
import { defineApi, z } from "apixa/validation";

create: {
  schema: {
    body: { name: z.string(), price: z.coerce.number(), dims: { w: z.number(), h: z.number() } },
    response: ProductSchema,
  },
},
```

A plain object of Zod schemas becomes `z.object(...)`, nested objects included, in `body`, `query`, `response`, `entity`, `input`,
`item` and each status of an `error` table. Use explicit Zod for
arrays, primitives, unions, nullable, files (`z.instanceof(File)`), blobs and streams. Install `zod`
(`^4`) yourself; it is an optional peer dependency used only by this entry.

## Describing a client

`describeApi(client)` returns what a client built by `defineApi()` or `defineApis()` declares, for
tooling such as an OpenAPI exporter. It is plain data plus the validator objects you passed, so a tool
can read a path or call `~standard.jsonSchema` on a schema. It is frozen, built once and the same
object on every call; anything else throws a `ConfigError`.

```ts
import { defineApi, describeApi } from "apixa";

const api = defineApi({
  baseURL: "https://api.example.com",
  resources: { users: { path: "/users" } },
});

const description = describeApi(api);
description.resources.users?.operations.getById;
// { source: "declarative", builtin: true, kind: "read", method: "GET", path: "/users/:id",
//   pathParams: ["id"], hasBody: false, schema: { entity: { schema, mode: "entity" }, error }, wire, ... }
```

- Per resource: `path`, `idKey`, `mocked`, the entity schema, the resource error schemas and the file
  field names. Per operation: method, full path template, path parameter names, `hasBody`, the `body`,
  `query`, `response`, entity and merged `error` schemas, the pagination strategy name and the
  idempotency header name. A mocked resource describes like a live one, with `mocked: true` and no data.
- A function operation (`{ kind, run }`) appears as `source: "function"` with only its name and kind:
  its requests are built in your code, so Core does not guess a method, path or schema.
- `wire` has flags only: `unwrap`, `parse` and `validate`, and `requestKeys` / `responseKeys` for key
  transforms. They say that Core reshapes the body or renames keys, so the declared schemas are not
  exactly what travels on the wire.
- It never carries the transport, middleware, hook or transform functions, header values, tokens, mock
  data or a secret. `baseURL` is its origin and path only.
- Core does not know a success status code, path parameter types, security schemes or descriptions.
  A resource typed only by a TypeScript type has no runtime schema to describe.

## Reading some fields

`select` in a call returns only the named fields, and the type follows:

```ts
import { defineApi } from "apixa";

const api = defineApi<{ users: { id: number; name: string; bio: string } }>()({
  baseURL: "https://api.example.com",
  resources: { users: { path: "/users" } },
});

const names = await api.users.getAll({ select: ["id", "name"], query: { fields: "id,name" } });
// { id: number; name: string }[]
```

It works on the builtins that return entities. Nothing is sent for it: ask the backend for fewer fields with its own query
parameter, as above. The entity schema is skipped, because the record may be partial. React hooks refuse it, because the
cache holds whole records; use the hook's own `select`.

## Mock handlers

A custom operation's `mock` handler runs after validation, so it receives the parsed body and query.
Its `body`, `query` and result are typed loosely (`unknown`); the response schema still validates the
returned value.
