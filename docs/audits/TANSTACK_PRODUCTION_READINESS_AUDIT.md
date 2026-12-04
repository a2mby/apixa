# Apixa TanStack integration — production readiness audit

Point-in-time review of the React / TanStack Query integration and its contract with Apixa Core. Living behavior stays in [context](../context.md), [architecture](../architecture.md), [public API](../public-api.md), and `packages/react/README.md`. This file does not change those contracts.

## Part A — Executive assessment

|                                       |                                                                                                                                                                                                    |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Audit date                            | 2026-11-18                                                                                                                                                                                         |
| Repository                            | `fbc3214e8524be9f4617def48028cdabf8ad6a06` (`main`)                                                                                                                                                |
| Published package                     | `apixa@3.0.0-rc.1` (not a stable npm release; Core and the facade share this version)                                                                                                              |
| Integration module                    | private workspace `@apixa/react@3.0.0-rc.1`, consumed as `apixa/react` and `apixa/react/advanced`                                                                                                  |
| Installed peers used for verification | `@tanstack/query-core@5.104.4`, `react@19.3.0`. Declared peer range: `@tanstack/react-query@^5.90.1`, `react@^18.0.0 \|\| ^19.0.0`                                                                 |
| Scope                                 | Public surface of `packages/react` (`index` and `advanced`), the shared key/operation helpers it bundles, and the Core request, schema, retry, idempotency, and error contracts those helpers call |
| Overall verdict                       | **NOT READY — CORRECTIONS REQUIRED**                                                                                                                                                               |
| Overall score                         | **76 / 100**                                                                                                                                                                                       |
| Confidence                            | **Medium-high** for the findings below. **Not** a claim that every unexercised edge is clean                                                                                                       |

### Verification methods

- Read the React package sources, the shared key and operation classifiers, Core metadata / `prepareOperationQuery` / retry types, and TanStack Query 5.104.4 (`retryer.ts`, `query.ts`, `utils.ts` `hashKey` / `partialMatchKey`, `hydration.js`, `queryClient.ts` prefetch defaults).
- Read `packages/react/README.md`, `docs/public-api.md`, ADR-001, and the SSR fixture under `tests/fixtures/browser-next`.
- Sampled `tests/react` (39 files). The suite was **not** re-run.
- Ran two throwaway Node scripts against `packages/core/dist` and `packages/react/dist` (not committed). They reproduced TAN-001, TAN-002, TAN-003, TAN-005, TAN-006, and TAN-007. The built output matched the sources that were read.
- Did **not** re-run `pnpm verify`, the packed-consumer matrix, or the Chromium fixture in this audit.

### Findings by severity

| Severity         | Count | IDs                                                  |
| ---------------- | ----: | ---------------------------------------------------- |
| P0               |     0 | —                                                    |
| P1               |     1 | TAN-001                                              |
| P2               |     6 | TAN-002, TAN-003, TAN-004, TAN-005, TAN-007, TAN-008 |
| P3               |     2 | TAN-006, TAN-009                                     |
| Design questions |     4 | AMB-001 … AMB-004 (not counted as defects)           |

### Top production risks

1. **Secrets in query keys.** A per-call `headers` (including `Authorization`) or `meta` object is part of the generated cache key. That key is what DevTools, persistence, and `dehydrate` store. API-level headers are correctly excluded; this hole is the per-call options object.
2. **Two invalidation implementations.** `useResourceMutation` invalidates infinite lists. `syncCacheAfterCreate` / `Update` / `Delete` and the advanced `createOptions` / `updateOptions` / `deleteOptions` do not.
3. **`infinite.query` is only correct when Core's options object is argument 0.** On `getById` it throws `ValidationError: Missing path parameter "id"` and never sends the request. The README says any owned read can use `infinite.query`.
4. **Browser queries retry every failure three times** unless the caller sets `retry`. The test suite and the browser fixture set `retry: false`, so they do not show this. A Core `retry` multiplies that budget. The README's mutation example sets `retry: 1` on `create`.
5. **`keyParts` skips the binary and presigned guards** that exist for generated identity.

### Release recommendation

Do **not** treat the TanStack integration as frozen or as a 99/100 production surface yet.

`3.0.0-rc.1` is usable for the path the README actually centers: `useResource` / `useResourceQuery` / `useResourceMutation`, auth on the API or resource (not inside query `args`), `scope` for tenants, and `staleTime` on the client provider. That path is intentionally designed and, on the code that was read, consistent with Core.

It is not ready to freeze while TAN-001 can put a bearer token into a dehydrated query key, while the advanced mutation helpers leave infinite lists fresh, and while the default browser retry budget is neither stated nor what the tests run.

No production code, tests, or public docs were changed for this audit.

---

## Part B — Architecture understanding

The integration is a TanStack adapter over an already-built Core resource client. It does not reimplement HTTP, validation, or retries. ADR-001 holds: `packages/core` does not import React or TanStack. `packages/react` imports Core, the private `@apixa/internal-shared` (bundled into the React dist), `react`, and `@tanstack/react-query`. It does not import `@apixa/mocking`.

There is one cache: TanStack's `QueryClient`. `ApixaProvider` is a thin `QueryClientProvider`. `QueryClient` in this package subclasses TanStack's and only remaps five query-default shorthands.

```mermaid
flowchart LR
  subgraph app [Application]
    Hook["useResource / useResourceQuery / useResourceMutation"]
    Adv["apixa/react/advanced"]
  end
  subgraph reactpkg [packages/react]
    Options["buildResourceQueryOptions / infinite"]
    Store["ResourceMutationStore"]
    Keys["createResourceKeys"]
  end
  subgraph core [packages/core]
    Op["resource operation"]
    Pipe["request pipeline"]
  end
  subgraph tsq [TanStack Query 5]
    QC["QueryClient cache"]
  end
  Hook --> Options
  Hook --> Store
  Adv --> Options
  Adv --> Store
  Options --> Keys
  Options --> Op
  Store --> Op
  Op --> Pipe
  Options --> QC
  Store --> QC
```

### Public entry split

| Entry                                         | Runtime                                                                                   | Role                                                                            |
| --------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `apixa/react` (`packages/react/src/index.ts`) | `"use client"` on the built `dist/index.js`                                               | Hooks, `ApixaProvider`, `ApixaHydrationBoundary`, `QueryClient` type re-exports |
| `apixa/react/advanced`                        | No React import. Confirmed: `dist/advanced.js` and its shared chunk do not import `react` | `dehydrate`, prefetch, controllers, `QueryClient` for Server Components         |

tsup code-splitting keeps one copy of `QueryClient` and the optimistic registry so the hook entry and the advanced entry share identities. The hook modules are not imported by `advanced.ts`.

### Request execution (reads)

`useResourceQuery` always calls exactly one of `useQuery` or `useInfiniteQuery`. The choice is locked with `useState` on the first render; switching `infinite` later throws. A resource with no `getAll` and no selected operation observes `skipToken` so hook order stays stable.

For a normal read, `buildResourceQueryOptions`:

1. Rejects a write (`describeOperations` uses Core `OPERATION_METADATA`, not the method name).
2. Rejects `full: true` (`assertNoFullResponse`).
3. For static args, runs `prepareOperationQuery` so a `schema.query` parse becomes both the cache identity and the value Core will recognize and not parse twice.
4. Builds a hierarchical key (below).
5. `queryFn` calls the Core operation. For static args whose signature Core owns, it merges TanStack's `context.signal` with a caller `AbortSignal` via `AbortSignal.any` when that exists.

Function operations (`optionsIndex: null`) are not injected into. The README says so. Argument builders must read `context.signal` themselves. TanStack only aborts the HTTP request on unsubscribe when `context.signal` was read (`query.ts` `#abortSignalConsumed`).

### Query-key generation

`packages/internal/shared/src/keys.ts`, re-exported by `createResourceKeys`:

```text
[...scope, ...queryKey]
[...scope, ...queryKey, "list", query?]
[...scope, ...queryKey, "detail", id, ...extraIdentity]
[...scope, ...queryKey, "operation", name, ...identity]
[...scope, ...queryKey, "infinite", operation, ...keyParts]
[...scope, ...queryKey, "mutation", name]
```

Identity for generated reads is the argument tuple after dropping `signal`, `timeout`, `retry`, `idempotencyKey`, `onTransfer`, `transfer`, and `maxResponseSize`, then dropping an empty options object and trailing `undefined`. `getAll` with only `{ query }` keeps the shorter `[..., "list", query]` form. `keyParts`, when passed, **replaces** that identity and skips `normalizeIdentity`.

TanStack's `hashKey` (`utils.ts`) sorts plain-object keys and `JSON.stringify`s the result. `{ a: 1, b: 2 }` and `{ b: 2, a: 1 }` hash equal. `{ a: undefined, b: 1 }` hashes equal to `{ b: 1 }`. `[undefined]` hashes equal to `[null]`. Those are TanStack rules, not a second Apixa hasher. `queryKeyHashFn` is omitted from the public options on purpose so controller helpers and the hook share that hasher.

### Mutations

`useResourceMutation` keeps one `ResourceMutationStore` per hook instance. Each Core write (and each client-only `mutationFn`) gets a `MutationObserver` on first call or first `states[name]` read. `mutate([...args])` passes a fresh tuple; the mutation function spreads it into the Core operation.

On success the store awaits `applyInvalidation`, then the caller's `onSuccess`. Default policy is `"all"` (prefix `keys.all()`). `"lists"` invalidates both `keys.lists()` and `keys.infinites()`. In-flight fetches of inactive matches are restarted so a response that left before the write cannot clear the invalid bit.

If the operation has Core `idempotency`, the store creates one key per variables array and reuses it for TanStack retries (`withIdempotencyKey`). A caller-supplied `idempotencyKey` wins. Function operations cannot opt into Core idempotency; that is a Core rule.

Optimistic updates are layers on the same `QueryClient` (`OptimisticLayers`), not a second cache. `list` targets `keys.lists()` only. Infinite lists are opt-in through `targets`.

