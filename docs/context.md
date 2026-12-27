# Apixa — Project Context and Development Direction

> **Current milestone:** [v4.0.0](../versions/v4.0.0/) — in development: audit, bundle size, contract exports and generated servers. Not released. Before it, [v3.10.0](../versions/v3.10.0/) — ADR 014 R3 (`edition: "next"`), contract views and an audit before v4. Not released. Before it, [v3.9.0](../versions/v3.9.0/) — ADR 014 R2: every Tier 2 option of the [consistency redesign](./decisions/014-consistency-redesign-proposal.md), `apixa/lite`, `apixa/contract` and `apixa doctor`; implemented, owner approval pending, not released. Before it, [v3.8.0](../versions/v3.8.0/) — contract correctness: the reader and generator follow every rule of the approved [contract specification](./contracts/README.md), and gates G-1 to G-3 run in CI; the owner approved the public API and packaging (G-6) on 2026-12-24; not released. Before it, [v3.7.0](../versions/v3.7.0/) — the public `apixa validate` and `apixa generate` commands, backend route generators through a pinned OpenAPI Generator, and gate G-5 (roadmap step 8, [ADR 010](./decisions/010-two-way-openapi-contracts.md)); all five steps implemented in one pull request, not released. The safe consistency fixes of ADR 014 R1 are [v3.6.0](../versions/v3.6.0/) ([ADR 014](./decisions/014-consistency-redesign-proposal.md)); the contract work is [v3.5.0](../versions/v3.5.0/) (vendor extensions and dialect identifiers, [ADR 010](./decisions/010-two-way-openapi-contracts.md)); the interoperability gate G-4 is [v3.4.0](../versions/v3.4.0/) and the public `apixa export <file>` command is [v3.3.0](../versions/v3.3.0/) and the private contract package it runs is [v3.2.0](../versions/v3.2.0/). The Core prerequisites are in [v3.1.0](../versions/v3.1.0/). Stable `apixa@3.0.0` ([v3.0.0](../versions/v3.0.0/), the Core architecture overhaul) is published. Release status lives in [versions/README.md](../versions/README.md). See the [versioning and release policy](./guides/contributing/publish-a-release.md).
> This file is the living project context. Version folders freeze a milestone; update this file when direction changes.

## 1. Project Identity

Apixa is an open-source, TypeScript-first library for defining APIs and automatically generating fully typed API clients.

**Tagline:** Define your API once. Use it everywhere.

- Copyright holder: Abdalrahman bani younes
- GitHub: https://github.com/a2mby
- License: MIT
- Current stage: Stable `apixa@3.0.0` is published on npm. Milestone status is in [versions/README.md](../versions/README.md).
- Primary language: TypeScript
- Package manager: pnpm

Apixa is a library for building API clients. It is not merely a Fetch wrapper, a server-routing framework, or a UI framework.

## 2. The Problem Apixa Solves

Developers repeatedly implement the same API mechanics across resources and projects:

- Request functions for every endpoint.
- Request and response types.
- URL and parameter construction.
- Request body serialization.
- Shared headers and authentication configuration.
- Response parsing and validation.
- Error handling.
- Common resource operations such as fetching, creating, updating, and deleting records.

Apixa aims to eliminate this repetition through a single API definition.

A developer should define a resource once and receive a predictable, fully typed interface for interacting with it.

## 3. Core Design Principles

1. **Single source of truth:** Define API resources and operations in one place.
2. **Type inference first:** Infer request arguments, bodies, and response types from definitions.
3. **Convention-driven:** Generate common resource methods where appropriate.
4. **Customizable:** Allow developers to override, extend, or disable generated operations.
5. **Native promises:** Operations return ordinary `Promise<T>` values.
6. **Framework-agnostic:** Core must not depend on React, Next.js, TanStack Query, or other UI/data-fetching libraries.
7. **Composable:** Advanced functionality should be introduced without unnecessarily complicating the core.
8. **Environment-aware:** Server-only secrets must never leak into browser bundles.
9. **No false assumptions:** A resource definition must not imply that every conventional endpoint exists on the backend.

## 4. Apixa Core

Core is the foundation of the entire ecosystem. It defines APIs, generates resource methods, infers types, and executes requests.

Its initial responsibilities are:

- `defineApi()` — define the API and its resources.
- Resource and endpoint definitions.
- Default-first built-in CRUD on resources, with optional partial operation overrides.
- Request argument and response type inference.
- URL, path parameter, and query parameter construction.
- Request body serialization.
- Shared configuration and headers.
- Request execution through a transport interface.
- Fetch as the initial/default transport where appropriate.
- Response parsing and standardized errors.
- A clean, stable public export surface.

