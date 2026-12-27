# Conventions

Shared rules for building Apixa Core, writing docs, and shipping version milestones.

## Tooling

- Package manager: **pnpm** (workspace at repo root).
- Language: **TypeScript**, strict mode.
- Node: `>=22` (the `engines` field of the published package).
- Build Core with the existing package scripts (`build`, `typecheck`); do not introduce a second toolchain without a decision.
- Bundle size has a budget: `pnpm check:size` (after `pnpm build`, and in CI) bundles small `apixa` and `apixa/react` apps from `dist/` and fails when one goes over its gzip budget in `scripts/size-budgets.json`. A pull request that adds bytes raises the budget with `--update` and says why.

## Core API design

- Prefer **native `Promise<T>`** over custom Promise wrappers.
- Prefer **clear operation names** (`update`) over ambiguous ones (`appendUser`).
- **Custom endpoints win** over generated conventions.
- Do **not** silently claim backend support. Generated operations are configurable; a server must implement the selected wire conventions.
- Do **not** add React, Next.js, or TanStack Query as Core dependencies.
- Do **not** build caching or state management into Core.
- Mocking is client-scoped: a resource's `mock` decides at construction that its operations run against an in-memory store — never a global switch, never a live fallback (ADR 003).
- Do **not** expose server-only secrets to browser code.
- Do **not** add abstractions only because they might be useful later.

## Operation customization

A resource's `operations` accepts, per key, `true`, `false`, a config object, or a
`{ kind, run }` function definition:

- **Config object** — `{ method, path, headers, timeout, retry, hasBody, middleware, transforms, response, pagination, ... }`.
- **Custom function** — `{ kind: "read" | "write", run: (ctx, ...args) => Promise<T> }`.
  `ctx.request(init)` runs the call through Core's
  normal pipeline (headers inheritance, retry, middleware, error classification) instead of
  reimplementing it. Called exactly like a generated operation: `api.resource.<name>(...)`.
- **`false`** — removes a builtin from the generated client. Removing a name that was never
  active is a no-op.
- **`true`** — enables a builtin with its default method and path. A custom name needs a config
  with `method` or `{ kind, run }`; `true` alone cannot create an implementation.

- **Built-in function override** — may remain a bare function; its kind is inherited from the
  built-in convention.

**Read/write classification.** Declarative HTTP operations derive their classification from the
method (`GET`, `HEAD`, and `OPTIONS` -> `"read"`; `POST`, `PUT`, `PATCH`, and `DELETE` -> `"write"`),
including method overrides on builtins; explicit `kind` on declarative operations is optional when
consistent with the method and rejected if mismatched. `readOnly: true` makes a `POST` a read. Function operations still require `{ kind, run }`.
The same validation applies to every function-operation `ctx.request()` before dispatch. Every resource
client carries the result as non-enumerable, frozen metadata under `OPERATION_METADATA`
(`getOperationMetadata(resource)`):
`{ kind, builtin, implementation: "request" | "function", optionsIndex }`, where `optionsIndex` is
the position of the trailing `RequestOptions` argument (`null` for function operations, whose
signature Core does not own). It is typed per operation (`OperationKindsOf<typeof api.users>`) and
integrations use it instead of guessing from names or HTTP verbs.

A custom definition (object or function) with a builtin's name always overrides the convention.
`operations` suggests the 13 known names below for autocomplete while still accepting arbitrary
custom keys.

Every builtin below is **always-on** for any resource with a `path`. `false` removes one; removing
a name that was never a builtin at all is a no-op. Calling a route-based one against a backend
that hasn't implemented it 404s, the same as calling any unconfigured endpoint — Apixa doesn't
pretend the route exists, it just doesn't require you to opt in by name first. (`getBySlug`, `upsert`,
and `search` were removed in v3; define custom operations when a backend exposes them.)