The advanced `createOptions` / `updateOptions` / `deleteOptions` path does **not** use `applyInvalidation`. It calls `syncCacheAfter*`, which invalidates `keys.lists()` only (TAN-002).

### Settings, validation, errors

The hook does not merge headers, base URL, middleware, or timeouts itself. It calls the Core operation, so resource and API settings still apply. Per-call `args` are the Core `RequestOptions` the operation already accepts.

Finite reads with `schema.query` are prepared before the key is built. Invalid queries keep the raw key and reject inside `queryFn` with `SchemaValidationError` (no request). Query schemas are synchronous in Core; an async query validator is a `ConfigError`. Response and body schemas stay on the Core promise, including async response validation, so TanStack caches the value the operation resolved, not the raw body.

Hook results type the TanStack error channel as `Error`. Core's `HttpError`, `SchemaValidationError`, `TimeoutError`, and `AbortError` are `Error` subclasses. `instanceof` works. The static type does not mention those classes.

`ApiError.request` and `.response` are non-enumerable so `JSON.stringify` does not copy Authorization headers off the error. `dehydrate` uses TanStack's default, which keeps successful queries only, so failed-query errors are not in the SSR payload unless the caller overrides `shouldDehydrateQuery`.

### SSR

Server code is expected to construct a **request-scoped** `QueryClient` from `apixa/react/advanced`, prefetch, and pass `dehydrate(client)` to `ApixaHydrationBoundary` under a client provider. The package does not create a module-level client. `tests/react/ssr-isolation.test.ts` shows two concurrent prefetches with different API-level `Authorization` headers do not share data, and that one shared client would. The browser fixture sets `staleTime: 60_000` and `retry: false` on the client provider (`tests/fixtures/browser-next/app/providers.tsx`). The README's server snippet constructs `new QueryClient()` with no `staleTime`; the following paragraph says a `staleTime` is what avoids an immediate refetch.

---

## Part C — Public API inventory

Coverage in this audit: **read** means the implementation and its Core/TanStack calls were read. **reproduced** means a Node script against the built package exercised the behavior. Tests were sampled, not executed.

| Export                                                                                                   | Responsibility                                     | Core                                                         | TanStack                                                                  | Types                                                               | Runtime confidence                        | Tests seen                                                            | DX                                                       | Findings                           |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------- |
| `useResourceQuery`                                                                                       | One read observer plus imperative cached reads     | Calls the operation; binds signal when Core owns the slot    | `useQuery` / `useInfiniteQuery`                                           | Strong overloads; error is `Error`                                  | High for `getAll` / `getById` static args | `use-resource-query`, `infinite`, `cancellation`, `schema-query-keys` | Clear                                                    | TAN-001, TAN-003, TAN-004, TAN-005 |
| `useResourceMutation`                                                                                    | Every Core write plus client-only mutations        | Runs the operation; idempotency key reuse                    | `MutationObserver`                                                        | Strong; `mutations` inference is the hard part                      | High for default `"all"` invalidation     | `resource-mutation`, `mutation-dx`, `optimistic`                      | Clear, dense                                             | TAN-004, TAN-008                   |
| `useResource`                                                                                            | Facade over the two hooks                          | Same as both                                                 | Same as both                                                              | Overloads match the two hooks                                       | High; reads win name clashes over writes  | `use-resource`                                                        | Clear if the reserved-name rules are read                | Inherits the hook findings         |
| `ApixaProvider`                                                                                          | Optional `QueryClientProvider`                     | None                                                         | Owns the client                                                           | Straightforward                                                     | High. `config` is read once               | `query-client`                                                        | Clear                                                    | —                                  |
| `QueryClient`                                                                                            | TanStack client plus five query shorthands         | None                                                         | Subclass                                                                  | `defaultOptions.queries` wins over shorthands                       | High                                      | `query-client`                                                        | Clear                                                    | TAN-004 (does not set `retry`)     |
| `ApixaHydrationBoundary`                                                                                 | `HydrationBoundary`                                | None                                                         | Hydrates the surrounding client                                           | Straightforward                                                     | High                                      | SSR fixture, not re-run here                                          | Must sit under a provider                                | —                                  |
| `dehydrate` (`advanced`)                                                                                 | TanStack `dehydrate` minus top-level binary/stream | None                                                         | `defaultShouldDehydrateQuery` is status `success`                         | Re-exports TanStack types                                           | Reproduced                                | `ssr-binary-dehydrate`                                                | Documented for top-level values                          | TAN-007                            |
| `createResourceQueryOptions` / `prefetchResourceQuery`                                                   | Same key and `queryFn` as the hook                 | Same engine                                                  | `queryOptions`, `prefetchQuery` (prefetch forces `retry: false` if unset) | Overloads plus `initialData`                                        | High                                      | `keys`, `schema-query-keys`, `prefetch-cache`                         | The supported escape hatch                               | TAN-001, TAN-005                   |
| `createResourceInfiniteQueryOptions` / `prefetchResourceInfiniteQuery`                                   | Infinite key and page function                     | Page `query` is not pre-parsed; Core parses on the call      | `infiniteQueryOptions`                                                    | `infinite.query` vs `infinite.args`                                 | Reproduced for `getById`                  | `infinite` (cursor and page `getAll` only)                            | Easy to misuse for non-list reads                        | TAN-003                            |
| `createResourceKeys`                                                                                     | Hierarchical arrays                                | None                                                         | Hashed by TanStack                                                        | Generic on the resource                                             | High                                      | `keys`                                                                | Stable                                                   | TAN-006 (prefix use)               |
| `createQueryHelpers`                                                                                     | `prefetch` / `cache` / `cancel` on the hook result | Rebuilds options                                             | `getQueryData` / `setQueryData` / `cancelQueries` / `prefetchQuery`       | Targets are exact except explicit prefixes                          | High from reading                         | `prefetch-cache`                                                      | Good                                                     | —                                  |
| `createResourceQueryController`                                                                          | Hook-free reads and invalidation                   | `buildResourceQueryOptions`                                  | `QueryClient` methods                                                     | `listOptions` follows the controller's `query`, not a hook's `args` | High from reading                         | `controller-cache`                                                    | Two sources of list identity                             | TAN-009                            |
| `createResourceMutationController` / `operationMutationOptions`                                          | Hook-free writes                                   | Core call; named create/update/delete then `syncCacheAfter*` | `mutationOptions`                                                         | Tuples, not positional args                                         | High from reading                         | `controller-cache` (no infinite entry)                                | Diverges from the hook                                   | TAN-002                            |
| `syncCacheAfterCreate` / `Update` / `Delete`                                                             | List invalidation and optional detail seed         | None                                                         | `setQueryData` / `invalidateQueries` / `removeQueries`                    | Explicit                                                            | Reproduced                                | `controller-cache`                                                    | Docs say "invalidate lists" and do not mention infinite  | TAN-002                            |
| `applyInvalidation`                                                                                      | Hook invalidation policy                           | None                                                         | Prefix `invalidateQueries`                                                | Comment on `"lists"` is narrower than the code                      | Reproduced `"lists"`                      | Mutation tests                                                        | Default `"all"` is the safe policy                       | TAN-009                            |
| `OptimisticLayers`                                                                                       | Stacked optimistic patches                         | None                                                         | `setQueryData`, cache subscription                                        | `update(current: never)` is a caller annotation                     | High from reading                         | `optimistic`                                                          | Documented limits                                        | TAN-008                            |
| `ResourceMutationStore`                                                                                  | Observer map used by the hook                      | Idempotency + operation dispatch                             | `MutationObserver`                                                        | Internal but exported                                               | High from reading                         | Indirect via hook tests                                               | Exporting it widens the public surface                   | —                                  |
| `describeOperations` / `OperationInfo`                                                                   | Read/write table                                   | `getOperationMetadata`                                       | None                                                                      | Accurate for `defineApi` clients                                    | High                                      | Indirect                                                              | Plain objects without metadata are a documented fallback | —                                  |
| `createResourceController`                                                                               | Compatibility composition                          | Both controllers                                             | Both                                                                      | `createOptions` only when the write exists                          | High                                      | `types`, `controller-cache`                                           | Legacy next to the hook                                  | TAN-002                            |
| Result types (`ResourceQueryResult`, `ResourceMutationResult`, `UseResource*Options`, inference aliases) | Public types only                                  | Mirror Core tuples                                           | Mirror TanStack results                                                   | See Part G                                                          | n/a                                       | `types`, `resource-mutation-types`                                    | Reserved names are documented                            | TAN-009                            |

`RequireTanStackQuery` / `ApixaMissingPeer_Install_tanstack_react_query` are not re-exported from the package index. They appear on hook returns when `@tanstack/react-query` does not resolve. That behavior is documented and was not re-tested here.

### API coverage matrix

| Area                                                                    | Audit depth                                                                                                                               |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Hook runtime (`useResourceQuery`, `useResourceMutation`, `useResource`) | Fully read                                                                                                                                |
| Key factory and `normalizeIdentity`                                     | Fully read and reproduced                                                                                                                 |
| Infinite queries                                                        | Fully read; `getAll` covered by tests; `getById` reproduced                                                                               |
| Mutations, idempotency, invalidation policies                           | Fully read; `"lists"` reproduced; advanced sync reproduced                                                                                |
| Optimistic layers                                                       | Fully read; mixed list shapes not executed                                                                                                |
| SSR dehydrate / provider split                                          | Read and reproduced for binary gaps; fixture not driven                                                                                   |
| Core pipeline (settings, schema, retry, signal)                         | Read at the integration boundary; Core execution not re-audited end to end                                                                |
| Type tests                                                              | Sampled (`types.test.ts`, `resource-mutation-types.test.ts`, infinite type asserts)                                                       |
| Negative types                                                          | Present for disabled operations, writes-as-queries, `full` is constrained in `OperationParameters`; not executed with `tsc` in this audit |
| Packed consumers, React 18, browser, Edge                               | Not re-run. Docs and `docs/story.md` claim earlier verification                                                                           |
| Every file under `tests/react`                                          | Sampled                                                                                                                                   |