Keep the initial core small and cohesive. Do not implement every future feature before validating the core design.

## 5. Intended Developer Experience

**Implemented direction (v3.0.0):** resources live under `resources`; type payloads via
resource-only `defineApi<AppApi>()({ … })`.

```ts
import { defineApi } from "apixa";

type User = { id: string; name: string; email: string };

type AppApi = {
  users: User;
};

const api = defineApi<AppApi>()({
  baseURL: "https://api.example.com",
  headers: { Accept: "application/json" },
  resources: {
    users: { path: "/users" },
  },
});

const users = await api.users.getAll();
const user = await api.users.getById("123");
```

`createResource<User>()({ path: "/users" })` is that same resource object with `User` attached.
`defineApi({ resources: { users: createResource<User>()({ path: "/users" }) } })` then types the
resource as `User` without `defineApi<AppApi>()`. An explicit `defineApi<AppApi>()` entry still
wins when both are present. Root settings keep inheriting root → resource → operation.

Reads (`getAll`, `getById`, `getMany`, `getBy`, `findFirst`, `count`, `exists`) and `create` /
`delete` / `createMany` / `deleteMany` take their documented arguments, while `update` and `patch`
take positional `(id, body, options?)` and resource path parameters use `options.params`. `create` /
`update` bodies are derived from `entity` (`Omit` / `Partial` on `"id"`). The runtime configuration
supplies resource names, paths, and operation selection; `AppApi` supplies payload types without
repeating paths. Both curried generic and direct inferred forms remain supported. Root builtins
(`baseURL`, `headers` / `BuiltinHeaders`, `transport`, `timeout`, `retry`, `middleware`) are typed
by Core. Call options support `signal` / `timeout`; opt-in `retry` and middleware shipped in
v0.6.0 (unified into `middleware: MiddlewareHooks` in v3.0.0). Writes may opt into `idempotency`
(`true` or `{ header, generate }`): one key per call, reused by Core retries and middleware replay
(implemented in the v1.0.0 release candidate).

**Implemented (v0.10.0, refined in v3.0.0):** `operations` accepts a preset, list, or object
of config/function/`false` overrides per key — add, remove, or override any operation, on both
`defineApi` and `@apixa/mocking` resources. Alongside the original 5 CRUD methods, 8 additional
builtins (`patch`, `count`, `createMany`, `deleteMany`, `getMany`, `exists`, `findFirst`, `getBy`)
are **always-on** (13 defaults total; `getBySlug`, `upsert`, and `search` were removed in v3):

```ts
const api = defineApi<AppApi>()({
  baseURL: "https://api.example.com",
  resources: {
    users: {
      path: "/users",
      operations: {
        delete: false, // remove a builtin
        archive: {
          kind: "write",
          run: (ctx, id: string) => ctx.request({ method: "POST", path: `/${id}/archive` }),
        },
      },
    },
  },
});

await api.users.exists("123"); // built in, no operations entry needed
await api.users.getBy("username", "ada"); // lookup by a string/number entity field
await api.users.archive("123"); // custom function operation
```