| Name         | Method | Default path       | Basis                                                                     |
| ------------ | ------ | ------------------ | ------------------------------------------------------------------------- |
| `getAll`     | GET    | _(resource path)_  | convention                                                                |
| `getById`    | GET    | `/:id`             | convention                                                                |
| `create`     | POST   | _(resource path)_  | convention                                                                |
| `update`     | PUT    | `/:id`             | convention — `(id, body, options?)`                                       |
| `delete`     | DELETE | `/:id`             | convention                                                                |
| `patch`      | PATCH  | `/:id`             | convention — `(id, body, options?)`                                       |
| `count`      | GET    | `/count`           | convention — normalizes finite integer / `{ count }` / `{ total }`        |
| `createMany` | POST   | `/bulk`            | convention                                                                |
| `deleteMany` | DELETE | `/bulk`            | convention                                                                |
| `getMany`    | GET    | _(resource path)_  | own request with repeated identity-key query values; strict batch         |
| `exists`     | GET    | `/:id`             | own request; maps 404, or the statuses of `falseOn`, to `false`           |
| `findFirst`  | GET    | _(resource path)_  | own list request; returns first result or `null`                          |
| `getBy`      | GET    | _(given per call)_ | own request; `getBy(field, value)`, or a template in the operation `path` |

`createMany` and `deleteMany` are the public names for the former bulk operations. Their default
wire path remains `/bulk`; `deleteMany` sends its ID array in the DELETE body.

Each builtin uses its own resolved definition. Disabling or overriding `getAll` does not change
`getMany` or `findFirst`; changing `getById` does not change `exists`. For `getMany`, changing the
HTTP method retains the ID query mapping and does not invent a request body. The same applies to
`findFirst`'s query and `exists`'s path or `id` query. `hasBody: true` is unsupported on these
specialized operations because no body mapping is defined. `getBy` accepts a configured path as
a prefix, or a template containing `:field` and `:value`. Absolute operation paths may target
the configured API origin; cross-origin paths are rejected before the request is sent.
When a resource path has parameters, pass their named values in `options.params`:
`exists(id, { params: { orgId } })`, `getMany(ids, { params: { orgId } })`,
`findFirst({ params: { orgId }, query })`, or `getBy(field, value, { params: { orgId } })`.
Detail writes take positional bodies `(id, body, options?)`: `update(id, body, options?)` and `patch(id, body, options?)`.
Declarative custom reads take `({ params?, query?, ... })`; declarative custom writes default to
`hasBody: true` (`(body, options?)`), except `DELETE`, which has no body unless `hasBody: true` is set.

### Selection

With only `path`, all 13 builtins are enabled. `operations` selects a `"crud"`, `"read"`, or
`"all"` preset, or an explicit array of builtin names. A bag can set `preset` to either form and
add named overrides; those overrides take precedence regardless of property order. `preset` is
reserved for selection. These settings select client methods; they do not enforce server permissions.
Literal selections produce exact method types, while dynamic selections may make methods optional.

```ts
const api = defineApi({
  baseURL: "https://api.example.com",
  resources: {
    users: {
      path: "/users",
      operations: {
        preset: ["getAll", "getById", "getMany"],
        create: true,
        createMany: { path: "/batch" },
      },
    },
  },
});
// Exposes getAll, getById, getMany, create, and createMany.
```

## Configuration shape

- Resources live only under `resources`. Root-level resource objects are rejected with a
  migration hint, and unknown keys at any level are rejected both in TypeScript and at
  construction (`ConfigError`).
- `headers`, `timeout`, `retry`, `middleware`, `response`, and
  `transforms` are accepted at the root, resource, and operation levels. The most specific
  value wins (`false` disables an inherited `retry`, `transforms.request` / `transforms.response`, or `response` hook). Headers also accept a
  per-call value and may be static, a sync provider, or an async provider (evaluated on every logical call).
