# Apixa

**Define your API once. Use it everywhere.**

Apixa is an open-source, TypeScript-first library for defining APIs and generating fully typed API clients from a single source of truth.

Instead of repeatedly writing request functions, types, URL construction, and response handling for every resource, Apixa aims to let you define your API once and handle the repetitive mechanics automatically.

## Why Apixa?

Working with APIs often means repeating the same patterns across resources and projects:

- Writing request functions for every endpoint.
- Maintaining request and response types separately.
- Reimplementing headers, parsing, and error handling.
- Repeating common resource operations.
- Integrating API calls with different data-fetching libraries.

Apixa aims to reduce this duplication while preserving TypeScript's type safety and flexibility.

## Installation

Apixa publishes one npm package, `apixa` (ESM, Node.js 22+). During the v3 transition,
npm's `latest` points to the historical `3.0.0-rc.0` prerelease. Pin `2.0.0` for stable v2,
or install `3.0.0-rc.0` to try the published v3 preview. The repository may contain newer changes.

```sh
# Stable v2
npm install apixa@2.0.0

# Published v3 preview
npm install apixa@3.0.0-rc.0

# Published v3 preview for React projects
npm install apixa@3.0.0-rc.0 @tanstack/react-query
```

Framework integrations are **optional peer dependencies**, so `npm install apixa` never pulls in a
framework you do not use:

| You import                                   | You must also have installed                                  |
| -------------------------------------------- | ------------------------------------------------------------- |
| `apixa`, `apixa/core`, `apixa/mocking*`      | nothing                                                       |
| `apixa/react`, `apixa/react/advanced`        | `react` (^18 or ^19) and `@tanstack/react-query` (^5.90.1)    |
| `apixa/validation`                           | `zod` (^4); plain-object schema shapes become `z.object`      |
| future framework subpaths (e.g. `apixa/vue`) | that framework's own peers, documented when the subpath ships |

npm does not install optional peers for you. `apixa/react` uses the copies in _your_ application;
Apixa does not bundle them.

**Troubleshooting: React hooks lose their types.** If `@tanstack/react-query` is missing (or not
resolvable from `node_modules/apixa`, for example in some monorepo layouts), `useResource`,
`useResourceQuery` and `useResourceMutation` cannot infer their results. Apixa types them as
`ApixaMissingPeer_Install_tanstack_react_query`, so the first property you read (`users.data`) is
a compile error. Fix it with `npm install @tanstack/react-query`. `skipLibCheck: true` hides
TypeScript's own "Cannot find module" error inside `node_modules`; `skipLibCheck: false` shows it
(TS2307). At runtime the missing package is a module-not-found error when `apixa/react` loads.