---

## Part D — Detailed findings

### TAN-001 — Per-call headers and meta become the cache key

**Severity:** P1
**Category:** Security / query-key correctness
**Confidence:** Confirmed
**Affected API:** `useResourceQuery`, `createResourceQueryOptions`, `prefetchResourceQuery`, and any helper that builds a key through `normalizeIdentity`
**Location:** `packages/react/src/query-options.ts` `normalizeIdentity` (lines 342–362); `RequestOptions.headers` / `meta` in `packages/core/src/types/transport.ts` (lines 176–210)

**Expected behavior**

Transport credentials must not be stored as cache identity. The README already tells callers to put authorization context in `scope` or `keyParts`, and the SSR test shows API-level `Authorization` does not appear in dehydrated keys (`tests/react/ssr-isolation.test.ts`). A per-call header should follow that rule: it may change the request, and it must not be serialized as the query key.

**Actual behavior**

`normalizeIdentity` strips `signal`, `timeout`, `retry`, `idempotencyKey`, `onTransfer`, `transfer`, and `maxResponseSize`. Everything else on the options object stays. That includes `headers` and `meta`.

Reproduction against `packages/react/dist` and `packages/core/dist`:

```ts
createResourceQueryOptions(api.users, {
  queryKey: ["users"],
  args: [{ headers: { Authorization: "Bearer secret-token" }, query: { active: true } }],
}).queryKey;
// ["users", "list", [{ headers: { Authorization: "Bearer secret-token" }, query: { active: true } }]]
```

TanStack persists `queryKey` on the query. `dehydrate` writes that key into the state handed to `ApixaHydrationBoundary`. React Query DevTools and any `persistQueryClient` storage receive it too.

The same logical list without headers is a different key shape, `["users", "list", { active: true }]`, because `listQueryOf` only collapses an options object whose sole field is `query`. Adding `headers` keeps the whole tuple.

**Reproduction**

1. Define a resource with `getAll`.
2. Observe it with `args: [{ headers: { Authorization: "Bearer …" }, query }]`.
3. Read `query.state.queryKey` or `dehydrate(client)`.

**Production impact**

A bearer token, API key, or cookie-like header passed the way Core already allows on `RequestOptions` is copied into the cache key and, after a successful prefetch, into the SSR payload. That is a credential leak, not only a cache split. `meta` has the same path for any secret the caller puts there. Core's own comment says `meta` is not an authorization source; the key still stores it.

API-level and resource-level headers are not part of the key. The leak is specifically the per-call options object.

**Root cause**

Identity is "args minus a denylist." The denylist was written for refetch noise (`signal`, `timeout`, callbacks), not for credentials. `headers` and `meta` were never added.

**Recommended correction**

Strip `headers` and `meta` in `normalizeIdentity`, next to the other transport controls. Keep `query` and `params`. Document that a response which actually varies by header (locale, tenant) must be represented with a non-secret `scope` or `keyParts`.

Do not try to redact individual header names. Callers can spell `Authorization` in any casing, and `Headers` objects do not survive `JSON.stringify` as a map of names in a way the key can reliably filter.

**Compatibility considerations**

Queries that today differ only by per-call headers will start sharing one entry. That is the safe direction. Callers who intentionally put a locale or feature flag in `headers` must move that flag into `scope` or `keyParts`. Call that out in the changelog. Do not leave the token in the key for compatibility.

**Required regression tests**

- `args: [{ headers: { Authorization: "Bearer a" }, query }]` and the same call with a different token produce the same key as `query` alone, and the key's JSON does not contain `Bearer` or `Authorization`.
- `dehydrate` of that query does not contain the token.
- `meta: { traceId: "secret" }` is not in the key.
- `params` and `query` still change the key.
- `signal` / `timeout` / `retry` still do not.

**Acceptance criteria**

No generated query key contains per-call `headers` or `meta`. API-level headers remain out of the key, as they are today. Two tokens for the same resource and query do not create two entries and do not appear in dehydrated state.

---

### TAN-002 — Advanced create, update, and delete do not invalidate infinite lists

**Severity:** P2
**Category:** Cache invalidation
**Confidence:** Confirmed
**Affected API:** `syncCacheAfterCreate`, `syncCacheAfterUpdate`, `syncCacheAfterDelete`, and `createResourceMutationController`'s `createOptions` / `updateOptions` / `deleteOptions`
**Location:** `packages/react/src/cache.ts` lines 10–48; `packages/react/src/mutation-controller.ts` lines 132–147

**Expected behavior**

`useResourceMutation` treats infinite lists as lists. `applyInvalidation("lists")` invalidates `keys.lists()` and `keys.infinites()`. The README says `invalidateLists()` and mutation `invalidate: "lists"` include infinite lists. The advanced helpers are documented as invalidating lists after a write. A mounted infinite query with `staleTime` above zero should refetch after those writes.

**Actual behavior**

`syncCacheAfterCreate` invalidates only `keys.lists()` (`[..., "list"]`). Infinite keys are `[..., "infinite", ...]`. Prefix match does not cross those segments.

Reproduction:

```text
set list     ["users", "list"]
set infinite ["users", "infinite", "getAll"]
await syncCacheAfterCreate(...)
list invalidated:     true
infinite invalidated: false
```

`createOptions` sets `invalidate: false` on `operationMutationOptions` and then calls `syncCacheAfterCreate` with no entity mapper. `updateOptions` and `deleteOptions` call the matching helpers. Custom writes that go through `operationMutationOptions` directly invalidate `keys.all()` and do include infinite queries. `useResourceMutation` also includes them. Only this advanced path does not.

`tests/react/controller-cache.test.ts` asserts detail invalidation and mapped `setQueryData`. It never inserts an infinite entry, so the suite stays green.

**Reproduction**

1. `setQueryData(keys.infinite("getAll"), { pages, pageParams })` with `staleTime` so the observer will not refetch on its own.
2. Run `controller.createOptions().mutationFn` through to `onSuccess`, or call `syncCacheAfterCreate`.
3. The infinite query's `isInvalidated` stays false.

**Production impact**

An app that paginates with `useResourceQuery(..., { infinite })` and mutates through `createResourceMutationController` or `useMutation(createOptions())` keeps showing the pre-write pages until `staleTime` expires or the window refocuses a stale query. The README's recommended `staleTime` of 30–60 seconds is long enough to matter. The primary hook does not have this bug. The bug is mixing the supported infinite mode with the supported advanced mutation helpers.

**Root cause**

Infinite keys were added beside list keys, and `applyInvalidation` / `invalidateLists` were updated. `cache.ts` was not.

**Recommended correction**

In each `syncCacheAfter*` function, invalidate `keys.infinites()` alongside `keys.lists()`, the same pair `applyInvalidation("lists")` already uses. Do not switch these helpers to `keys.all()`; that would also refetch details and custom reads and would be a bigger behavior change.

**Compatibility considerations**

Infinite queries that previously stayed fresh after an advanced create/update/delete will refetch. That is the correction. Regular list behavior stays.

**Required regression tests**

- After `syncCacheAfterCreate`, `syncCacheAfterUpdate`, and `syncCacheAfterDelete`, an infinite entry under the same root is invalidated and a list entry still is.
- A detail entry is still removed only by delete, and update still invalidates that detail.
- `createOptions().onSuccess` on a real Core resource invalidates an observed infinite query.
- `useResourceMutation` with `invalidate: "lists"` still invalidates both (already true; keep the test so the two paths cannot drift again).

**Acceptance criteria**

For one resource root, a successful advanced create, update, or delete invalidates every `list` and `infinite` query under that root, and does not by itself invalidate unrelated resources.

---

### TAN-003 — `infinite.query` drops required arguments when options are not the first parameter

**Severity:** P2
**Category:** Infinite queries / Core call contract
**Confidence:** Confirmed
**Affected API:** `useResourceQuery` infinite mode, `createResourceInfiniteQueryOptions`, `prefetchResourceInfiniteQuery`
**Location:** `packages/react/src/query-options.ts` `buildResourceInfiniteQueryOptions` (lines 523–556). Core slot index: `packages/core/src/api/resource-client.ts` `optionsIndexOf` (lines 485–498)

**Expected behavior**

The README says any read works, and `infinite.query(pageParam)` fills Core's `RequestOptions.query` for operations whose signature Core owns. Filling `query` must not drop an `id`, a `getBy` field, or a body that the operation also requires. If `infinite.query` cannot express that call, option-building should throw a message that points at `infinite.args`.

**Actual behavior**

When `infinite.query` is set and `optionsIndex !== null`, the page call is `withOptions([], info, { signal, query })`. That creates an arguments array of length `optionsIndex + 1` and leaves every earlier slot `undefined`.

| Operation                                                | `optionsIndex` | Call `infinite.query` actually makes |
| -------------------------------------------------------- | -------------: | ------------------------------------ |
| `getAll`, `findFirst`, `count`, custom read with no body |              0 | `(options)` — correct                |
| `getById`, `exists`, `getMany`, custom read with a body  |              1 | `(undefined, options)`               |
| `getBy`                                                  |              2 | `(undefined, undefined, options)`    |

Reproduction for `getById`:

```text
queryKey: ["users", "infinite", "getById"]
queryFn throws ValidationError: Missing path parameter "id" for /users/:id
requests sent: 0
```

The failure happens inside `queryFn`, so in the browser TanStack's default retry (TAN-004) runs it again. Each attempt still sends nothing. The observer surfaces a validation error, not a configuration error at setup.

`infinite.args(pageParam, context)` is the correct tool and is documented for signatures Core does not own. It is also the only correct tool for `getById`, and the types still accept `infinite.query` there because `QueryBagOf` only checks whether the first parameter has an optional `query`. `getById`'s first parameter is the id, so the bag collapses to `never` in some positions, but the runtime builder does not refuse the call. The `getAll` tests never pass `operation: "getById"`.