See the full table in [`docs/conventions.md`](./conventions.md#operation-customization).

**Implemented in v3.0.0 (introduced in `3.0.0-rc.0`, finalized by ADR-007, stable in `3.0.0`):** consolidated 13 built-in defaults, `operations` presets/lists/named
overrides reflected in TypeScript, `createMany` / `deleteMany` replacing the old bulk names,
independent `exists` / `findFirst` / `getMany` / `getBy` / `count` execution (`getMany` strict batch semantics, empty fast-path, local `sortBy`), positional `(id, body, options?)` write signatures for
`update` / `patch`, `{ params }` for path parameters, derived HTTP kinds for declarative operations,
unified `middleware: { onRequest, onAttempt, onAttemptResponse, onResponse, onError }` hooks, structured `query` serialization,
explicit `response` processing (`unwrap` / `parse` / `validate` / `source` / `schema.response` / `emptyResponse`), bounded/excluded
`transforms`, and unified `paginationConfig` (resource) / `pagination` (operation) / `options.pagination` (call) with live/mock parity. TanStack's list hook
supports resources with disabled detail and mutation methods.

**Advanced settings (ADR-008):** `defineApis(definitions, { settings })`, `settings` on an API, and
`settings` on a resource share the existing layer resolver. A resource `schema.response` is the
entity validator and the inferred entity type; `schema: { entity: false }` skips it for that builtin.
`schema.error` validates HTTP error bodies, one validator or one per status (`phase: "error"` on mismatch); it does not type `HttpError.data`. `settings.response.parse`
infers like `response.parse`, and the entity schema output wins when that schema runs. Custom
operations without `method` are `GET`. `settings.validation.strict` is a TypeScript completeness check.

Prefer clear semantics. For example, `update()` is a clearer default than an ambiguous operation such as `appendUser()`.

## 6. TanStack Query Compatibility

TanStack Query is an **optional** integration, never a Core dependency.

Apixa operations remain plain `Promise<T>` functions so they work as `queryFn` / `mutationFn` without adapters:

```ts
useQuery({
  queryKey: ["users"],
  queryFn: api.users.getAll,
});

useMutation({
  mutationFn: api.users.create,
});
```

**Implemented (v1.0.0 release candidate, published as `apixa@1.0.0-rc.0`):** optional `apixa/react` (TanStack Query inside) with three
hooks — `useResourceQuery` (reads), `useResourceMutation` (writes), and the
`useResource` facade:

```tsx
import { useResource } from "apixa/react";

const users = useResource(api.users, { queryKey: ["users"] });
users.data; // list query (native TanStack state)
await users.getById("42"); // read → QueryClient cache
await users.create(input); // write → TanStack mutation
users.states.create.isPending;
```

All three share one QueryClient and one key structure; reads and writes are routed by Core's
`kind` classification, never by name. Declarative HTTP operations derive their kind from the
method; custom function operations declare it explicitly. Core rejects incompatible HTTP methods.
Internals use TanStack Query (`useQuery`, `useMutation`, `queryOptions`,
cache APIs). The Query hook forwards native options and results, reads any guaranteed built-in
operation or explicitly declared custom read, and exposes resource cache helpers. A hook-free
query-options factory supports native Suspense, parallel queries, prefetching, and hydration.
Correctness-first mutation invalidation remains the default. Query results also expose
`prefetch`, `cache.get/set/remove` and `cancel`; `useResourceQuery` has an `infinite` mode on native
`useInfiniteQuery`; callable writes carry their mutation state (`users.create.isPending`); and writes
accept a declarative, concurrency-safe `optimistic` config (native `onMutate` still works).
`patch-list` strategies stay later. Escape hatch: `apixa/react/advanced`. `ApixaProvider` and an Apixa `QueryClient` (TanStack's, with
ergonomic defaults) are optional: the hooks also work under TanStack's own provider.

Core must not implement its own caching or state-management system just to support TanStack Query.

**Dependency direction:** Integrations depend on Core. Core never depends on integrations.

## 7. Workspace Structure

The current repository structure is:

```text
src/                       # the single public `apixa` facade (re-exports only)
packages/
  core/                    # implemented: definitions, operations, request pipeline
  mocking/                 # implemented: datasets, mock engine adapter, Node loaders
  react/                   # implemented: optional React/TanStack Query integration
  internal/shared/         # implemented, private, never published
templates/                 # standalone starters: vanilla, react, nextjs, angular
manual-testing/            # local, gitignored manual-testing backends and frontends
docs/                      # living docs
versions/                  # frozen milestone contracts (v0.1.0 ... the current one; see versions/README.md)
.ai/, .agents/             # canonical AI rules, roles and skills
scripts/, tests/, datasets/ # verification scripts, tests + internal fixtures, datasets
```

The intended responsibilities are:

- `core`: API definitions, type inference, operation generation, execution, the client-scoped mock engine, file validation, streaming and advanced transfers.
- `mocking`: dataset infrastructure — the built-in dataset catalog, lazy loaders and registration, and Node filesystem loaders. It defines no resources or clients (`defineMockApi()` was removed in v3; `defineApi()` with an inline `mock` is the only way to define a resource). It depends on Core; Core never imports it.
- `react`: **Implemented** — `apixa/react`, the optional React integration (hooks, `ApixaProvider`, `QueryClient`, hydration, framework file handling); TanStack Query is its engine, not its public name.
- `internal/shared`: **Implemented, private** — framework-neutral integration helpers bundled into integrations, never published.
- `mocking` is an explicit, client-scoped branch of the one execution pipeline (ADR 003): resource `mock` is a data source (`"<dataset-id>"`, inline records, a provider, or `{ data, idKey, seed }`) executed by Core's client-scoped engine. A declarative custom operation on a mock runs its own inline `mock` handler, or fails with `MOCK_UNSUPPORTED` when it has none; builtins and function operations are simulated by Core. There is no second engine or standalone mock-client API.
- The root `apixa` package is the only npm publication. Its facade compiles private Core, Mocking, React and shared sources into one code-split distribution; React peers remain optional. All workspace implementation modules are private.
- `transport-fetch`, `client`, `server` and `openapi`: **not implemented**. Fetch stays inside Core until an ADR and milestone say otherwise.

Do not prematurely implement remaining packages or introduce unnecessary cross-package dependencies.

Local fixtures live under `datasets/`. A future online catalog is planned only.

## 8. Possible Core Source Structure

An initial layout could be:

```text
packages/core/src/
  index.ts
  api/
  operation/
  request/
  errors/
  types/
  http/
  transport/
```

Each folder owns one concern; keep modules short. Avoid speculative abstractions and unnecessary boilerplate.

## 9. Future Roadmap

### Implemented (historical foundation)

- API and resource definitions.
- Configurable generated operations.
- Type inference.
- Request execution and URL construction.
- Headers and request customization.
- Response parsing and standardized errors.
- Basic example.
- Cancellation, timeouts, retries and middleware (v0.6.0).
- Mocking and local datasets (v0.5.0, redesigned in v0.9.0/v1.0.0).
- TanStack Query integration through `apixa/react` (v1.0.0 release candidate).
- File uploads, downloads, progress, streaming, validation, mock storage, framework files and advanced transfers (v1.1.0–v1.7.0).
- Security and lifecycle hardening (v1.8.0).
- Schema validation of bodies, queries, responses and error bodies through Standard Schema (`schema`, v3.0.0; per-status error schemas in v3.1.0).

### Reliability and developer experience

- Live pagination, filtering, sorting and search conventions beyond the current opt-in pagination envelope (planned).
- Ranged/resumable downloads (planned; streamed downloads exist).

### Environment and integrations

- Browser and server packages (planned).
- Secure server-only configuration (planned).
- Other data-fetching library integrations (planned).
- Vue/Angular and other framework adapters (planned).

### Advanced ecosystem

- OpenAPI import/export.
- Reusable resource definitions and API versioning.
- Additional transports.
- Observability and tracing.
- CLI tooling and optional code generation.
- Plugin ecosystem.

This roadmap describes possible future capabilities. Do not implement them all at once.

## 10. Non-Negotiable Constraints

- Do not add React, Next.js, or TanStack Query as Core dependencies.
- Do not return custom Promise wrappers when ordinary promises can satisfy the requirement.
- Do not duplicate types unnecessarily.
- Do not silently invent endpoint behavior.
- Do not require generated operations when a custom endpoint is more appropriate.
- Mocking is an explicit, client-scoped branch of the one execution pipeline (ADR 003) — never a global switch, and a mocked resource never falls back to the network.
- Do not expose server secrets to browser code.
- Do not build caching, state management, or framework integrations into Core.
- Do not add abstractions merely because they may be useful someday.
- Keep documentation honest about which features are implemented versus planned.

## 11. Immediate Objective

The active milestone is [v4.0.0](../versions/v4.0.0/): the audit, the original size budgets and the contract work that are left before the owner
decides about v4. Before it, [v3.10.0](../versions/v3.10.0/): ADR 014 R3 (`edition: "next"`) and an audit of the packages. No npm release
happens until Apixa v4 is implemented and independently audited (owner). Before it, [v3.8.0](../versions/v3.8.0/): the contract reader and generator follow every rule of
the approved specification, and gates G-1 to G-3 run in CI. All its steps are implemented and the owner approved
the public API and packaging (G-6) on 2026-12-24; merging and releasing are separate decisions. It corrects what
[v3.7.0](../versions/v3.7.0/) made public: the Core security prerequisites of gate G-5, then
`apixa validate` and `apixa generate` as public commands, with `-b laravel|express|fastapi` running a pinned
OpenAPI Generator for the backend's route layer; all five steps are implemented in one pull request (owner,
2026-12-20). It builds on the private `@apixa/contract` package of
[v3.2.0](../versions/v3.2.0/) to [v3.5.0](../versions/v3.5.0/) and the `apixa export` bin. The safe consistency
fixes of ADR 014 R1 are [v3.6.0](../versions/v3.6.0/); R3 is approved and starts as its own milestone.
Follow the active milestone's scope and acceptance criteria.
The v3.0.0 overhaul is stable and published; the v1.9.0 work was carried into it and not released
separately.

The original Core objective is met: a developer defines a resource in a few lines, obtains a fully
typed client, and executes real HTTP requests without manually implementing every repetitive
request function. Current work therefore protects that contract — API stability, correctness,
documentation honesty and manual-test evidence — instead of adding speculative surface.

Before implementing, inspect the existing repository and its configuration. Preserve working setup,
identify what already exists, and propose the smallest implementation plan consistent with this
context. Do not start a new integration or package without an approved milestone.

**Guiding principle: Define the API once. Let Apixa handle repetitive mechanics. Keep application-specific behavior explicit and customizable.**