- `settings` on `defineApis(..., { settings })`, `defineApi`, and a resource is the same layer, not a
  second resolver. Precedence is defaults, then the collection, then the API, then the resource, then
  operation fields (`timeout`, `retry`, `response`, `middleware`), then call `timeout` and `retry`.
  Operations do not take a `settings` object. Setting both the legacy field and `settings` for the
  same option on one scope throws. A deeper scope may override a shallower one. `settings.response.parse`
  infers like `response.parse`. `settings.response.order` replaces the inherited stage order;
  pagination and non-JSON responses keep the historical pipeline. Query serialization stays client-wide.
- `queryArrayFormat` (`"repeat"` | `"comma"` | `"brackets"`), `query`
  (`{ nulls?: "omit" | "empty" | "null", emptyArrays?: "omit" | "empty", booleans?: "string" | "number" }`),
  and `querySerializer?: (query: QueryParams) => string` configure query string serialization
  client-wide on `defineApi`. Nested plain objects serialize with bracket notation with
  percent-encoded brackets; circular, non-finite numbers, symbols, functions, or depth > 64 throw
  `SerializationError`.
  Comma format joins values before encoding: `["a,b", "c"]` and `["a", "b,c"]` produce the same value.
  Use `repeat` or `brackets` when values may contain commas; nested arrays/objects use indexed brackets instead of comma joining.
- `retry: 2` is shorthand for `{ count: 2 }`. By default `GET`, `HEAD`, `OPTIONS`, `PUT`, and `DELETE`
  are retried (`POST` and `PATCH` need an explicit `methods` entry). `safeToRetry` on an operation replaces that decision. `retry`
  supports `delay`, `maxDelay`, `backoff: "exponential" | "linear"`, and
  `jitter: "full" | "equal" | false` (default `"equal"`). A `Retry-After` longer than `maxDelay` stops retrying.
  `timeout` accepts `number` (overall budget, including backoff) or `{ total?: number, perAttempt?: number }`.
- `transforms: { request?: KeyTransformConfig | false, response?: KeyTransformConfig | false }` supports `camelCase`,
  `snake_case`, `PascalCase`, and `kebab-case`, with optional `exclude`, `preserve`, and `maxDepth`
  (default `64`). Conversion is recursive over plain objects and arrays, leaves values and special
  objects untouched, and never mutates its input. Colliding keys, cycles, or depth overflow throw
  `TransformError`. TypeScript exposes the converted keys at every level (root, resource, operation).
- `response: { unwrap?, parse?, validate? }` extracts envelopes (dot-path or callback), parses, and
  validates decoded payloads; `ApiResponse.source` keeps the raw parsed body prior to response stages.
  The historical stage order is `unwrap`, response key transform, `parse`, builtin normalization,
  `response.validate`, then `onResponse`, then `schema.response` or the resource entity schema.
  `settings.response.order` may permute only the first five stages. Each stage appears once.
  `false` disables a hook; omitting a stage does not.
- Error middleware receives `(error, { request, replay })`. `replay()` re-runs the call once (fresh headers),
  e.g. refresh a token on 401 and `return replay()`; it is `undefined` inside a replay
  and for a write that is not known to be safe (`safeToReplay: true` declares it). For bearer tokens use `auth`, which shares one refresh.
- Register middleware under `middleware: { onRequest?, onAttempt?, onAttemptResponse?, onResponse?, onError? }` with arrays of hook
  functions. Hooks run from client to resource to operation, in array order within each list.
- `onRequest` middleware sees `request.query` already transformed by `transforms.request` (and
  renamed by live pagination `params`), while `request.body` key transforms run after `onRequest`.
  Mutations to `request.query` or `request.url` stay synchronized across transport, mocks, URLs, and
  response/error `request` metadata (`request.query` wins on conflicts). `onAttempt({ request, attempt })` and
  `onAttemptResponse({ request, attempt, response, retry })` run per live HTTP attempt (with bounded `retry()`). `onResponse`
  runs after `response` processing (`unwrap`, transforms, `parse`, shaping, `validate`) and before
  `schema.response` and final structural/pagination checks, with `ApiResponse.source` intact.