**Reproduction**

```ts
createResourceInfiniteQueryOptions(api.users, {
  queryKey: ["users"],
  operation: "getById",
  infinite: {
    initialPageParam: 0,
    getNextPageParam: () => undefined,
    query: () => ({ include: "posts" }),
  },
});
```

Call `queryFn` with a page param. No HTTP request. `ValidationError` on the missing id.

**Production impact**

A custom paged read shaped `(scopeId, options)` or a builtin `getById` / `getMany` / `getBy` used with `infinite.query` fails closed (no request) but looks like a bad id rather than a misuse of the helper. Callers who follow the "any read" sentence will debug the resource, not the hook.

**Root cause**

The builder assumes the only data argument is the options object at index 0, which is true for `getAll` and false for other owned signatures. The guard at lines 523–527 only rejects `optionsIndex === null` (except `getAll`).

**Recommended correction**

If `infinite.query` is set and `info.optionsIndex !== 0`, throw: `` `infinite.query` only applies when RequestOptions is the first argument of ${operation}; use infinite.args. ``. Keep the `getAll` / `findFirst` / `count` path. Do not invent ids or bodies.

**Compatibility considerations**

Any caller who already passed `infinite.query` for `getById` or a body-taking read was already failing inside `queryFn`. They will fail earlier, with a clearer error. `getAll` cursor and page flows in `tests/react/infinite.test.tsx` stay valid.

**Required regression tests**

- `getAll` + `infinite.query` still requests `/resources` with the page query and the TanStack signal (existing test).
- `getById`, `getMany`, and `getBy` with `infinite.query` throw the configuration error and register no transport call.
- The same reads with `infinite.args` still call Core with the tuple the builder returns, including `context.signal` when the test forwards it.

**Acceptance criteria**

`infinite.query` is accepted only for operations whose Core options slot is index 0. Every other read requires `infinite.args` and says so before a request is attempted.

---

### TAN-004 — Browser queries retry every error three times, and the docs demonstrate a retried create

**Severity:** P2
**Category:** Retry ownership
**Confidence:** Confirmed for the defaults (TanStack source + Apixa `QueryClient`). The README example is confirmed by inspection. The combined Core × TanStack count was not executed as a live HTTP trace in this audit.
**Affected API:** `QueryClient`, `useResourceQuery`, `useInfiniteQuery` path, `useResourceMutation` when `retry` is set. Not `prefetchResourceQuery` (TanStack forces `retry: false` on `prefetchQuery` / `fetchQuery` when unset).
**Location:** Apixa `packages/react/src/query-client.ts` lines 35–52 (no `retry` default). TanStack `node_modules/@tanstack/query-core/src/retryer.ts` line 251: `config.retry ?? (isServerEnvironment() ? 0 : 3)`. README `packages/react/README.md` lines 367–377 and 415–418.

**Expected behavior**

A reader of the integration can answer, without opening TanStack, how many times a failed read runs, whether a 4xx or a `SchemaValidationError` is included, how that number combines with Core `retry.count`, and why the server prefetch and the mounted hook differ. Examples do not retry a non-idempotent create.

**Actual behavior**

Core's `retry` defaults to off (`docs` and `RetryConfig`: omitted or `false` means no extra transport attempt). POST and PATCH are outside Core's default method list even when retry is enabled.

TanStack's retryer, for an observer that does not set `retry`:

- server (`window` missing, or Deno): `0`
- browser: `3` (three retries after the first failure, so four `queryFn` calls)

The predicate does not look at status or error class. A 404, a 400, and a response `SchemaValidationError` are retried. Delay is TanStack's default: 1s, 2s, 4s, capped at 30s, before Apixa's caller overrides `retryDelay`.

Apixa's `QueryClient` does not set `retry`. The shorthand exists and the README shows `retry: 1` and `retry: false` as examples, but the default constructor leaves TanStack's default in place.

`prefetchQuery` in this TanStack version sets `retry: false` when the option is `undefined` (`queryClient.ts` around the prefetch implementation). A failed server prefetch does not retry. The same query, mounted in the browser after hydration misses, retries three times. The browser fixture hides this with `retry: false` on the provider. Almost every `tests/react` client is constructed with `retry: false`.

If the caller also sets Core `retry: { count: N }`, each TanStack attempt is one Core call, and each Core call may perform `1 + N` transport attempts for methods Core is willing to retry. A browser read with TanStack's default 3 and Core `count: 2` is up to 4 × 3 = 12 HTTP attempts. Writes stay at one HTTP attempt per TanStack try unless the caller adds POST/PATCH to Core's method list.

The mutation section's first example is:

```tsx
create: { onSuccess: (user) => toast(user.name), retry: 1 },
```

Mutation default retry is `0` (`mutation.ts`: `this.options.retry ?? 0`). The example opts into one retry. Idempotency is mentioned later, not on this example. Without Core `idempotency`, that retry is a second POST.

**Reproduction**

- Defaults: read `retryer.ts` line 251 and construct `new QueryClient()` with no `retry`. Mount `useResourceQuery` against a transport that always returns 404. Count requests in a browser (not on the server). Expect 4.
- Docs: `packages/react/README.md` line 375.

This audit did not mount a component. The retryer source and the untouched `QueryClient` constructor are sufficient for the default. A component test is the regression the package does not have.

**Production impact**

A bad deploy or a stable 404 becomes four reads per observer, with multi-second backoff, times the number of mounted queries. Schema failures that only fail after the response is downloaded repeat that download. Combined with a Core retry policy copied from a GET-heavy example, incident traffic multiplies. The create example, copied as written, duplicates a write.

**Root cause**

Retry ownership is split, which is a reasonable design, but Apixa neither documents the numbers nor sets a query default. The test harness disables the behavior it would need to lock. The README shows a mutation retry beside `onSuccess` before it explains idempotency.

**Recommended correction**

Document the contract in the README retry section, in this shape:

- Mounted browser queries: TanStack default 3 retries on every error, including 4xx and schema errors.
- Server `prefetchResourceQuery` / `fetchQuery`: no TanStack retry unless `retry` is passed.
- Core `retry` is extra transport attempts inside one `queryFn` call, and it is off by default. POST/PATCH are not included unless listed.
- State the product: `1 + tanstackRetries` Core calls, each up to `1 + core.count` HTTP attempts.

Do not silently change the default in a patch. If the product decision is "Apixa queries should not retry deterministic failures," add an explicit `QueryClient` default such as `retry: (failureCount, error) => failureCount < 3 && isTransient(error)` in a versioned change, and cover 404, `SchemaValidationError`, and network errors.

Remove `retry: 1` from the create example, or attach it only to an operation that has `idempotency: true`.

**Compatibility considerations**

Documentation-only: none. Changing the default from 3 to 0, or skipping 4xx, changes production traffic and latency. Ship it as an intentional default change, not as a silent bugfix.

**Required regression tests**

- A `QueryClient` with no `retry`, in a browser-like environment (`environmentManager` reporting client), performs 4 `queryFn` calls for an `HttpError` 404 and for a `SchemaValidationError`, and 1 call when `retry: false`.
- The same observer on the server path performs 1 call.
- Core `retry: { count: 1 }` plus TanStack `retry: 1` on a GET performs 4 transport attempts (2 Core calls × 2 attempts) when every attempt fails.
- A mutation example test, or a type/doc fixture, does not set `retry` on `create` unless the resource enables `idempotency`.

**Acceptance criteria**

The retry section states the two budgets and the server/browser split. The create example does not retry a non-idempotent write. A regression test fails if the browser default changes without the doc changing with it.

---

### TAN-005 — `keyParts` skips the binary and presigned guards

**Severity:** P2
**Category:** Query-key correctness
**Confidence:** Confirmed
**Affected API:** `useResourceQuery`, `createResourceQueryOptions`, infinite `keyParts`
**Location:** `packages/react/src/query-options.ts` lines 181 and 346–347. `assertNoBinaryIdentity` runs only from `normalizeIdentity`. The presigned throw is in that same function. `identity = keyParts ?? normalizeIdentity(...)`.

**Expected behavior**

A `Blob`, `File`, `ArrayBuffer`, `FormData`, or `ReadableStream` must not be hashed as `{}`. The package already throws for those values inside generated args. A presigned URL must not become a cache key or an SSR prop. The error text says key parts must be "without signed URLs."

**Actual behavior**

Passing `keyParts` skips `normalizeIdentity` entirely.

Reproduction:

```text
keyParts: [new Blob(["a"])], args: ["1"]  → no throw
keyParts: ["https://signed.example/secret?X-Amz-Signature=abc"]
  with args presigned                     → key ["users", "detail", "https://signed.example/secret?X-Amz-Signature=abc"]
args presigned and no keyParts            → throws, as intended
```

Two different blobs used as `keyParts` share one TanStack hash. Infinite `keyParts` never goes through `assertNoBinaryIdentity` either.

**Reproduction**

Call `createResourceQueryOptions` twice with `operation: "getById"`, the same `args`, and `keyParts: [blobA]` versus `keyParts: [blobB]`. Both succeed. `hashKey` of both keys is equal because `JSON.stringify` turns a `Blob` into `{}`.

**Production impact**

The escape hatch that was added to avoid silent collisions reintroduces them when the caller puts the file in `keyParts` instead of a hash. A caller who satisfies the presigned error by moving the URL into `keyParts` publishes the signed URL into the query key and any dehydrated state. Signed URLs are credentials.

**Root cause**

The guards sit on the generated-identity path only. `keyParts` is treated as an opaque, already-safe value.

**Recommended correction**

Run `assertNoBinaryIdentity` on `keyParts` always. For presigned calls, reject `keyParts` that contain the signed URL string (compare against `options.presigned` fields the operation already has) or, simpler and stricter, scan `keyParts` strings for the URL that was passed on `presigned` and throw the existing error. Do not attempt to detect every possible URL shape in arbitrary key parts; do refuse the URL the caller just passed as `presigned`.

