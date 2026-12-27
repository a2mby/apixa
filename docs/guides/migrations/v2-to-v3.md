# Migrating from Apixa v2 to v3

This is the library upgrade for code that already uses Apixa. A project that does not use Apixa yet starts at [Adopt Apixa](./adopt-apixa.md).

This guide covers the breaking changes and new capabilities between stable v2 (`apixa@2.0.0`) and stable **Apixa `3.0.0`** (`npm install apixa`). It also applies when upgrading from the `3.0.0-rc.0` or `3.0.0-rc.1` prereleases; [section 9](#9-behavior-finalized-after-the-release-candidates) lists what changed after them. The full list is in the [changelog](../../../CHANGELOG.md).

## 1. Built-in operations consolidated (16 -> 13)

Three redundant or ambiguous built-ins were removed from runtime generation, selection presets, and `MockStore` built-in execution:

- **Removed:** `getBySlug`, `upsert`, `search`
- **Retained (13 built-ins):**
  - `crud` (5): `getAll`, `getById`, `create`, `update`, `delete`
  - `extended` (8): `patch`, `count`, `createMany`, `deleteMany`, `getMany`, `exists`, `findFirst`, `getBy`

### How to migrate removed built-ins

Define them explicitly as declarative custom operations (with an optional `mock` handler if the resource is mocked), or use `getAll` / `update`:

```ts
// Before (v2)
await api.posts.getBySlug("hello-world");
await api.users.search({ query: { name: "Ada" } });
await api.users.upsert("1", { name: "Ada" });

// After (v3)
const api = defineApi({
  baseURL: "https://api.example.com",
  resources: {
    posts: {
      path: "/posts",
      operations: {
        getBySlug: {
          kind: "read",
          method: "GET",
          path: "/slug/:slug",
          mock: ({ store, params }) => store.list({ slug: params.slug })[0] ?? null,
        },
      },
    },
    users: {
      path: "/users",
      operations: {
        search: {
          kind: "read",
          method: "GET",
          path: "/search",
        },
      },
    },
  },
});

await api.posts.getBySlug({ params: { slug: "hello-world" } });
await api.users.search({ query: { name: "Ada" } });
// Or filter directly with getAll:
await api.users.getAll({ query: { name: "Ada" } });
// Replace upsert with update or an explicit write operation:
await api.users.update("1", { name: "Ada" });
```

> **Note on custom declarative operations:** Declarative reads (`GET`/`HEAD`/`OPTIONS`) take one `options` object (`{ params, query, headers, ... }`). Declarative writes (`POST`/`PUT`/`PATCH`/`DELETE`) default to `hasBody: true` (`(body, options?)`); set `hasBody: false` if a custom write endpoint takes no body and should be called with `{ params: { id } }`. After `3.0.0`, a custom `DELETE` has no body by default, see [the changes since `3.0.0`](./from-3.0.0.md).

## 2. `update` and `patch` take positional `(id, body, options?)`

In v3 (finalized in [ADR-007](../../decisions/ADR-007-apixa-v3-unified-api-contract.md)), every body-bearing built-in write takes `body` as a positional argument and `options` as the trailing parameter: `create(body, options?)`, `update(id, body, options?)`, `patch(id, body, options?)`, `createMany(items, options?)`, and `deleteMany(ids, options?)`. Passing `{ body }` in the second argument of `update` or `patch` is rejected at compile time when `body` is not an entity field, and missing `body` throws `ValidationError` at runtime.

```ts
await api.users.update("42", { name: "Ada Lovelace" });
await api.users.patch("42", { active: true }, { headers: { "X-Reason": "audit" } });
```

### React hooks (`apixa/react`)

Inherited mutations and optimistic updaters mirror the exact Core parameter tuple (`[id, body, options?]`):

```tsx
const users = useResourceMutation(api.users, {
  queryKey: ["users"],
  mutations: {
    update: {
      optimistic: {
        detail: ([id]) => id,
        update: (current, [, body]) => ({ ...current, ...body }),
      },
    },
  },
});

await users.update("42", { name: "Grace" });
await users.patch("42", { active: false });
```

### `defineMockApi()` removed

`defineMockApi()` (`apixa/mocking`, and the root `apixa` export) and its types are **removed**. It was a second API-definition system that adapted the mock engine to its own calling conventions. In v3, `defineApi()` with an inline `mock` is the only way to define a resource, mocked or live. `@apixa/mocking` (the `apixa/mocking/*` subpaths) now provides dataset infrastructure only.

Removed exports: `defineMockApi`, `MockApiError`, `MockApiErrorCode`, `MockingErrors`, `InvalidSliceError`, and the adapter types (`MockApi`, `MockApiConfig`, `MockApiConfigInput`, `MockApiResourceInput`, `MockResourceConfig`, `MockResource`, `MockOperationContext`, `MockOperationFn`, `MockOperationValue`, `MockResourceDefaults`, `MockSlice`, `Page`, `CursorPage`, `OffsetPage`, `PaginationConfig`, `PageParams` and `ResourceInput`). The full record is in [public-api.md](../../public-api.md#v300-breaking-removal-definemockapi). Unchanged: `loadDataset`, `listDatasetIds`, `apixa/mocking/datasets/*`, `apixa/mocking/register`, `apixa/mocking/node`, and the file helpers (`mockFiles`, `mockFileFixture`, `mockFixtureRef`, `MockFileStorage`).

```ts
// Before (v2)
import { defineMockApi } from "apixa/mocking";

const mockApi = defineMockApi({
  resources: {
    users: { type: "users-mock", operations: "read" },
    comments: { type: "comments-mock", paginationConfig: "page" },
    products: { type: "products-mock", seed: { limit: 20 }, slice: 50 },
  },
});
await mockApi.comments.getAll({ page: 1, pageSize: 10, postId: "1" });

// After (v3)
import { defineApi } from "apixa";
import "apixa/mocking/register"; // once per app, for named datasets

const api = defineApi({
  baseURL: "https://api.example.com/v1",
  resources: {
    users: { path: "/users", mock: "users-mock", operations: "read" },
    comments: { path: "/comments", mock: "comments-mock", paginationConfig: "page" },
    products: {
      path: "/products",
      mock: { data: "products-mock", seed: { limit: 20 } },
      slice: 50,
    },
  },
});
await api.comments.getAll({ query: { page: 1, pageSize: 10, postId: "1" } });
```

| `defineMockApi` (v2)                                          | `defineApi` with `mock` (v3)                                                                   |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `type: "<dataset-id>"`                                        | `path` plus `mock: "<dataset-id>"`, and `import "apixa/mocking/register"` once                 |
| Flat form `defineMockApi({ users: "users-mock" })`            | `resources: { users: { path: "/users", mock: "users-mock" } }`                                 |
| Flat filter `getAll({ postId: "1" })`, `findFirst({ ... })`   | `getAll({ query: { postId: "1" } })`; paging keys also go under `query`                        |
| `paginationConfig` on the standalone resource                 | The same key on the Core resource, with Core's strategies, presets and live/mock parity        |
| `seed: { limit, offset }`                                     | `mock: { data, seed: { limit, offset } }`                                                      |
| `slice`                                                       | `slice` on the Core resource (unchanged semantics; invalid values are a `ConfigError`)         |
| Function operation `(ctx, ...args) => ...` with `ctx.rows()`  | A declarative operation with a `mock` handler: `mock: ({ store, params, query, body }) => ...` |
| `ctx.defaults.*`                                              | `ctx.store` (`get`, `exists`, `list`, `create`, `update`, `patch`, `delete`)                   |
| `throw ctx.fail("NOT_FOUND", message)`                        | `throw new MockError("MOCK_NOT_FOUND", message)`, or a store call that fails the same way      |
| `catch (e) { e instanceof MockApiError }`                     | `isMockError(e)` and `e.code`                                                                  |
| `fileFields`, `fileLimits`, `fixtures`, `storage` on the item | The same names on the Core resource (`fixtures` and `storage` live inside the `mock` object)   |

Errors change class and, for some, timing:

| `MockApiError` code (v2)              | v3                                                                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `INVALID_CONFIG` (a bad definition)   | `ConfigError`, thrown by `defineApi()` when the client is built. Mock use that cannot be simulated is `MockError` `MOCK_UNSUPPORTED` |
| `UNKNOWN_DATASET`                     | A type error for an unknown `mock: "<id>"`; at runtime `MockError` `MOCK_LOAD` on the first call (not when the client is built)      |
| `INVALID_SLICE` (`InvalidSliceError`) | `ConfigError`, thrown when the client is built                                                                                       |
| `NOT_FOUND`                           | `MockError` `MOCK_NOT_FOUND`                                                                                                         |
| `DUPLICATE_ID`                        | `MockError` `MOCK_DUPLICATE_ID`                                                                                                      |
| `INVALID_INPUT`, `INVALID_PAGINATION` | `MockError` `MOCK_INVALID_INPUT` (an invalid `page`, `pageSize`, `cursor` or `offset` included)                                      |

The mocked client has the same 13 built-ins and the v3 `update(id, body, options?)` / `patch(id, body, options?)` signatures as a live one. Beyond the definition and the error handling, call sites change too: flat filters and paging keys move under `{ query }`, and a function operation called positionally (`rename("1", "Ada")`) becomes a declarative operation called like any other (`rename({ name: "Ada" }, { params: { id: "1" } })`). See the [Mocking guide](../features/mocking.md) and the [`apixa/mocking` README](../../../packages/mocking/README.md).

## 3. Unified `middleware` hook lists (with attempt hooks)

Separate `middleware`, `requestMiddleware`, `responseMiddleware`, and `errorMiddleware` properties are consolidated into a single `middleware: { onRequest?, onAttempt?, onAttemptResponse?, onResponse?, onError? }` object at root, resource, and operation levels:

```ts
// Before (v2)
const refresh: Middleware = async (ctx, next) => {
  const res = await next();
  return res.status === 401 ? next() : res;
};

const api = defineApi({
  baseURL: "https://api.example.com",
  middleware: [refresh],
  resources: { users: { path: "/users" } },
});

// After (v3)
import { defineApi, isHttpError, type MiddlewareHooks } from "apixa";

const authHooks: MiddlewareHooks = {
  onRequest: [
    (request) => {
      request.headers.set("Authorization", `Bearer ${getToken()}`);
    },
  ],
  onError: [
    async (error, { replay }) => {
      if (isHttpError(error) && error.status === 401 && replay) {
        await refreshToken();
        return replay();
      }
    },
  ],
};

const api = defineApi({
  baseURL: "https://api.example.com",
  middleware: authHooks,
  resources: { users: { path: "/users" } },
});
```

- Hook execution runs `root -> resource -> operation`, in array order within each level.
- `onRequest` middleware sees `request.query` already transformed by `transforms.request` (and
  renamed by live pagination `params`), while `request.body` transforms run after `onRequest`.
  Mutations to `request.query` or `request.url` stay synchronized across live transport, mocks,
  URLs, and `response.request` / `error.request` metadata (`request.query` wins on conflicts),
  and are re-validated against `schema.query` and pagination collision rules before dispatch.
- `onAttempt({ request, attempt })` runs before each live HTTP transport attempt with an isolated
  per-attempt `Headers` clone (`attempt` is zero-based: `0` for the first attempt).
- `onAttemptResponse({ request, attempt, response, retry })` runs after each live HTTP transport
  attempt before retry evaluation; calling `retry()` requests a bounded retry within the remaining
  `retry.count` and timeout budget.
- `onResponse` runs after `response` processing (`unwrap`, response transforms, `parse`, shaping,
  `validate`) and **before** `schema.response` and final built-in structural/pagination checks,
  with `ApiResponse.source` preserved; returning `undefined` keeps the current response.
- `onError` runs on failures: throwing replaces the error for later handlers, returning a non-`undefined`
  value recovers the call, returning `undefined` passes the original error on, and `replay` is
  `undefined` inside a replay.

## 4. Declarative operation `kind` derivation

Declarative HTTP operations now derive `kind` (`"read"` vs `"write"`) from their HTTP `method` (`GET`, `HEAD`, `OPTIONS` -> `"read"`; `POST`, `PUT`, `PATCH`, `DELETE` -> `"write"`). Passing `kind` on a declarative operation remains accepted when consistent, while function operations (`{ kind, run }`) still require an explicit `kind`.

## 5. Client-wide query serialization (`query`, `queryArrayFormat`, and `querySerializer`)

Configure query serialization once at the root of `defineApi` (root-only; not accepted on resources,
operations, or per call):

```ts
const api = defineApi({
  baseURL: "https://api.example.com",
  queryArrayFormat: "brackets", // "repeat" (default) | "comma" | "brackets"
  query: {
    nulls: "empty", // "omit" (default) | "empty" | "null"
    emptyArrays: "empty", // "omit" (default) | "empty"
    booleans: "number", // "string" (default) | "number"
  },
  // Or supply a custom serializer replacing the built-in builder:
  // querySerializer: (query) => new URLSearchParams(...).toString(),
  resources: { users: { path: "/users" } },
});
```

Nested plain objects encode using bracket notation (`filter[role]=admin`), `Date` encodes as ISO-8601, and unsupported values (`NaN`, `Infinity`, symbols, functions, circular references, nesting beyond depth 64) throw `SerializationError`.

## 6. Response pipeline, `response.unwrap` / `parse` / `validate`, `schema.response`, and `source`

Configure response envelope extraction, parsing, and validation at root, resource, or operation level (most specific wins; pass `false` on a hook or transform rule to disable an inherited rule):

```ts
const api = defineApi<{ users: User }>()({
  baseURL: "https://api.example.com",
  response: {
    unwrap: "data",
    validate: (data) => {
      if (!data) throw new Error("Empty payload");
    },
  },
  transforms: {
    response: {
      keys: "camelCase",
      exclude: ["meta"],
      preserve: ["metadata"],
      maxDepth: 64,
    },
  },
  resources: {
    users: { path: "/users" },
    health: {
      path: "/health",
      response: { unwrap: false, validate: false },
    },
  },
});

const full = await api.users.getById("1", { full: true });
// full.data   -> unwrapped, key-transformed, parsed, validated User
// full.source -> original parsed transport/mock body prior to response stages
```

- `response.parse` and `schema.response` can be used together: `response.parse` runs before `onResponse`, and `schema.response` runs **after** `onResponse` and before final built-in structural/pagination checks.
- Use `emptyResponse` (`import { emptyResponse } from "apixa"`) as `schema: { response: emptyResponse }` to type empty/204/205 operations as `Promise<void>`.
- Invalid collection payloads (for example `getMany` or `findFirst` receiving a non-array) now throw `ResponseShapeError` instead of silently collapsing to `[]`; valid empty arrays remain valid.
- Key transforms accept `KeyTransformConfig` (`{ keys, exclude?, preserve?, maxDepth? }`) or `false` (to disable an inherited transform rule) and throw `TransformError` on cycles, excessive depth (default `64`), or key collisions.

## 7. Pagination (`paginationConfig`, operation `pagination`, and call `options.pagination`)

Pagination is configured on a resource via `paginationConfig` (inherited by `getAll`) or per operation via `pagination` on `getAll`, `getMany`, and declarative custom operations:

```ts
const api = defineApi<{ users: User }>()({
  baseURL: "https://api.example.com",
  resources: {
    users: {
      path: "/users",
      paginationConfig: { strategy: "page", preset: "laravel" },
      operations: {
        exportAll: { kind: "read", method: "GET", path: "/all", pagination: false },
      },
    },
  },
});

const page = await api.users.getAll({ pagination: { page: 2, pageSize: 25 } });
// Logical pagination keys are also accepted in options.query:
// await api.users.getAll({ query: { page: 2, pageSize: 25 } });
```

- **Strict key roles:** Resource definitions accept `paginationConfig` only (resource `pagination` is rejected with `ConfigError`). Operation definitions accept `pagination` only. Call options accept logical pagination keys in `options.pagination` or `options.query` (passing any logical key in both `options.pagination` and `options.query` throws `ValidationError`; passing `options.pagination` on a non-paginated operation throws `ConfigError`).
- Accepted forms: `true` (`"page"`), `"page"`, `"cursor"`, `"offset"`, preset shorthands (`"laravel"`, `"laravel-paginator"`, `"strapi"`, `"payload"`, `"nestjs"` — defaulting to `"page"`), `false` (disables resource pagination on `getAll`), or `{ strategy?, preset | fields | parseList, params }`.
- Operation-level `pagination` cleanly shadows resource-level `paginationConfig` (`pagination: false` opts `getAll` out; `pagination: true` reuses resource `paginationConfig` or defaults to `"page"`).
- `slice` uses strict `Array.prototype.slice` semantics on client-side lists and throws `ConfigError` if combined with `pagination`.
- New `"offset"` strategy, `pageBase`, `defaultPageSize`, `maxPageSize`, `buildRequest` and `parseList` with `{ status, headers, request }`.
- Result types: `PageResult` is the page contract (the old union is `PaginatedResult`); results gained optional metadata, so exact-type assertions need updating. Custom page/offset mappings no longer need a `total` unless they declare it. `laravel-paginator` cursor results include `previousCursor`.
- Paginated operations ignore a configured `response.unwrap` and reject non-JSON `responseType`.

## 8. Built-in `getMany`, `count`, retry/timeout, and per-call option boundaries (ADR-007)

- **`getMany(ids, options?)`:**
  - `getMany([])` short-circuits immediately with zero network or mock requests, returning `[]` (or `{ data: [], skipped: true, reason: "empty-ids", status: null, headers: null }` when `{ full: true }`).
  - Live responses enforce strict ID membership against the resource's `idKey` (default `"id"`): unexpected `extraIds`, `duplicateIds`, or items missing a string/number `[idKey]` throw `ResponseShapeError` (and non-paginated `getMany` also rejects `missingIds`, while paginated `getMany` allows page subsets of the requested IDs). Returned records are reordered to match input `ids` (or local `options.sortBy`).
  - Optional `options.sortBy` (`field` or `{ field, order?: "asc" | "desc", type?: "string" | "number" }`) sorts the returned batch locally in both live and mock execution without sending a query param.
- **`count(options?)`:** Normalizes non-negative safe integers, digit strings (`"42"`), and `{ count }`, `{ total }`, `{ data }`, `{ records }`, `{ quantity }`, `{ numberOfUsers }`, or `{ statistics: { count } }` envelopes (after `response.unwrap`), rejecting floats, `NaN`, negatives, or malformed objects with `ResponseShapeError`.
- **Retries and timeouts:**
  - Default retryable HTTP methods are `["GET", "HEAD", "OPTIONS", "PUT", "DELETE"]` (`POST` and `PATCH` remain opt-in when `methods` is configured).
  - `retry` uses `count`, `delay`, `maxDelay`, `backoff: "exponential" | "linear"`, and `jitter: "full" | "equal" | false` (default `"equal"`; legacy `retries`, `baseDelayMs`, and `maxDelayMs` throw `ConfigError`).
  - `timeout` accepts `number` (total budget) or `{ total?: number, perAttempt?: number }`.
- **Per-call `RequestOptions` cleanup:**
  - `responseType` and `redirectOrigins` are operation-definition (and `ctx.request`) settings only and are rejected on per-call `RequestOptions` with `ConfigError`.
  - Per-call `maxResponseSize` may only tighten (narrow) an operation's configured `maxResponseSize`; attempting to exceed the operation limit throws `ConfigError`.

## 9. Behavior finalized after the release candidates

These changes landed after `3.0.0-rc.1` and are part of `3.0.0`. Check them when upgrading from v2 or from a prerelease:

- **React query keys:** per-call `headers` and `meta` are no longer part of a query key or of dehydrated state. If a response varies by a per-call header (a locale, a feature flag), put that value in `scope` or `keyParts`. Non-plain values such as `Map`, `Set`, `URLSearchParams`, `DataView` or `Headers` in `args`, `query` or `keyParts` now throw instead of silently sharing a cache entry.
- **Infinite queries:** `infinite.query` is accepted only when `RequestOptions` is the operation's first argument (`getAll`, `findFirst`, `count`, custom reads). For `getById`, `getMany` and `getBy`, pass the arguments through `infinite.args`.
- **Multipart `createMany`:** `fileFields` aliases and `multipart.jsonFields` now apply to each item, so an aliased file is sent as `items[0][profile_image]` rather than `items[0][avatar]`. Update backends that matched the old names. Per-field file `min` / `max` rules count each record, and violation paths name the record (`$[1].docs`).
- **Mocked requests:** a mock now rejects any body that the live request would reject (for example `BigInt`, cycles, `NaN`, a `Map`, or raw bytes in a file field) with the same `SerializationError`. A raw body on a builtin mocked write is `MOCK_INVALID_INPUT`. Tests that passed only because the mock accepted such a body now fail.

The [changelog](../../../CHANGELOG.md#300--stable-v3) lists every change in `3.0.0`.