- `getMany`, `findFirst`, and unpaginated `getAll` expect an array response; configured `pagination`
  expects a complete page/cursor/offset envelope (use configured pagination for envelope list responses).
  `getMany([])` fast-paths with zero network/mock requests (`skipped: true, reason: "empty-ids", status: null, headers: null` on `{ full: true }`),
  enforces strict ID membership against `idKey` (allowing page subsets when paginated while always rejecting unexpected `extraIds` and `duplicateIds`), and supports local `options.sortBy`.
  Invalid shapes raise `ResponseShapeError`, whose `data` and `response` retain the parsed source
  and response details; an empty array is valid.
- An operation whose body type is unknown (e.g. a custom POST) may be called without a body.
- Clients are frozen. To use a different base URL, build another client, or use `defineApis()`.

## Mocking (client-scoped, data-first)

`mock` is a data source only. Operation behavior always lives in `operations`.

| Form                          | Types from                | Loading                             |
| ----------------------------- | ------------------------- | ----------------------------------- |
| `mock: "users-mock"`          | `MockDatasetCatalog`      | that dataset only, first use        |
| `mock: [{ id: 1, … }]`        | widened element type      | validated at construction           |
| `mock: () => import(…)`       | resolved element type     | first use, once, retried on failure |
| `mock: { data, idKey, seed }` | as above; `idKey` checked | `seed: { limit, offset }`           |

- All 13 builtins run directly against the store; none calls another.
  - `getMany` returns results in request order (or `options.sortBy`), omits missing IDs, and skips dispatch on `[]`.
  - `findFirst` and `count` match flat fields by string equality.
  - `createMany` is atomic; `deleteMany` ignores missing IDs.
- Overridden builtin paths keep their builtin semantics.
- Function-operation `ctx.request()` calls are routed by method and path relative to the resource.
  Declarative custom operations require their own `mock` handler; missing behavior throws `MockError`
  with code `MOCK_UNSUPPORTED`. No request is ever sent.
- Each client has its own stores. `resetMock(api.users)` or `resetMock(api)` restores the
  seeded state.
- Pagination is one contract for live and mocked resources, per strategy: page `{ data, total, page,
pageSize }`, offset `{ data, total, offset, pageSize }`, cursor `{ data, nextCursor }`, each with
  optional metadata (`pageCount`, `hasMore`, `nextOffset`, `previousCursor`, …). The shared resource
  configuration is `paginationConfig` (resource `pagination` is rejected with `ConfigError`). Built-in `getAll` follows it; every other operation opts in with its own `pagination`
  (`true` reuses the shared configuration; `false` is off; a strategy, preset or object **replaces** it
  with no merging). Logical request keys (`page`, `pageSize`, `cursor`, `before`, `offset`) are passed in `options.pagination` or `options.query`, validated
  and mapped to backend names (`params`, `pageBase`, `defaultPageSize`, `maxPageSize`, or the live-only
  `buildRequest` adapter for body/headers); ambiguous or colliding values are rejected. Live responses
  map through `preset`, `fields` or `parseList(body, { status, headers, request })` from the raw
  payload (a configured `response.unwrap` does not apply), then `transforms.response` runs on rows only;
  `response.parse`, `response.validate`, `middleware.onResponse`, and `schema.response` (or the resource entity schema) run before the final contract is validated. A non-default `settings.response.order` is rejected on a paginated operation. Navigation helpers `nextPageInput` / `previousPageInput` /
  `paginationContextKey` build inputs without sending requests. Full semantics:
  [pagination guide](./guides/features/pagination.md).
  Import the types from `apixa`: `PageResult<T>`,
  `CursorResult<T>`, `OffsetResult<T>`, `PaginatedResult<T>`, `ResolvedPagination`, `PaginationMode`,
  `PaginationQueryOf`, `ResourcePagination`, `PaginationPreset`, `PaginationFields`, and
  `PaginationParams`.
  Per-preset state types name what `getAll` resolves to: `LaravelPagination<T>`,
  `LaravelPaginatorPagination<T>`, `LaravelCursorPagination<T>`, `StrapiPagination<T>`,
  `PayloadPagination<T>` and `NestjsPagination<T>` (all structurally `PageResult<T>` / `CursorResult<T>`). The v2 `Page`, `CursorPage` and `OffsetPage`
  were removed in v3 ([public-api.md](./public-api.md)).
