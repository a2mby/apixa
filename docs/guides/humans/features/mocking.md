# Mocking

Status: **implemented**. `mock` supplies data. Operation behavior stays in `operations`. Mocking does not fall through to the network.

| Form                                 | Use it when                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------ |
| `mock: [{ id: "1", name: "Ada" }]`   | The records belong to this app; they are checked and copied when the client is built |
| `mock: () => import("./users.json")` | The records are large and should load on first use                                   |
| `mock: "users-mock"`                 | You want a built-in catalog id, loaded on first use                                  |
| `mock: { data, idKey, seed }`        | You also need an id key and a `seed` window (`limit`, `offset`)                      |

The identity field is declared once. A resource-level `idKey` already applies to the mock, so `mock: { idKey }` is only needed when the resource has no `idKey`. If both are set they must name the same field: different literals are a type error, and a client built with them throws `ConfigError`.

```ts
import { defineApi } from "apixa";

const api = defineApi({
  baseURL: "/api",
  resources: {
    pets: { path: "/pets", mock: [{ id: "1", name: "Rex" }] },
  },
});

const pets = await api.pets.getAll();
```

An inline array is copied when `defineApi()` runs, so later edits to your array never change the mock. The store itself still fills lazily on the first call. Providers and catalog ids load on that first call; `resetMock()` restores what was loaded, without calling the provider again.

Loading is shared and safe to retry:

- Calls made while a provider is loading join that one load and share its result. If it fails, they all get the same `MOCK_LOAD` error, nothing is stored, and the next call tries again.
- A timeout or `signal` on a call stops only that call from waiting. The provider keeps running, and a successful result is kept even if every caller gave up.
- `resetMock()` restores the loaded data without calling the provider again. If a load is still in flight, its waiters reject at once and the next call starts a new load; the old provider's late result is thrown away.
- A provider cannot be cancelled and there is no provider timeout. If one never settles, call `resetMock()` to recover. Fixture functions on file fields run again when a reset reseeds files, and a failed file load can call the provider again on retry.

All 13 built-ins run against that store. None of them calls another built-in. Custom behavior is a `mock` handler on a declarative operation.

## Resetting together with TanStack Query

`resetMock()` and the TanStack `QueryClient` are separate stores, and neither resets the other:

- `resetMock(api)` restores records and virtual files only. Cached query data keeps the old rows, is not marked stale, and can hold `mock-file://` references whose files are gone. A read inside `staleTime` is still answered from the cache.
- `queryClient.clear()`, `resetQueries()` and `removeQueries()` empty the cache only. Mock records and files stay.

To start both from scratch, reset the mock first, then the cache:

```ts
resetMock(api);
await queryClient.resetQueries({ queryKey: ["users"] }); // or queryClient.clear() between tests
```

In the other order, an active query refetches the old mock state before the reset lands. A fresh `QueryClient` per test avoids the question. Evidence: `tests/react/integration-mock-reset.test.tsx`.

## Retries and idempotency