**Compatibility considerations**

Callers who deliberately used a `Blob` as `keyParts` will start throwing. That usage was already unsafe. Callers who used the signed URL as `keyParts` will throw and must pass a content id or hash instead.

**Required regression tests**

- `keyParts` containing a `Blob`, `File`, `ArrayBuffer`, `FormData`, or `ReadableStream` throws the same error as generated identity, for both normal and infinite options.
- `args` with `presigned` and `keyParts` equal to that URL throws.
- `keyParts: [fileId]` with a presigned arg still succeeds and the key equals `["users", "detail", fileId]` (or the infinite equivalent).

**Acceptance criteria**

No generated or `keyParts` identity can contain a binary value or the presigned URL supplied on that call. Distinct files cannot share a key.

---

### TAN-006 — Resource query keys that are prefixes of each other invalidate each other

**Severity:** P3
**Category:** Cache isolation
**Confidence:** Confirmed
**Affected API:** `invalidate`, `invalidateLists`, mutation `invalidate: "all"`, `cache.remove({ all: true })`
**Location:** `packages/internal/shared/src/keys.ts` lines 27–38; TanStack `partialMatchKey` in `query-core/src/utils.ts` (a filter matches when it is a prefix of the stored key)

**Expected behavior**

Either the README states that one resource's `queryKey` must not be a prefix of another's, or invalidation is exact at the resource boundary.

**Actual behavior**

`invalidate()` uses `keys.all()`, which is `[...scope, ...queryKey]`, as a prefix filter. Reproduction:

```text
["api"]                              invalidated by filter ["api"]
["api", "users", "list"]             invalidated
["api", "users", "posts", "list"]    invalidated
```

So `queryKey: ["api"]` and `queryKey: ["api", "users"]` are not isolated. The same applies to `scope: ["tenant"]` versus `scope: ["tenant", "acme"]`. This is TanStack prefix matching, used on purpose so `invalidateLists` can cover list variants. The README says to use distinct scopes and keys. It does not say distinctness is not enough when one array starts with the other.

**Reproduction**

Create two resources, prefetch both, call `invalidate()` on the shorter key. Both queries report `isInvalidated`.

**Production impact**

Extra refetches, not cross-resource data replacement, as long as the full keys differ. Under a shared `QueryClient` this shows up as a write on a parent key refetching every child resource. It becomes wrong data only when two resources are given the same full key, which the docs already forbid.

**Root cause**

Hierarchical keys plus prefix invalidation. No sentinel separates the caller's `queryKey` from the next segment in a way that stops a shorter key matching a longer one. A sentinel would be a behavior change for every existing key.

**Recommended correction**

Document the constraint next to the key diagram: `queryKey` and `scope` arrays must not be prefixes of another resource's `scope + queryKey`. Prefer a single-segment resource id (`["users"]`) plus `scope: [tenantId]`. Do not change matching in a patch; `invalidateLists` depends on it.

**Compatibility considerations**

Documentation only, if the recommendation above is followed.

**Required regression tests**

A test that documents the current prefix behavior (shorter key invalidates longer key) so a future sentinel cannot land silently. Optional follow-up if a sentinel is ever chosen.

**Acceptance criteria**

The key section states the prefix rule with the `["api"]` / `["api", "users"]` example. No code change is required to close this finding.

---

### TAN-007 — `dehydrate` keeps typed arrays and nested binary values

**Severity:** P2
**Category:** SSR / hydration
**Confidence:** Confirmed
**Affected API:** `dehydrate`
**Location:** `packages/react/src/hydration.ts` `isBinary` lines 17–36

**Expected behavior**

The comment in `hydration.ts` says binary and stream values must not cross the server-to-client boundary. Top-level `Blob`, `File` (a `Blob`), `ArrayBuffer`, and `ReadableStream` are excluded. `tests/react/ssr-binary-dehydrate.test.ts` locks that list in. A typed array or a binary value nested in a plain object should get the same treatment, or the contract should say the check is top-level only and nested values are the caller's problem.

**Actual behavior**

`isBinary` does not walk the value, and it does not treat `Uint8Array`, `DataView`, or Node `Buffer` (a `Uint8Array`) as binary. `ArrayBuffer` is excluded. Core's `responseType: "arrayBuffer"` returns an `ArrayBuffer` (`packages/core/src/transport/read-body.ts`), so the builtin path is covered.

Reproduction with `setQueryData` then `dehydrate`:

```text
["bytes"]  Uint8Array([1, 2, 3])  kept
["nested"] { file: Blob }         kept
["plain"]  { ok: true }           kept
```

`JSON.stringify` of a `Blob` is `{}`. A nested blob that is dehydrated becomes an empty object on a JSON boundary, and a client with `staleTime` above zero will treat that as the fetched data.

**Reproduction**

Prefetch or `setQueryData` a custom read that returns `new Uint8Array(...)` or `{ file: blob }`. `dehydrate(client).queries` includes those keys.

**Production impact**

Builtin blob, buffer, and stream operations are safe and tested. A custom read that returns a view, a Node buffer, or a JSON object with a `Blob` field is sent across the boundary. Typed arrays can bloat or fail serialization depending on the Next.js version. Nested blobs hydrate as `{}` and suppress the refetch the top-level path was designed to force.

**Root cause**

The predicate is a top-level `instanceof` list written for the builtin response types.

**Recommended correction**

Extend `isBinary` to:

- `ArrayBuffer.isView` (covers `Uint8Array`, `Buffer`, `DataView`)
- a bounded walk of plain objects and arrays that returns true when any nested value is binary or a stream

Keep the walk cycle-safe and depth-capped, as `assertNoBinaryIdentity` already does. Do not dehydrate the query if any nested value matches.

**Compatibility considerations**

Queries that accidentally dehydrated a typed array will start refetching on the client instead. That matches the stated goal. Callers depending on a nested `Blob` surviving SSR were already receiving a useless serialization.

**Required regression tests**

- Top-level `Uint8Array` and `Buffer` are omitted.
- `{ attachment: new Blob(["x"]) }` is omitted.
- A plain JSON object and a top-level `ArrayBuffer` keep today's behavior (object included, `ArrayBuffer` omitted).
- A cycle in the data does not throw.

**Acceptance criteria**

`dehydrate` omits a query when its data is, or contains, a blob, a binary view, an `ArrayBuffer`, or a stream. Serializable JSON is unchanged.

---

### TAN-008 — `optimistic.list` applies one updater to every list shape

**Severity:** P2
**Category:** Optimistic updates
**Confidence:** Confirmed (implementation). Not executed against two live list shapes in this audit.
**Affected API:** `useResourceMutation` `mutations[name].optimistic.list`
**Location:** `packages/react/src/mutation-store.ts` `optimisticTargets` lines 303–320; `packages/react/src/optimistic.ts` `begin` lines 99–128

**Expected behavior**

`optimistic.list` updates cached `getAll` entries. If a cached entry is not the shape the updater accepts, that entry is left alone or the configuration is rejected up front. One incompatible entry does not fail the write.

**Actual behavior**

The target is `keys.lists()` with prefix match. Every cached list query, including filtered and paginated variants, receives the same `update`. `begin` has no try/catch around `update`. A throw rejects `onMutate`, which rejects the mutation before the Core call.

Paginated `getAll` returns a page object. An unpaginated cache entry for the same resource, or a second list whose `select` is not applied (updaters see raw cache data), is still a list key. An updater written as `(users) => users.filter(...)` throws when `users` is `{ data, page }` or `undefined` is already skipped, but a page object is not.

The README says the updater covers every regular list and shows an array updater. It does not say a single non-array list entry aborts the mutation.

**Reproduction**

1. Cache `keys.list()` as `User[]` and `keys.list({ page: 1 })` as a page object.
2. Configure `optimistic.list` with an array filter.
3. Call the mutation. `begin` throws when it reaches the page entry. The request is not sent. The array entry may already have been patched, then left in place because the throw happens mid-loop (layers already pushed for earlier matches are not rolled back by the throw).

The partial-apply-then-throw path is visible in `begin`: each match is written before the next match is processed, and there is no rollback if a later `update` throws.

**Production impact**

A create or delete with the documented array updater fails, or leaves a subset of list variants optimistically edited, when the cache holds more than one list shape. The server is unchanged if the throw happens in `onMutate`. The cache may not be.

**Root cause**

"Every list" is implemented as one function over a prefix, with no shape guard and no all-or-nothing apply.

**Recommended correction**

Apply updates on a copy of the match list first. If any updater throws, write nothing and reject. Document that `optimistic.list` is for one raw `getAll` shape, and that a page object needs its own `targets` entry. Optionally skip entries whose data is not an array when the updater is the documented list helper — only if the product wants that. The smaller fix is all-or-nothing plus a sentence in the optimistic section.

**Compatibility considerations**

Mutations that currently throw still throw. Mutations that currently patch the first lists and throw on a later one will leave the cache unchanged instead. That is the desired direction.

**Required regression tests**

- Two list entries, second updater throws: neither entry changes, and the Core operation is not called.
- Two array entries: both update, and a failure of the request rolls both back.
- A page-shaped entry is documented or skipped without aborting an array entry, whichever contract is chosen. The test must match the chosen contract.

**Acceptance criteria**

A throwing list updater does not leave a partially applied optimistic layer, and does not send the write.

---

### TAN-009 — Public comments disagree with the implementation on identity and on `"lists"`

**Severity:** P3
**Category:** Documentation / types
**Confidence:** Confirmed
**Affected API:** README key section; `MutationInvalidation`; hook `controller.listOptions`
**Location:** `packages/react/README.md` lines 206–218; `packages/react/src/mutation-types.ts` lines 21–28; `packages/react/src/query-controller.ts` lines 105–111; `packages/react/src/use-resource-query.ts` lines 238–247

**Expected behavior**

The README, the type comment, and the code describe the same identity denylist and the same `"lists"` scope.