- `slice` applies native `Array.prototype.slice` semantics after a full list has been fetched; it
  does not limit backend work or network transfer. Combining `slice` with `pagination` is a `ConfigError`.

## Types

- Infer types from definitions where possible.
- Do not duplicate types unnecessarily.
- Keep the public export surface small and honest.

## Documentation honesty

- Mark features as **implemented** vs **planned**.
- Living docs live under [`docs/`](./):
  - [context.md](./context.md) — project direction
  - [architecture.md](./architecture.md) — structure and request flow
  - [public-api.md](./public-api.md) — public entry-point contract
  - [roadmap.md](./roadmap.md) — milestone status and phases
  - [decisions/](./decisions/) — ADRs
  - [guides/](./guides/) — short how-tos grouped into `getting-started/`, `features/`, `migrations/`, and `contributing/`
- Milestone specs live under [`versions/`](../versions/). A version folder freezes intent for that release. Do not invent empty future version folders; add them when that milestone starts.

## Version folders

Each active or completed milestone under `versions/vX.Y.Z/` should include:

| File                     | Purpose                                                  |
| ------------------------ | -------------------------------------------------------- |
| `context.md`             | Frozen subset of project context for that release        |
| `scope.md`               | In / out for the milestone                               |
| `implementation-plan.md` | Ordered smallest-path plan                               |
| `acceptance-criteria.md` | Checklist that must pass before calling the version done |

See [versions/README.md](../versions/README.md).

## Coding against a version

1. Read `docs/context.md` for principles.
2. Read `versions/<current>/` for the coding contract.
3. Preserve working setup; reshape existing Core files before adding packages.
4. Update `docs/story.md` when a meaningful milestone lands.
5. Update living docs when direction changes; do not rewrite frozen version folders after the version ships unless correcting factual errors.

## AI agent workflow

Use these so the structure does not drift:

| Command            | When                                                                                     |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `/create-issues`   | Investigate an area, verify findings against code and tests, file issues (edits nothing) |
| `/ship-changes`    | Implement requested work, or ship changes you already made; open pull requests and stop  |
| `/publish-library` | Publish root `apixa` to npm `latest` (owner request only; never merges)                  |

- **Agents open pull requests; the owner merges.** No agent or skill merges a pull request, enables auto-merge, pushes to `main`, closes issues, deletes branches, tags, or deploys. `/ship-changes` opens one issue, branch and pull request per independent outcome, branched from latest `main`, and reports the URLs. You review and merge. Release prerequisites are merged by you before `/publish-library` runs; it stops and reports any that are not.
- Reusable workflows live in `.agents/skills/`; rules live in `.ai/rules/`. Run `pnpm ai:sync` after changing canonical configuration and `pnpm ai:check` to verify it. The command names above use slash syntax; Codex uses `$create-issues`, `$ship-changes`. See [the AI configuration guide](../.ai/README.md) for the workflows, provider discovery, roles and native settings ownership.
- Milestone work goes through `/ship-changes`: starting a version (`/ship-changes start v0.2.0 …`) and implementing the Current one both follow its version-contract reference.

How-to guides: [`docs/guides/`](./guides/). The map of this folder is [`docs/README.md`](./README.md).

## Templates, fixtures, and tests

- Starter templates under [`templates/`](../templates/README.md) (vanilla, React, Next.js, Angular), internal verification fixtures (such as `tests/fixtures/browser-next`), and tests demonstrate **implemented** API, not aspirational syntax.
- Tests for Core live under root `tests/` (see [tests/README.md](../tests/README.md)).
- Prefer testing behavior (URL building, success/error paths, generation) over testing implementation details.