- Core retries only transient transport failures. A mocked call has no transport, so Core never retries it, whatever `retry.methods` says.
- A failed write (validation, abort, a store refusal, a handler that throws) changes no record, id or virtual file, so an opt-in TanStack mutation `retry` of it has no side effect.
- A write that commits and then fails, for example on `schema.response` (see [Response contract](#response-contract)), is not undone. A TanStack `retry` writes it again, with a new record and a new virtual file each time.
- The mock receives the `Idempotency-Key` (it is on `request.headers` in `onRequest`) but does not deduplicate on it. Only a real backend can. Do not test duplicate suppression against a mock.

Evidence: `tests/react/integration-retries.test.tsx`.

## Filtering

`getAll`, `findFirst` and `count` filter with `query`. Every key is an ordinary field, matched exactly:

```ts
await api.users.getAll({ query: { name: "Adam", order: "active" } }); // both fields must match
await api.users.getAll({ query: { role: ["admin", "owner"] } }); // an array means "any of"
await api.users.getAll({ query: { id: [1, 3] } }); // ids
```

- **Exact, flat, case sensitive.** `"Ad"` does not match `"Adam"`, and nested paths are not supported.
- **Concrete values compare as strings.** `30` matches `"30"`, and `true` matches `"true"`. A record without the field never matches, not even `"undefined"`. `null` matches a field that holds `null`. An empty array matches nothing.
- **Unknown keys are fields.** `sort`, `order`, `limit` and `q` get no special treatment, so `{ order: "active" }` filters on an `order` field. A key no record has matches nothing. There is no mock sorting: records come back in insertion order, and only `getMany` has a local `sortBy`.
- **`id` and `id[]` mean the identity field.** With `idKey: "uuid"`, `{ id: 1 }` and `{ uuid: 1 }` both select that record. Give both and both must match.
- **Paging keys** (`page`, `pageSize`, `cursor`, `offset`) are not filters.

Filters belong to the operations that list records. `getById`, `getBy`, `exists` and `getMany` look records up by id or field, so they ignore `options.query`: backend parameters such as `include`, `expand` or `fields` mean nothing to an in-memory store. `getMany` keeps its own options (`sortBy`, paging).

## Ids on create

`create` and `createMany` generate an id only when every existing id is numeric, so the rule follows your data:

| Existing ids                           | `create({ name })` gives      | Without an id                                         |
| -------------------------------------- | ----------------------------- | ----------------------------------------------------- |
| `1, 2, 3`                              | `{ id: 4, … }`                | generated, as a number                                |
| `"1", "2", "3"`                        | `{ id: "4", … }`              | generated, as a string                                |
| `"usr_a1", "usr_b2"` or `"001", "002"` | rejected                      | `MOCK_INVALID_INPUT`: supply an id                    |
| none (`mock: []`)                      | rejected until an id is given | the first explicit id decides, then as in a row above |

A numeric id is a whole number written without leading zeros, so `"001"` is a code, not a number. When the first record is a number the generated ids are numbers; when it is a numeric string they are strings. An empty dataset has nothing to infer from, so its first record needs an explicit id (`5` makes later ids numbers, `"5"` strings, `"usr_a1"` explicit ids). A `createMany` on an empty dataset uses its first explicit id. A rejected call decides nothing.

Generated ids count up from the largest seeded id, are never reused after a delete, and skip ids that are taken. In `createMany`, they also skip any explicit id elsewhere in the same batch. With non-numeric ids every record in a `createMany` needs its own id, and one missing id rejects the whole batch with nothing inserted. The identity field is your `idKey` (default `id`).

`update` replaces the record (properties set to `undefined` are left out, like in `patch`); `patch` merges top-level fields.

Named catalog ids (`mock: "users-mock"`) come from `MockDatasetCatalog`. Import `apixa/mocking/register` before the first call. Application records do not need a catalog change: [Extend mock dataset types](../contributing/extend-mock-dataset-types.md).

Paging, loading, and dataset subpaths: [Mocking package README](../../../../packages/mocking/README.md). Rules that mock shares with live calls, including pagination limits: [conventions](../../../conventions.md#mocking-client-scoped-data-first).

## Custom operations

Built-ins are simulated for you. Anything else needs a handler you write. Two forms exist, and they take different contexts: a declarative operation with a `mock` handler, and a function operation (`{ kind, run }`) that calls `ctx.request()`.

### Declarative custom operations

Define the operation once: HTTP method, path, and the schemas you need. `path` is relative to the resource (`/users` + `/search`). `:name` segments are path parameters. `schema` is a [Standard Schema](https://standardschema.dev) object (`body`, `query`, `response`); Zod, Valibot, and ArkType all qualify.

The same object is the live operation and the mocked one. With no `mock` on the resource, Apixa sends the HTTP request and ignores `mock`. With `mock` on the resource, Apixa runs the handler and does not send the request. A custom operation on a mocked resource that has no handler rejects with `MOCK_UNSUPPORTED`.

`schema.body` and `schema.query` type the call and run before the handler. An invalid call never reaches the handler. Inside the handler, `body` is still `unknown` and `query` is `Record<string, unknown>`.

```ts
import { defineApi } from "apixa";
import { z } from "zod";

type User = { id: number; name: string; role: string };

const seed: User[] = [
  { id: 1, name: "Ada", role: "member" },
  { id: 2, name: "Grace", role: "admin" },
];

const api = defineApi({
  baseURL: "/api",
  resources: {
    users: {
      path: "/users",
      mock: seed,
      operations: {
        search: {
          method: "GET",
          path: "/search",
          schema: {
            query: z.object({ role: z.string() }),
            response: z.object({ total: z.number() }),
          },
          mock: ({ store, query }) => ({
            total: store.list({ role: String(query.role) }).length,
          }),
        },
        rename: {
          method: "POST",
          path: "/:id/rename",
          schema: {
            body: z.object({ name: z.string() }),
            response: z.object({ id: z.number(), name: z.string(), role: z.string() }),
          },
          mock: ({ store, params, body }) => {
            const { name } = body as { name: string };
            return store.patch(params.id, { name });
          },
        },
      },
    },
  },
});

const found = await api.users.search({ query: { role: "admin" } });
const renamed = await api.users.rename({ name: "Ada Lovelace" }, { params: { id: 1 } });
```

`search` takes one options object. `rename` takes the body first, then options, because `POST` sends a body. `found` is `{ total: number }`. `renamed` is the response schema's output.

### Handler context

The handler receives one object. It may return a value or a promise of one.

| Field                   | What you get                                                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `records`               | A fresh copy of every record, on every access. Read it once into a variable. Editing the array leaves the store unchanged                                        |
| `store`                 | The resource store. `get`, `exists`, and `list` return copies. `create`, `update`, `patch`, and `delete` change the store                                        |
| `params`                | Shallow copy of the path parameters (`:id` on `/:id/rename` is `params.id`, `string \| number`)                                                                  |
| `query`                 | Shallow copy of the query after middleware and key transforms. On a paginated operation this includes the normalized paging keys. Typed as a record of `unknown` |
| `body`                  | The body after `schema.body` validation and key transforms. Typed `unknown`. The handler context does not clone it again                                         |
| `signal`                | Aborts when the call is cancelled or times out. The call rejects then. A handler that has already started may still be running; its draft is dropped             |
| `files`                 | Read-only view of the client's virtual files                                                                                                                     |
| `resource`, `operation` | Their names                                                                                                                                                      |

`records` includes writes this handler has already made through `store`. Each read copies every record, so assign it once. Filter with `store.list(query)` when you only need a subset.

A `store` used after the handler has returned rejects. Change records through `store`.

The returned value is passed on as given. `DELETE` returning `null` or `undefined` answers `204`. On a paginated operation, an array is paginated for you and an object is kept as a finished page.

### `ctx.store`

Seven methods, all synchronous:

| Method              | Effect                                                                                                                        |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `get(id)`           | One record, as a copy. A missing id rejects with `MOCK_NOT_FOUND`                                                             |
| `exists(id)`        | Whether that id is present                                                                                                    |
| `list(query?)`      | Matching records, each a copy. No query returns every record                                                                  |
| `create(input)`     | Appends a record and returns a copy. Id generation follows [Ids on create](#ids-on-create). A taken id is `MOCK_DUPLICATE_ID` |
| `update(id, input)` | Replaces the record and keeps its id. Properties set to `undefined` are left out. Returns a copy                              |
| `patch(id, input)`  | Merges the given top-level fields and returns a copy                                                                          |
| `delete(id)`        | Removes the record. A missing id is `MOCK_NOT_FOUND`                                                                          |

`get`, `exists`, and `list` do not change the store. `create`, `update`, `patch`, and `delete` change the draft for this call, which is the same store the rest of the resource uses. Those writes stay after the handler returns successfully. A handler that throws, or a call that is cancelled, leaves the store as it was.

`list({ role: ["admin", "editor"] })` uses the same rules as [Filtering](#filtering): exact match, and an array means any of. Every given field must match. `page`, `pageSize`, `cursor`, and `offset` are not filters.

### Response contract

`schema.response` is the operation's response contract. There is no separate mock schema. The caller receives the schema's **output**.

At runtime the handler result goes through the same response processing as a live response: key transforms, `response.parse`, `onResponse`, then `schema.response`. A value that fails the schema rejects with `SchemaValidationError`. That check runs after the handler's draft has already been committed, so a schema failure does not roll the write back.

In TypeScript, `schema.response` sets the call's result type to the schema output. The handler's return value is **not** checked against the schema at compile time: `mock: () => ({ count: 1 })` against `{ total: number }` type-checks, and the runtime schema check rejects it with `SchemaValidationError`. To have the compiler check one handler, annotate its return with the schema's input type. `ctx` stays fully typed:

```ts
const Stats = z.object({ total: z.number() });

stats: {
  kind: "read",
  method: "GET",
  path: "/stats",
  schema: { response: Stats },
  mock: ({ records }): z.input<typeof Stats> => ({ total: records.length }),
},
```

Why Apixa does not do this check for you (re-evaluated for v3.0.0 and left unchanged): the handler sits inside the same object literal that `defineApi` infers from, so a check derived from `schema.response` has to be added as one more inference site. That was tried twice. The first attempt made a handler without parameters depend on its own type (`TS2615` / `TS7023`) and was withdrawn. The second, non-circular attempt (a separate capture of `schema.response`) does reject a wrong result, but it also rejects valid handlers, for example returning the readonly `records` where the schema expects a mutable array. Its diagnostics point at the whole `operations` object rather than the handler. It would also have to be duplicated for the `apixa/validation` shorthand schemas and for `ctx.body` / `ctx.query`, which cannot be typed from `schema.body` / `schema.query` when key transforms change their shape. A check that rejects valid code is worse than the runtime validation that already exists.

Without `schema.response`, the call result is `unknown` and nothing validates the handler result. `defineApi<T>()` metadata does not supply a result type for a custom operation. A literal `responseType` or a typed `response.parse` can type the call on its own; neither one checks the handler against a response schema.

### `ctx.request()`

`ctx.request()` exists on a function operation (`{ kind, run }`, or a function passed directly). That operation has no `schema`.

On a live resource, `ctx.request()` is a real request through the normal pipeline. On a mocked resource, the same call is routed by method and path onto a built-in. An unsupported route rejects with `MOCK_UNSUPPORTED`. It is not sent as HTTP.

The path is relative to the resource. These are the routes that resolve:

| Request                                             | Runs                                   |
| --------------------------------------------------- | -------------------------------------- |
| `GET ""`, `POST ""`                                 | `getAll`, `create`                     |
| `GET /:id`, `PUT /:id`, `PATCH /:id`, `DELETE /:id` | `getById`, `update`, `patch`, `delete` |
| `GET /count`                                        | `count`                                |
| `POST /bulk`, `DELETE /bulk`                        | `createMany`, `deleteMany`             |

A single path segment is always an id. `GET /active` looks up the record whose id is `"active"`. A custom path such as `GET /stats` is not matched to a custom operation. Routing uses the table above, including when a built-in was given a different path. An absolute URL rejects with `MOCK_UNSUPPORTED`. Each `ctx.request()` is its own transaction: when a later request fails, the writes of earlier requests in the same function stay. `ctx.transfer()` is never simulated and rejects with `MOCK_UNSUPPORTED`, and a request whose method does not match the operation's `kind` rejects with `ConfigError` (as a rejected promise, so `.catch()` sees it). For any other mock behavior, use a declarative operation with a `mock` handler.

### Standalone `defineMockApi()` is gone

There is one way to define a mocked resource: `defineApi()` with an inline `mock`. The standalone
`defineMockApi()` (function operations over `ctx.rows()`, `ctx.defaults` and `ctx.fail()`, failing with
`MockApiError`) was removed in v3. Put the same behavior in a declarative operation's `mock` handler
(`ctx.store` replaces `rows()` and `defaults`, and `throw` of a `MockError` replaces `ctx.fail()`).
See [the migration](../migrations/v2-to-v3.md#definemockapi-removed).