**Actual behavior**

Three drifts:

1. The README says identity is the argument tuple minus the signal, and that `args` include every value except top-level `AbortSignal`s. The code also drops `timeout`, `retry`, `idempotencyKey`, `onTransfer`, `transfer`, and `maxResponseSize`. The file-transfer section says `onTransfer` is excluded, so that one is documented elsewhere. `headers` are not excluded (TAN-001) even though the next paragraph reads as if headers are only included when the caller puts them in `scope`.
2. `MutationInvalidation`'s `"lists"` comment says only `[..., "list", …]` queries. `applyInvalidation("lists")` also invalidates infinite queries. The README is right. The type comment is stale.
3. The hook memoizes its `controller` on `scope`, `queryKey`, and the `query` shorthand only (`identityHash`). `listOptions()` rebuilds `getAll` from that shorthand. A hook call that uses `operation` and `args` does not change `controller.listOptions()`. Callers who treat `result.controller` as "the query on screen" get the unfiltered list. `result.prefetch()` and `result.cache.get()` use the observed options and are correct.

**Reproduction**

- Compare README line 206 with `normalizeIdentity`.
- Compare the `"lists"` comment with `applyInvalidation` (reproduced: both a list key and an infinite key become invalidated).
- Render `useResourceQuery(api.users, { queryKey, operation: "getById", args: ["1"] })` and call `result.controller.listOptions()`. The key is the list key, not the detail key.

**Production impact**

Mis-documented identity makes TAN-001 easier to ship by accident and makes timeout/retry look like they split the cache. The `"lists"` comment understates invalidation. The controller footgun causes an extra unfiltered fetch when someone prefetches through `controller.listOptions()` expecting the observed arguments.

**Root cause**

Comments were not updated when the denylist, infinite keys, and the controller's inputs diverged.

**Recommended correction**

- Replace the identity sentence with the actual denylist, and point credential headers at TAN-001's rule (`scope`, not `headers`).
- Change the `"lists"` comment to "list queries and infinite queries."
- On the hook result, either pass the observed `operation` / `args` into the controller or document that `controller.listOptions()` is the `query` shorthand only and that `cache` / `prefetch` are the observed entry. Documentation is enough if the controller is kept as an advanced handle.

**Compatibility considerations**

Comment and doc changes only, unless the controller is later wired to `args`. Wiring it would change `listOptions()` for hooks that pass `args`.

**Required regression tests**