Downloads are ordinary operations: declare `responseType: "blob"` (or `"arrayBuffer"`, `"text"`) on an
operation and the result is typed (`Blob`, …); use `{ full: true }` for status and headers and
`parseContentDisposition(headers).filename` for the file name. See the
[Core README](packages/core/README.md#file-downloads-and-binary-responses).
Transfer progress is opt-in: pass `onTransfer` on any call for typed start / progress / complete /
error / abort events with retry attempts, honest totals, and `unsupported` where the runtime cannot
observe a transfer ([details](packages/core/README.md#transfer-progress-streaming-and-cancellation)).
File rules are opt-in too: size, count, MIME, extension and response limits next to `fileFields` reject locally with a
typed `ValidationError` before any request — developer experience, not security ([details](packages/core/README.md#file-validation-opt-in)).

```ts
import { defineApi, defineApis } from "apixa";
import { MockStore } from "apixa/core";
import "apixa/mocking/register";
import { users } from "apixa/mocking/datasets/users";
import { listDatasets } from "apixa/mocking/node"; // Node-only
```

```tsx
import {
  QueryClient,
  ApixaProvider,
  ApixaHydrationBoundary,
  useResource,
  useResourceQuery,
  useResourceMutation,
} from "apixa/react";
// Server Components use the server-safe entry:
import { QueryClient as ServerQueryClient, dehydrate } from "apixa/react/advanced";
```

Framework subpaths keep integrations isolated. Root, Core and Mocking imports require neither
React nor TanStack Query. React and TanStack Query are optional peers, left external to the
library build; install them only when using `apixa/react` (see the install table above). Missing
peers produce the loader's module-not-found error when a React entry is imported. Future
`apixa/vue` and `apixa/angular` subpaths are planned, not implemented; each will declare its own
optional peers the same way.

Core, Mocking, React and shared integration helpers remain private workspace modules. Their
canonical code is compiled into one distribution with shared runtime chunks. No scoped package
installation is required. See the [installation guide](./docs/guides/humans/getting-started/install-apixa.md)
and [public API contract](./docs/public-api.md).

### Runtime support

| Runtime                                      | Status                                                                                                                     |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Node.js 22, 24                               | Supported (CI matrix)                                                                                                      |
| Modern browsers                              | Supported (verified in Chromium)                                                                                           |
| Cloudflare Workers                           | `apixa`, `apixa/core`, `apixa/mocking*` (not `/node`) and `apixa/react/advanced`, run in `workerd` without `nodejs_compat` |
| Vercel Edge Runtime                          | Same entries, run in `edge-runtime`                                                                                        |
| React 18 / 19, Next.js 15 App Router, Vite 6 | Supported (packed consumers, production and development builds)                                                            |
| TypeScript 5.5+                              | Declarations checked with 5.5.4 and the latest release, `Bundler` and `NodeNext` resolution                                |

`apixa/mocking/node` reads the file system and is Node-only. Thrown errors keep `error.request`
(including headers and body) readable but non-enumerable, so logging an error does not print
credentials.

## Core Principles

- **Define once:** Keep API definitions in a single source of truth.
- **Type-safe by design:** Infer request arguments and response types from definitions.
- **Convention-driven:** Generate common resource operations where appropriate.
- **Fully customizable:** Support custom endpoints and override generated behavior.
- **Framework-agnostic:** Keep the core independent of UI frameworks and data-fetching libraries.
- **Composable:** Allow additional capabilities through isolated subpaths.

## Usage (implemented)

Minimal resource — built-in CRUD is generated from `path`:

```ts
import { defineApi } from "apixa";
const api = defineApi({
  baseURL: "https://api.example.com",
  headers: { Accept: "application/json" },
  resources: { users: { path: "/users" } },
});

await api.users.getAll();
await api.users.getById("123");
await api.users.create({ name: "Ada", email: "ada@example.com" });
await api.users.update("123", { name: "Ada Lovelace" });
await api.users.patch("123", { name: "Ada L." });
await api.users.delete("123");
```

Entity types use a **resource-only** state generic (`ApiState`: resource name → entity; custom operation payloads come from each operation's `schema`, see [docs/guides/humans/features/schemas.md](docs/guides/humans/features/schemas.md)) (no `type()` helper).
`create` / `update` are derived from the entity (`Omit<Entity,"id">` / `Partial<Entity>`).
Root config (`baseURL`, `headers`, …) is typed by Core — not listed on `AppApi`:

```ts
import { defineApi } from "apixa";

type User = { id: string; name: string; email: string };

type AppApi = {
  users: User;
};

const api = defineApi<AppApi>()({
  baseURL: "https://api.example.com",
  headers: { Accept: "application/json", "X-Client": "dashboard" },
  queryArrayFormat: "brackets",
  query: { nulls: "omit", emptyArrays: "omit", booleans: "string" },
  response: { unwrap: "data" },
  resources: {
    users: {
      path: "/users",
      operations: {
        getAll: { path: "/active", pagination: "page" },
        patch: { path: "/:id" },
        archive: { kind: "write", method: "POST", path: "/:id/archive" },
      },
    },
  },
});
```

Operations return native `Promise<T>` (response data is unwrapped; `{ full: true }` returns
`ApiResponse<T>` with `data` and original `source`). A resource path generates 13
builtins by default (`getAll`, `getById`, `create`, `update`, `delete`, `patch`, `count`,
`createMany`, `deleteMany`, `getMany`, `exists`, `findFirst`, `getBy`). The runtime resource
config chooses paths and enabled methods; the optional generic supplies payload types.
`operations` can disable a builtin with `false`, restore it with `true`, override it with a
partial config, or define a custom operation. Declarative HTTP operations derive their `kind`
from the HTTP method; custom functions use `{ kind, run }`. See
[Migrating from Apixa v2 to v3](./docs/guides/humans/migrations/v2-to-v3.md) if upgrading from v2.

```ts
const api = defineApi<AppApi>()({
  baseURL: "https://api.example.com",
  resources: {
    users: {
      path: "/users",
      operations: { preset: "read", create: true, getById: false },
    },
  },
});
// TypeScript exposes only the methods generated by these settings.
```

Select `"crud"`, `"read"`, `"all"`, or an explicit operation list. A `preset` and named
overrides can be combined in one `operations` object. See the selection rules and default wire
conventions in [docs/conventions.md](docs/conventions.md#selection).

Pass `transport` to inject a custom HTTP implementation (used in tests). The default is Fetch, shipped inside Core.

### Request reliability (implemented)

Per-call cancel and timeout via `RequestOptions` (call → operation → resource → api). `timeout` accepts a total millisecond deadline or `{ total?, perAttempt? }`. Abort → `AbortError`; timeout → `TimeoutError`.

```ts
import { defineApi, isHttpError } from "apixa";

const controller = new AbortController();
await api.users.getAll({
  signal: controller.signal,
  timeout: { total: 5_000, perAttempt: 2_000 },
});
controller.abort();
```

Opt-in retries (default methods `GET` / `HEAD` / `OPTIONS` / `PUT` / `DELETE`; network errors, `408` / `429` / `5xx`):

```ts
const api = defineApi({
  baseURL: "https://api.example.com",
  timeout: { total: 10_000, perAttempt: 3_000 },
  retry: { count: 2, delay: 200, maxDelay: 2_000, backoff: "exponential", jitter: "equal" },
  middleware: {
    onRequest: [
      (request) => {
        request.headers.set("X-Trace", "1");
      },
    ],
    onError: [
      async (error, { replay }) =>
        isHttpError(error) && error.status === 401 && replay ? replay() : undefined,
    ],
  },
  resources: { users: { path: "/users" } },
});
```

Unified `middleware` hook lists (`{ onRequest?, onAttempt?, onAttemptResponse?, onResponse?, onError? }`) and `response`
(`{ unwrap?, parse?, validate? }`) run inside Core's request pipeline. See
[`packages/core/README.md`](./packages/core/README.md) and the
[v2-to-v3 migration guide](./docs/guides/humans/migrations/v2-to-v3.md).

### Simple Mocking (implemented)

`defineApi()` is the one way to define resources. Give a resource a `mock` and it runs in memory — no
network, no backend — with the same operations, validation and pagination as a live one. `mock` is
inline records, a provider, or a named dataset (register the included lazy dataset loader once):

```ts
import { defineApi } from "apixa";
import "apixa/mocking/register"; // only needed for named datasets

const api = defineApi({
  baseURL: "https://api.example.com",
  resources: {
    pets: { path: "/pets", mock: [{ id: "1", name: "Rex" }] }, // inline records
    users: { path: "/users", mock: "users-mock" }, // named dataset, loaded on first call
    products: { path: "/products", mock: "products-mock", slice: 50 }, // cap the getAll list
    comments: { path: "/comments", mock: "comments-mock", paginationConfig: "page" },
    payments: { path: "/payments" }, // real network
  },
});

const { data, total } = await api.comments.getAll({ query: { page: 1, pageSize: 10 } });
```

`apixa/mocking` is dataset infrastructure, not a second way to define APIs: the catalog and lazy
`loadDataset`, typed data (`import { users, type User } from "apixa/mocking/datasets"`), `register`,
and Node dataset utilities. The standalone `defineMockApi()` was removed in v3
([migration](./docs/guides/humans/migrations/v2-to-v3.md#definemockapi-removed)).

See [`datasets/`](./datasets/) and [`packages/mocking`](./packages/mocking).

See [`templates/`](./templates/README.md) for template status (postponed until Apixa reaches a stable API) and [`tests/fixtures/browser-next`](./tests/fixtures/browser-next) for the internal Next.js App Router verification fixture. Local manual-testing apps live under `manual-testing/` (gitignored). Verification scripts: [`scripts/README.md`](./scripts/README.md).

## Vision

Apixa is being designed around a small, extensible core that can grow into a broader API development ecosystem.

**Implemented:** the v0.1.0–v0.11.0 foundation; the v1.0.0–v2.0.0 release line (`apixa@2.0.0`
published on npm with single-package distribution, `apixa/react`, full file uploads/downloads,
transfer progress/streaming, file validation, mock storage, framework files, advanced transfers,
security hardening, and the Laravel playground); and the **v3.0.0** Core architecture overhaul
(13 consolidated builtins, positional `update(id, body, options?)` / `patch(id, body, options?)`,
Standard Schema V1 `schema` and optional `apixa/validation`, `emptyResponse`, unified `middleware`
with logical and attempt hooks, `timeout: { total, perAttempt }`, strict `getMany` batch identity
verification and local `sortBy`, expanded `count()` normalization, explicit `query` & `response`
pipelines, `source` preservation, safe bounded `transforms`, `paginationConfig` + per-operation
`pagination` with live/mock parity, and strict client-side `slice`). Detailed status and sign-offs:
[versions/README.md](./versions/README.md).

**Planned later (not implemented):**

- `crud<>()` preset.
- Live filtering, sorting, and search query conventions beyond the current opt-in pagination envelope.
- Online dataset catalog (browse/download) — local datasets only today.
- Vue, Angular, or other framework integrations. TanStack Query integration is implemented as `apixa/react`.
- OpenAPI interoperability.
- Browser and server packages; additional transports extracted from Core.
- Ranged/resumable downloads and a storage-provider SDK.

These planned items are not currently implemented.

## Design Philosophy

Apixa Core will provide API definitions, type inference, and request execution without requiring React, TanStack Query, or a particular runtime framework.

Integrations will build on the core rather than become dependencies of it.

API methods are intended to return native promises, allowing them to work naturally with `async`/`await` and libraries such as TanStack Query.

## Project Structure

```text
src/                # the single public `apixa` facade (re-exports only)
packages/
  core/             # API definitions and execution
  mocking/          # Dataset catalog, lazy loaders, `register`, Node dataset utilities
  react/            # Private React integration
  internal/shared/  # Private, never published: framework-neutral integration helpers
datasets/           # Version-controlled JSON fixtures
templates/          # Postponed until stable API (templates/README.md only)
manual-testing/     # Gitignored local manual-testing backends and frontends
scripts/            # Build, verification, and dataset scripts
tests/              # Vitest suite (core, mocking, react, facade, ai), fixtures, and packed consumers
docs/               # Living context, architecture, roadmap, public API, use cases, ADRs
versions/           # Frozen milestone contracts (active: v3.0.0)
.ai/                # Canonical rules, roles, adapters and sync script
.agents/skills/     # Canonical reusable workflows
```

Planned later packages (not created yet): `transport-fetch`, `client`, `server`, `openapi`.

## Virtual mock files

Mocked file uploads use client-scoped in-memory storage by default. Optional disks, safe virtual
paths, naming and lazy dataset fixtures extend that same store; UUID references stay compatible.
See [advanced mock file storage](packages/core/README.md#advanced-mock-file-storage) for the
implemented API, ownership, reset and atomic managed-handler boundaries. No storage driver or
filesystem dependency is required.

## Documentation

| Doc                                                                     | Purpose                                                |
| ----------------------------------------------------------------------- | ------------------------------------------------------ |
| [docs/README.md](./docs/README.md)                                      | Map of living docs, decisions, audits, and guides      |
| [v2-to-v3 Migration Guide](./docs/guides/humans/migrations/v2-to-v3.md) | Breaking changes and new v3.0.0 capabilities           |
| [docs/context.md](./docs/context.md)                                    | Project identity, principles, constraints              |
| [docs/architecture.md](./docs/architecture.md)                          | Core shape and request flow                            |
| [docs/conventions.md](./docs/conventions.md)                            | How we build and document                              |
| [docs/public-api.md](./docs/public-api.md)                              | Export contract for every public entry point           |
| [docs/roadmap.md](./docs/roadmap.md)                                    | Milestones and future phases                           |
| [docs/use-cases.md](./docs/use-cases.md)                                | Manual-testing catalog (all milestones, v0.1.0–v1.8.1) |
| [versions/v3.0.0/](./versions/v3.0.0/)                                  | **Active coding contract** (scope, plan, acceptance)   |
| [.ai/README.md](./.ai/README.md)                                        | AI rule/skill/role layout and provider adapters        |
| [docs/story.md](./docs/story.md)                                        | Dated project log, newest first                        |

## Project Status

The active repository milestone is [v3.0.0](./versions/README.md). See the
[versioning and release policy](./docs/guides/humans/contributing/publish-a-release.md)
for future stable releases.

See [versions/v3.0.0/acceptance-criteria.md](./versions/v3.0.0/acceptance-criteria.md) for the active milestone checklist.

## Author

Created and maintained by **Abdalrahman bani younes** ([a2mby](https://github.com/a2mby)).

## License

Apixa is licensed under the MIT License. See [LICENSE](./LICENSE) for details.

Advanced chunk/session uploads (implemented in v1.7.0, not yet npm-published) are explicit operation strategies through the same Core request
pipeline. Ordinary file uploads/downloads keep their existing zero-config behavior. See the
[advanced transfer guide](packages/core/README.md#advanced-transfers-v170) for typed checkpoints,
server reconciliation, bounded concurrency, controls, presigned security and the SDK-free S3 recipe.

Starter templates under [`templates/`](./templates/README.md) are postponed until Apixa stabilizes; local manual-testing backends and frontends belong in gitignored `manual-testing/`.