- Identity: `getById(id, { timeout, retry, signal })` shares a key with `getById(id)`; `headers` follows TAN-001.
- `"lists"` invalidates an infinite key (can live with TAN-002's test).
- A hook observed with `getById` args: `cache.get()` reads the detail entry; `controller.listOptions().queryKey` is asserted to be whichever contract is chosen.

**Acceptance criteria**

A reader of the type and the README can list the fields that are not part of a key, and can predict whether `controller.listOptions()` matches the hook.

---

## Part E — Ambiguity register

| ID      | Current behavior                                                                                                                                                | Competing interpretations                                                                                                                     | Why it matters                                                                                                       | Recommended contract                                                                                           | ADR        | Docs enough                 | Priority |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------- | --------------------------- | -------- |
| AMB-001 | Infinite filters inside `infinite.query` are not in the key. The page param is excluded on purpose. The README says to put filters in `queryKey` or `keyParts`. | (a) Caller discipline, as documented. (b) Hash the non-cursor part of the first page query into the key.                                      | Changing a closed-over `status` filter without `keyParts` keeps old pages and appends new pages from the new filter. | Keep (a). Add a short wrong/right example next to the infinite sample. Do not guess which field is the cursor. | No         | Yes                         | High     |
| AMB-002 | Browser observers retry 3 times; prefetch retries 0; Core retry is off and multiplies when set.                                                                 | (a) Leave TanStack's default and document it (TAN-004). (b) Ship an Apixa default that skips 4xx and schema errors.                           | Incident traffic and duplicate work.                                                                                 | Decide explicitly. Until then, (a) is the honest contract. (b) needs a changelog entry, not a silent change.   | Yes if (b) | Yes for (a)                 | High     |
| AMB-003 | Auth on the API client is not part of the key. A shared `QueryClient` returns the first user's data for the same key (`ssr-isolation` test).                    | (a) Application must use `scope` or a new client on login/logout, as documented. (b) Apixa hashes a caller-supplied auth stamp automatically. | Cross-user cache reads if the app forgets.                                                                           | Keep (a). Do not invent an auth hash. The SSR test is the contract.                                            | No         | Yes, already mostly written | Medium   |
| AMB-004 | `optimistic.list` means every list key, one updater, raw data.                                                                                                  | (a) One shape, caller uses `targets` for pages. (b) Apixa detects page objects.                                                               | TAN-008.                                                                                                             | (a) plus all-or-nothing apply.                                                                                 | No         | Yes, after the apply fix    | Medium   |

These are not extra defects. AMB-002 and AMB-004 overlap TAN-004 and TAN-008; the open part is the product choice, not the current code path.

---

## Part F — Cross-package consistency matrix

Intentional TanStack behavior (caching, dedupe, `staleTime`, observer retries, prefix filters) is not marked inconsistent.

| Area                      | Apixa Core contract                                                   | TanStack integration                                                    | Consistent?                                        | Risk                                                                                          | Evidence                                            |
| ------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Request inputs            | Operation tuple, `RequestOptions` last when Core owns it              | Static reads pass that tuple, plus a merged `signal`                    | Yes for owned static reads                         | Function ops and `infinite.args` must forward `signal` themselves. Documented                 | `bindSignal`, `optionsIndex: null` for function ops |
| `infinite.query`          | Same tuples                                                           | Builds `(undefined…, options)` when the slot is not 0                   | **No**                                             | TAN-003                                                                                       | Reproduction, `optionsIndexOf`                      |
| Response typing           | `Promise` of the unwrapped payload                                    | Same value cached; `select` is typed and not cached                     | Yes                                                | `full: true` is rejected so the cache cannot hold `ApiResponse`                               | `assertNoFullResponse`                              |
| Error type                | `HttpError`, `SchemaValidationError`, `TimeoutError`, `AbortError`, … | Thrown through `queryFn` / `mutationFn`; static channel is `Error`      | Runtime yes, static widened                        | `instanceof` works; autocomplete does not                                                     | Hook result types                                   |
| Error secrets             | `request` / `response` non-enumerable                                 | Not dehydrated by default                                               | Yes                                                | DevTools can still show the live error object                                                 | `api-error.ts`, `defaultShouldDehydrateQuery`       |
| Validation                | Sync query schema, async body/response                                | Finite keys use `prepareOperationQuery`. The operation still validates  | Yes for finite reads                               | Invalid query does not hit the network                                                        | `schema-query-keys.test.ts`                         |
| Infinite + `schema.query` | Core parses on the call                                               | Page query is not pre-parsed; Core still parses                         | Yes for the request. The page query is not the key | None beyond AMB-001                                                                           | `buildResourceInfiniteQueryOptions`                 |
| Settings inheritance      | API → resource → operation → call                                     | The hook calls the operation. It does not rebuild headers               | Yes                                                | Per-call headers then leak into the key                                                       | TAN-001                                             |
| Cancellation              | `signal` aborts the transport and the timeout budget                  | Read when Core owns the slot; TanStack aborts only if `signal` was read | Yes for that path                                  | Unread signal: TanStack keeps the result and only stops retries (`query.ts` `removeObserver`) | `cancellation.test.tsx`                             |
| Mutations cancel          | No automatic abort                                                    | TanStack mutations do not abort on unmount                              | Yes                                                | Uploads continue unless the caller passes `signal`                                            | Mutation `mutationFn`                               |
| Retries                   | Off by default; POST/PATCH excluded unless listed                     | Observer default 3 in the browser, 0 on the server; prefetch 0          | **Split, under-documented**                        | TAN-004                                                                                       | `retryer.ts:251`, `query-client.ts`                 |
| Idempotency               | One key per Core call, reused by Core retries                         | One key per mutation variables, reused by TanStack retries              | Yes                                                | Function ops cannot use the Core option                                                       | `withIdempotencyKey`, `mutation-dx`                 |
| Custom reads              | `kind: "read"`                                                        | Queryable. Function reads do not get an injected signal                 | Yes, documented                                    | Easy to miss                                                                                  | README lines 194–198                                |
| Custom writes             | `kind: "write"`                                                       | Mutations. `operationMutationOptions` refuses reads                     | Yes                                                | Advanced named helpers only cover create/update/delete                                        | `mutation-controller.ts`                            |
| Transfers                 | `onTransfer`, `transfer` on the call                                  | Passed through; stripped from the key                                   | Yes                                                | Retrying a mutation can restart an upload session; README says not to                         | README files section                                |
| `presigned`               | Operation-level capability                                            | Throws unless `keyParts` is set; does not check the parts               | **Partial**                                        | TAN-005                                                                                       | Reproduction                                        |
| SSR                       | Core is runtime-agnostic                                              | Advanced entry has no React import. Client boundary is the hook entry   | Yes                                                | Shared server client leaks users; tested and documented                                       | `ssr-isolation.test.ts`, ADR-001                    |
| Dehydrate                 | n/a                                                                   | Drops top-level blob/buffer/stream                                      | Partial                                            | TAN-007                                                                                       | `hydration.ts`                                      |
| Entity cache writes       | Core does not cache                                                   | Advanced sync seeds a detail only through an explicit mapper            | Yes                                                | Infinite lists omitted                                                                        | TAN-002                                             |

---

## Part G — TypeScript audit matrix

| Topic                                 | What the types do                                                                                                                                                                | Gap                                                                                                                                                           |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resource and builtin operations       | Overloads on `useResourceQuery` / `useResource` / `useResourceMutation` follow Core tuples. Disabled operations are absent (`operations: { delete: false }` is a negative test). | Not recompiled in this audit. The tests exist.                                                                                                                |
| Custom operations                     | `kind` drives read vs write. A custom read is not configurable under `mutations` (`@ts-expect-error`).                                                                           | A generic function operation loses the input/output link. Documented limit.                                                                                   |
| `full: true`                          | `OperationParameters` forces `full?: false` when the options object has both `signal` and `full`.                                                                                | Runtime also throws. Good.                                                                                                                                    |
| `schema.query`                        | Parsed output is a Core concern. The hook accepts the input type. Tests cast invalid queries with `as never`.                                                                    | Invalid queries are a runtime `SchemaValidationError`, not a type error, when the caller bypasses the schema input type.                                      |
| Query result                          | `UseQueryResult<Selected, Error>` plus lazy native fields. `initialData` flips the defined-data overload.                                                                        | `TError` is not generic. Callers narrow with `instanceof`.                                                                                                    |
| `select`                              | `TSelected` defaults to the operation return and can be overridden. Cache helpers are typed on the raw value.                                                                    | A `select` that lies is a TanStack feature. No extra hole found.                                                                                              |
| Infinite                              | `InfiniteData<Page, TPageParam>`. A test rejects reading `cursor` on the page type.                                                                                              | `infinite.query` is not rejected for `getById` at compile time (TAN-003).                                                                                     |
| Mutations                             | Positional Core args, not tuples, on the hook. Advanced `mutationFn` variables are tuples. Client-only operations infer from `mutationFn`.                                       | The README documents the `onMutate` contextual-typing limit (`{}` context). Real TypeScript limit, not a wrapper bug.                                         |
| `"lists"`                             | Runtime includes infinite queries.                                                                                                                                               | Comment says lists only (TAN-009).                                                                                                                            |
| `UpdateVariables` / `InferUpdateBody` | Exported inference aliases. `InferUpdateBody` unwraps `A[1]` when it extends `{ body: … }`.                                                                                      | A body type that itself has a `body` field would unwrap. The hook path uses `OperationParameters`, not this alias. Low impact. Left as a note, not a finding. |
| Missing TanStack peer                 | `RequireTanStackQuery` becomes a named error interface instead of `any`.                                                                                                         | Documented. Not re-tested.                                                                                                                                    |
| Negative tests present                | Disabled ops, writes as queries, unknown mutation names, `mutationFn` on an inherited name, bad invalidation policy, reserved `refetch`.                                         | No negative test that `headers` are absent from keys, that `keyParts` rejects blobs, or that `infinite.query` is illegal on `getById`.                        |
| `any`                                 | `AsyncFn` uses `any` at the structural boundary so Core clients assign.                                                                                                          | Contained. Public returns are inferred from the concrete resource.                                                                                            |
| Version types                         | Peer floor is TanStack 5.90.1. The code uses `useInfiniteQuery`, `infiniteQueryOptions`, `skipToken`, `shouldThrowError`, mutation `retry`. Those exist in 5.90 and in 5.104.    | `AbortSignal.any` is feature-detected. No use of a post-5.90-only hook was found in the integration source.                                                   |

---

## Part H — TanStack semantics matrix

| Topic                                        | Behavior                                                                                                                                  | Verdict                                                                                                                                                                   |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| When a query runs                            | Observer mount, invalidation, focus, reconnect, `refetch`, unless `enabled` is false or the detail id is missing (`enabled` forced false) | Matches TanStack. Missing id does not call `queryFn` via the observer.                                                                                                    |
| `enabled`                                    | Passed through, except a missing `getById` id forces `false`                                                                              | Intentional.                                                                                                                                                              |
| Keys                                         | Hierarchical, hashed by TanStack's sorted `JSON.stringify`                                                                                | Stable for plain JSON. `undefined` object fields collapse. Binary values collapse unless `assertNoBinaryIdentity` ran (TAN-005).                                          |
| `staleTime` / `gcTime`                       | Not defaulted by Apixa. TanStack defaults apply (`staleTime` 0)                                                                           | Hydrated data refetches on mount unless the client or the hook sets `staleTime`. The fixture does. The README snippet's server client does not; the prose says to set it. |
| Focus / reconnect                            | Untouched                                                                                                                                 | TanStack defaults.                                                                                                                                                        |
| Deduping                                     | `queryFn` identity is the key                                                                                                             | Equivalent finite `getAll` queries share an entry when the prepared query matches.                                                                                        |
| `select` / `placeholderData` / `initialData` | Forwarded                                                                                                                                 | `initialData` is reflected in the return type.                                                                                                                            |
| Suspense                                     | Not a mode of `useResourceQuery`. `createResourceQueryOptions` is passed to `useSuspenseQuery`                                            | Documented. `suspense: true` on the hook is not a supported switch.                                                                                                       |
| Infinite                                     | Native `useInfiniteQuery`. Page param is not in the key. `maxPages` forwarded                                                             | TAN-003, AMB-001.                                                                                                                                                         |
| Mutations                                    | One observer per operation, latest-call state, per-call promises                                                                          | Matches `useMutation`. Concurrent calls need `useMutationState`. Documented.                                                                                              |
| Mutation retry                               | Default 0                                                                                                                                 | Correct. Example sets 1 (TAN-004).                                                                                                                                        |
| Mutation cancel                              | Not provided by TanStack                                                                                                                  | Integration does not pretend otherwise.                                                                                                                                   |
| Optimistic                                   | Custom layer stack                                                                                                                        | Rollback of one call does not wipe another. Documented ordering limit remains. TAN-008.                                                                                   |
| Invalidation                                 | Prefix, awaited before user `onSuccess`                                                                                                   | Hook path includes infinite. Advanced sync path does not (TAN-002). Prefix rule (TAN-006).                                                                                |
| Cancellation vs HTTP                         | `cancelQueries` / unmount aborts when the signal was read and Core received it                                                            | True for static owned reads and `infinite.query` on index-0 operations.                                                                                                   |
| Structural sharing                           | TanStack default                                                                                                                          | Plain JSON only. Blobs stay references.                                                                                                                                   |
| Query hash override                          | `queryKeyHashFn` removed from the option type                                                                                             | So helpers and the hook cannot disagree. Documented.                                                                                                                      |

---

## Part I — Production scenario matrix

| Scenario                                        | Classification                                    | Notes                                                                         |
| ----------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------- |
| `getAll` list, static `query`, JSON resource    | Verified correct                                  | Tests plus key builder. Schema coercion shares a key (`schema-query-keys`).   |
| `getById` with signal and timeout               | Verified correct                                  | Timeout and signal stay out of the key (`keys.test.ts`). Signal is merged.    |
| Missing detail id                               | Verified correct                                  | Observer disabled.                                                            |
| Custom declarative read                         | Verified correct                                  | Signal injected when Core owns the slot.                                      |
| Custom function read                            | Verified correct                                  | No injection. Documented.                                                     |
| `infinite` cursor `getAll`                      | Verified correct                                  | `infinite.test.tsx`. Not re-run here.                                         |
| `infinite.query` on `getById`                   | **Verified defective**                            | TAN-003.                                                                      |
| Filters closed over inside `infinite.query`     | Unverified as a bug; contract is caller-owned     | AMB-001.                                                                      |
| Mutation `invalidate: "all"` including infinite | Verified correct                                  | `applyInvalidation` reproduced for `"lists"`; `"all"` is `keys.all()` prefix. |
| Advanced `createOptions` with an infinite list  | **Verified defective**                            | TAN-002.                                                                      |
| Optimistic update, two array lists, one failure | Verified by reading `OptimisticLayers`            | Not re-executed. Tests exist.                                                 |
| Optimistic list updater vs a page entry         | **Verified defective** (code path)                | TAN-008. Not executed.                                                        |
| Browser 404 retry count                         | **Verified defective** as an undocumented default | TAN-004. Source, not a mounted test.                                          |
| Core retry × TanStack retry                     | Unverified live count                             | Arithmetic in TAN-004.                                                        |
| Idempotent mutation retried by TanStack         | Verified by existing tests                        | `mutation-dx.test.tsx`. Not re-run.                                           |
| Per-call `Authorization` in the key             | **Verified defective**                            | TAN-001.                                                                      |
| API-level `Authorization` in the key            | Verified correct                                  | `ssr-isolation.test.ts`.                                                      |
| Two users, two server `QueryClient`s            | Verified correct                                  | Same test. Not re-run.                                                        |
| Two users, one server `QueryClient`             | Verified correct as a documented footgun          | The test expects Alice's data to be reused.                                   |
| Logout without `clear()` or a new scope         | Unverified beyond the shared-client test          | AMB-003. Application responsibility.                                          |
| Top-level blob / stream dehydrate               | Verified correct                                  | `ssr-binary-dehydrate.test.ts`. Not re-run.                                   |
| `Uint8Array` or nested `Blob` dehydrate         | **Verified defective**                            | TAN-007.                                                                      |
| Presigned URL in `keyParts`                     | **Verified defective**                            | TAN-005.                                                                      |
| Unmount during a standard `getAll`              | Verified by reading signal consumption            | `cancellation.test.tsx` exists. Not re-run.                                   |
| Unmount during a mutation upload                | Not applicable as an automatic abort              | Caller must pass `signal`.                                                    |
| `full: true` through a hook                     | Verified correct                                  | Throws.                                                                       |
| React 18 and 19, packed package, Chromium       | Unverified in this audit                          | Claimed by the README and `docs/story.md`.                                    |
| Prefix `queryKey` over-invalidation             | **Verified**                                      | TAN-006. Document, do not treat as data corruption.                           |

---

## Part J — Testing gap analysis

The suite under `tests/react` is large and, from the files that were read, it tests real hooks against a fake transport more often than it tests private helpers in isolation. It also systematically turns off the default this audit cares about: `new QueryClient({ defaultOptions: { queries: { retry: false } } })` and the fixture's `retry: false`.

| Priority            | Missing test                                                                                                       | Defect it would catch            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| P0 for the next fix | Per-call `headers` / `meta` absent from `queryKey` and from `dehydrate` JSON                                       | TAN-001                          |
| P0 for the next fix | `syncCacheAfter*` and `createOptions` invalidate an infinite entry                                                 | TAN-002                          |
| P1                  | `infinite.query` on `getById` / `getMany` / `getBy` throws before any request; `getAll` still works                | TAN-003                          |
| P1                  | Browser-like observer, default `QueryClient`, 404 and `SchemaValidationError` call counts; Core `count` multiplies | TAN-004                          |
| P1                  | `keyParts` blob throws; presigned URL in `keyParts` throws; hash id does not                                       | TAN-005                          |
| P2                  | `Uint8Array`, `Buffer`, and `{ file: Blob }` are omitted by `dehydrate`                                            | TAN-007                          |
| P2                  | Optimistic list updater throws on the second entry: cache unchanged, no request                                    | TAN-008                          |
| P3                  | Shorter `queryKey` invalidates a longer one (lock the documented prefix rule)                                      | TAN-006                          |
| P3                  | Hook `controller.listOptions()` versus observed `getById`                                                          | TAN-009                          |
| Later               | Mounted duplicate-fetch when hydrated data has `staleTime: 0`                                                      | Docs snippet vs fixture          |
| Later               | React 18 and 19 packed consumers                                                                                   | Already claimed; not re-run here |

Do not add tests that only assert `describeOperations` or key-array shapes unless they encode one of the contracts above.

---

## Part K — Documentation and DX

The README is unusually precise: signal merging, reserved result names, infinite key shape, optimistic ordering, idempotency, and the server/client entry split are real descriptions of the code. The problems are local contradictions, not a missing manual.

| Change                                                                                          | Prevents                            | Severity if left              |
| ----------------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------- |
| State the identity denylist, and say per-call `headers` and `meta` are not keys (after TAN-001) | Credential keys, false cache splits | Production (TAN-001, TAN-009) |
| State TanStack's 3 / server 0 / prefetch 0 and the Core multiply formula                        | Retry storms, copied defaults       | Production (TAN-004)          |
| Delete `retry: 1` on the create example or tie it to `idempotency`                              | Duplicate POST                      | Production (TAN-004)          |
| Say `infinite.query` is only for options-at-index-0, with `getById` pointed at `infinite.args`  | TAN-003                             | Incorrect usage               |
| One infinite example that puts a filter in `keyParts` and one that forgets, labeled wrong       | AMB-001 mixed pages                 | Incorrect usage               |
| "`lists`" includes infinite queries, in the type comment and on `syncCacheAfter*`               | TAN-002, TAN-009                    | Incorrect usage               |
| Prefix rule for `queryKey` / `scope`                                                            | TAN-006                             | Extra refetch                 |
| `dehydrate` walks nested binaries and typed arrays, after the code does                         | TAN-007                             | Hydration                     |
| `controller.listOptions()` is the `query` shorthand, not the observed operation                 | TAN-009                             | Extra fetch                   |
| Keep the existing SSR, scope, and logout guidance                                               | AMB-003                             | Already good                  |

No new hooks, factories, or configuration flags are recommended.

---

## Part L — 99/100 improvement roadmap

Estimates are not guarantees. They assume the findings stay as scoped and no new defect appears in the test pass.

### Phase 1 — Production blockers

**Findings:** TAN-001, TAN-002, TAN-004 (documentation and the create example; the numeric default stays until an explicit decision).

**Correction:** Strip `headers` and `meta` from identity. Invalidate infinite keys inside `syncCacheAfter*`. Write the retry contract and fix the create example.

**Expected improvement:** The credential leak and the stale infinite list on the advanced path close. Callers can predict attempt counts. Score roughly **76 → 86**, mostly from security, cache correctness, and the retry section of the TanStack and docs dimensions.

**Risks:** Header-stripping merges caches that used to be split by `Authorization`. That is intended. Announce it.

**Regression tests:** TAN-001 and TAN-002 rows in Part J, plus a doc assertion or example test that `create` is not shown with `retry` unless idempotent.

**Acceptance:** The five TAN-001 checks pass. Advanced create invalidates an infinite query. The README retry section matches `retryer.ts` line 251.

### Phase 2 — Correctness and core consistency

**Findings:** TAN-003, TAN-005, TAN-007, TAN-008. AMB-002 if the project chooses a stricter retry default.

**Correction:** Reject `infinite.query` unless `optionsIndex === 0`. Run the binary check on `keyParts` and refuse the presigned URL that was passed. Extend `isBinary`. Make optimistic list application all-or-nothing.

**Expected improvement:** Roughly **86 → 92**. Infinite, SSR, and optimistic paths match the contracts the README already implies.

**Risks:** A retry-default change is the only behavior change that affects every browser query. Keep it out of this phase unless AMB-002 is decided.

**Regression tests:** Part J rows for TAN-003, TAN-005, TAN-007, TAN-008.

**Acceptance:** Each finding's acceptance criteria.

### Phase 3 — DX and typing refinement

**Findings:** TAN-006, TAN-009. AMB-001.

**Correction:** Doc and type-comment edits only, unless the team decides to feed observed `args` into the hook controller.

**Expected improvement:** Roughly **92 → 95**. Less mis-keyed cache use, fewer "which helper do I call" questions.

**Risks:** Low.

**Regression tests:** Prefix behavior locked as a comment test; `controller.listOptions` asserted against the chosen contract.

**Acceptance:** The sentences in Part K exist and match the code.

### Phase 4 — Verification and production confidence

**Findings addressed:** The "unverified" rows in Part I, especially default retry under React, hydration with `staleTime: 0` versus `60_000`, and a packed consumer on React 18 and 19.

**Correction:** Add the focused tests. Re-run `pnpm test` and the existing consumer/browser checks. Do not add a new package.

**Expected improvement:** Roughly **95 → 98**. The remaining points are confidence, not new features.

**Risks:** A browser retry test can be slow if it uses real timers. Use `retryDelay: 0` only in the test that sets `retry`; the default-retry test must not set `retryDelay` so low that it hides the default, but it may stub timers.

**Acceptance:** `pnpm test` green, including the new cases. A note in the audit or story that the browser fixture was driven after the dehydrate change.

### Phase 5 — Final freeze review

Re-read TAN-001 through TAN-009 against the tree. Re-score only from evidence. Freeze when there is no open P0 or P1, the P2 list is empty or explicitly accepted, AMB-002 is decided, and the test suite covers the contracts above.

**Expected improvement:** Roughly **98 → 99** if that review finds nothing new. A new P1 resets the score. 99 does not mean the integration has no unknown bugs.

---

## Part M — Final scoring

| Dimension                            |     Max |  Score | Confidence      | Why                                                                                                                                                                                                       |
| ------------------------------------ | ------: | -----: | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime correctness and reliability  |      20 |     15 | High            | The primary `getAll` / `getById` / `useResourceMutation` path matches Core. TAN-002, TAN-003, and TAN-008 are real failures on supported edges. TAN-004's default is reliable but hostile during outages. |
| DX and API consistency               |      15 |     12 | High            | One cache, one set of keys, hooks that match Core tuples, a careful README. Lost points for two invalidation implementations, `infinite.query` over-promising, and the create retry example.              |
| TypeScript correctness and inference |      15 |     13 | Medium          | Overloads, negative tests, and the missing-peer guard are ahead of typical wrappers. This audit did not re-run `tsc`. Error channel is `Error`. `infinite.query` is not rejected for `getById`.           |
| Core integration consistency         |      15 |     12 | High            | Settings, schema, idempotency, `full`, and signal merging go through the operation. TAN-001 and TAN-003 break that promise for specific options.                                                          |
| TanStack semantic correctness        |      10 |      8 | High            | Observers, keys, infinite mode, and mutation state follow TanStack 5.104.4. The integration does not document the retry default it inherits, and tests disable it.                                        |
| React lifecycle, SSR, and hydration  |      10 |      8 | Medium          | Hook order is locked. Advanced entry is server-safe. Per-request clients are tested. TAN-007 and the unverified browser pass hold this back.                                                              |
| Security and isolation               |       5 |      2 | High            | API-level auth isolation is real and tested. TAN-001 and TAN-005 put secrets in keys anyway.                                                                                                              |
| Performance and package distribution |       5 |      4 | Medium          | Optional peers, `sideEffects: false`, ESM-only, React not pulled into `advanced`. No bundle measurement in this audit. No hot-path defect found that would move this score by itself.                     |
| Tests and documentation              |       5 |      2 | High            | The suite is serious and still misses every P1/P2 above, often because `retry: false` is hard-coded. The README is good and wrong in the places Part K lists.                                             |
| **Total**                            | **100** | **76** | **Medium-high** |                                                                                                                                                                                                           |

### Evidence gaps

- Full `pnpm test` / `pnpm verify` / Chromium fixture were not re-run.
- TAN-004's "four requests" count is from TanStack's retryer, not from a mounted Apixa hook in this session.
- TAN-008 was not executed; the throw-and-partial-write order is from reading `begin`.
- React 18 was not installed in the reproduction. Peer types and the README claim coverage.
- Core's transport abort was not re-traced past "the operation receives the signal." Existing cancellation tests are the evidence for that last step.

### Remaining blockers

TAN-001 is the release blocker for a freeze. TAN-002, TAN-003, TAN-004, TAN-005, TAN-007, and TAN-008 should be closed or explicitly accepted before the integration is called production-stable. TAN-006 and TAN-009 are documentation.

### Realistic potential after corrections

About **92** after Phases 1–2 if the new tests pass and no further credential or invalidation hole shows up. About **98–99** only after Phase 4 actually runs and Phase 5 finds nothing of P2 or higher. That last step is a review, not a promise.

### Final release recommendation

**NOT READY — CORRECTIONS REQUIRED.**

Ship further release-candidate use on the primary hooks, with auth configured on the API client and `scope` for tenants. Do not freeze the TanStack API, and do not describe it as a 99/100 surface, until TAN-001 is fixed and the Phase 1 tests exist.
