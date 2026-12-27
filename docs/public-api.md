# Public API contract

Export contracts for every publishable entry point. Everything here is **implemented** unless it
says **planned**. Symbol lists live in the entry files; this document fixes which entry owns which
area and what must stay compatible. Checks: `tests/facade/`, `pnpm check:architecture`,
`pnpm verify:consumers`.

## Distribution and private modules

Only `apixa` is published (ESM, Node.js >=22). The current stable release is `apixa@3.0.0`. `packages/core`, `packages/mocking`,
`packages/react` and `packages/internal/shared` are private workspace modules. Their `@apixa/*`
names are for development; the public distribution imports none of those names. The facade in
`src/` only re-exports canonical implementations, compiled together into shared runtime chunks.

## Command line

`apixa` publishes one `bin`, `apixa`, with four commands: `export` (v3.3.0), `validate` and `generate` (v3.7.0) and
`doctor` (v3.9.0). All four are **implemented** and not yet released.

### `apixa export`

```text
apixa export <file> [-o <path|->] [--format json|yaml] [--export <name>] [--overlay <file>] [--accept-wire-hazards]
```

It loads `<file>` (TypeScript through Node's own type stripping, so Node 22.18 or later; JavaScript on any Node), takes
the `defineApi()` client from its default export (otherwise the export named `api`, or `--export <name>`), and writes it as
an OpenAPI 3.1 document: `openapi.json` next to the file by default, `-o <path>` elsewhere, `-o -` to stdout (the status
line and diagnostics go to stderr). `--format yaml`, or a `.yaml` name, needs the optional peer `yaml`. Exit codes: 0 done,
1 the file or the export has an error, 2 the command line is wrong. Run the `apixa` the file imports (`npx apixa` inside the
project): the command reads the client through its own copy of Core, so a global install beside a local one cannot
recognise the client. Relative imports may leave out the `.ts` extension or write `.js` (Node 22.15 or later). Node's type
stripping accepts no enums, namespaces or parameter properties.

A Zod schema with `.meta({ id: "Author" })`, and one that refers to itself, becomes a component of the document. When the request
and the response view of one differ, the request view is `AuthorRequest`. `z.iso.datetime()` accepts only a time that ends in `Z`,
and Python and PHP write `+00:00`. Use `z.iso.datetime({ offset: true })` for such a backend.

What the command cannot know, it does not invent. A definition has no title or version, no licence, no security scheme
and no operation summaries, so without an overlay the document carries the placeholders `API` and `0.0.0` (a warning says
so) and a style linter such as Redocly's recommended ruleset reports a missing `summary` and `security`. Give them in an
overlay file (`--overlay overlay.json`, or `.yaml`):

```json
{
  "info": {
    "title": "Tasks API",
    "version": "1.0.0",
    "license": { "name": "MIT", "identifier": "MIT" }
  },
  "securitySchemes": { "bearer": { "type": "http", "scheme": "bearer" } },
  "security": [{ "bearer": [] }],
  "operations": { "tasks.getAll": { "summary": "List tasks", "status": "200" } }
}
```

Use `"security": []` for an API that has none. With an overlay of this kind the export passes Redocly's default ruleset
with no error and no warning (checked in CI, [v3.4.0](../versions/v3.4.0/)). A builtin whose body or result is only a
TypeScript type (`create`, `update`, `patch`, `createMany`, `deleteMany` without `schema.body`; `count`) is left out of
the document with a warning that names it: declare `schema.body` (or `schema.response`) to include it. A path
parameter of a real API, a server URL on `example.com` and pagination or file uploads are described in
[the exporter's diagnostics](./contracts/diagnostics.md).

### `apixa validate` and `apixa generate`

```text
apixa validate <contract>... [--name <identifier>]
apixa generate <contract> [-o <dir>] [--name <identifier>] [--allow-unbounded] [-b laravel|express|fastapi] [--generator-version <x.y.z>]
```

A contract is OpenAPI 3.1 in the Apixa profile, as `.yaml`, `.yml` or `.json`; the format comes from the extension and is
never guessed from the contents (YAML needs the optional peer `yaml`). `validate` prints each file's diagnostics with their
code and JSON pointer, then `<file>: valid`, and exits 1 when any file has an error. Neither
command follows a reference out of the contract.

`validate` answers one question: does the contract follow the profile? It applies every check `generate` makes before it
runs its tools, with the secure profile (the one without `--allow-unbounded`) and the same client name: from the file name,
or `--name`. A file name that gives no client name (`my-api.yaml`, `class.yaml`) is no error, but collisions with the client's
own names (`StoreApi`, `storeConfig`) are then not checked; pass the `--name` you will generate with. `validate` loads and runs
no generator tool, so a valid contract can still fail to generate: a tool is missing (`APX200`) or does not load
(`APX203`), a tool refuses a schema (`APX201`, `APX202`), the files cannot be written, or the `-b` backend tool fails.

`generate` writes to `<dir>` (default `./generated`, never the contract's own folder):

| File                                                    | What it is                                                                                               |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `<name>.api.ts`                                         | the `defineApi()` client, importing `apixa` only                                                         |
| `<name>.types.ts`, `validators.mjs`, `validators.d.mts` | the contract's types (`openapi-typescript`) and its validators (Ajv standalone code, bundled, no `eval`) |
| `standard-schema-adapter.ts`                            | turns each validator into a Standard Schema; imports nothing                                             |
| `<name>.openapi.json`                                   | the contract without `x-apixa`, other vendor extensions and dialect identifiers, for other tools         |

`<name>` comes from the file name (`store.apixa.yaml` gives `store`) or `--name`. A contract the profile rejects writes
nothing. `generate` needs the optional peers `ajv`, `ajv-formats`, `esbuild`, `openapi-typescript` and `typescript`
(`npm install -D ajv ajv-formats esbuild openapi-typescript typescript@5`); a missing one is named and the command exits 1.
`import "apixa"`, `export` and `validate` load none of them.

**TypeScript versions.** Running `generate` is supported with TypeScript 5 only, because `openapi-typescript` 7 needs it: npm
refuses to install the two with TypeScript 6 or 7, and beside TypeScript 7 `generate` stops with `APX203`. Everything else
works in a TypeScript 7 project: `import "apixa"`, `validate`, and the generated client, which compiles with TypeScript 5.5
or later, 7 included. In such a project, install `apixa`, the packages above and `typescript@5` in a separate folder, run
`generate` there and write the client into the project with `-o`.

A contract name that is not a TypeScript identifier is changed in the client only: `list-users` becomes `list_users`, `class`
becomes `class_`. The wire keeps the contract's names, and `<name>.api.ts` then also exports `<name>Names`, which maps each
changed name to the original. Two names that become one are an error.

`-b <backend>` also generates a backend from `<name>.openapi.json` into `<dir>/<backend>/`. Apixa writes no backend code
itself: it runs OpenAPI Generator, which the user installs
(`npm install -g @openapitools/openapi-generator-cli`, Java 11 or later), and keeps what that tool writes.

| `-b`      | OpenAPI Generator       | Status in OpenAPI Generator 7.28.0         |
| --------- | ----------------------- | ------------------------------------------ |
| `laravel` | `php-laravel`           | stable                                     |
| `express` | `nodejs-express-server` | beta: the command prints a one-line notice |
| `fastapi` | `python-fastapi`        | beta: the command prints a one-line notice |

**What a backend generator cannot read.** `apixa export` writes `2XX` when an operation has no exact status, and the Laravel and
FastAPI generators write a range into code that does not parse. The Laravel generator also writes a class twice into a return
type when two statuses have the same body, which PHP refuses. In these cases the command writes a second document for that
backend, `<name>.<backend>.openapi.json`, where a range is its first status (`2XX` becomes `200`) and, for Laravel, a repeated
body is kept for the first status only. It lists what it changed; the contract and the client stay as they are.
To choose the statuses, give them in the export overlay:
`"operations": { "users.create": { "status": "201" } }`.

**What a generated server needs before it runs.** The code parses, but the generators' own defects keep it from following the
contract. The command prints these steps after it writes the files; Apixa does not edit another tool's output.

| `-b`      | Do this first                                                                                                                                                                                                                                    |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `express` | `npm install express-openapi-validator@5`, because version 4 reads only OpenAPI 3.0. In `controllers/Controller.js` write `if (request.openapi.schema.requestBody)`, without `!== null`                                                          |
| `fastapi` | Start it with `uvicorn openapi_server.main:app --loop asyncio`. Return `JSONResponse(jsonable_encoder(model.to_dict()))`, because a returned model sends an absent optional field as `null`                                                      |
| `laravel` | Remove `(renameWith: Cases::snake_case)` from the files in `Model`, because it sends `createdAt` as `created_at`. Read an enum query parameter from `$request->query()`. Validate the body yourself, because an invalid one is answered with 500 |

For FastAPI the command also leaves the pattern off a date, because the generated model applies it to the parsed date and fails.

The generator version is pinned to 7.28.0 and set with `openapi-generator-cli version-manager set` before every run;
`--generator-version x.y.z` overrides it for one run (an exact version only). `-b django` and any other name exit 2 with the
supported list: OpenAPI Generator has no Django server generator. The interoperability gate G-4 generates and checks the
Express and FastAPI projects (`node --check`, `python -m compileall`) beside the Laravel one. It then starts the Express and the
FastAPI server with the steps above and calls both with one unchanged Apixa client. Laravel is checked for syntax only.

Setting the pin makes OpenAPI Generator's npm wrapper write `openapitools.json` in the current directory; commit it or
ignore it. `-b` starts `openapi-generator-cli` directly, without a shell, so on Windows, where npm installs it as a `.cmd`
shim that Node does not start without a shell, it reports that the program could not be run: use WSL there. The client
itself (`generate` without `-b`) works on every platform.

Exit codes for these commands: 0 done, 1 the contract or a tool failed, 2 the command line is wrong.

### `apixa doctor`

```text
apixa doctor [directory]
```

It checks a project that uses Apixa (default: the current directory). It reads files and runs none of them. It needs the
optional peer `typescript` (5 or 6) beside `apixa` for the checks marked with a star.

| Check                                                                                         | Result  |
| --------------------------------------------------------------------------------------------- | ------- |
| `strict` or `strictNullChecks` is off \*: inference of `apixa` is wrong without it            | error   |
| An installed `react`, `@tanstack/react-query`, `zod` or other peer has an unsupported version | error   |
| Hooks of a client that sends a token have no `scope`, and no provider has an `identity` \*    | warning |

It cannot see a key or a scope that is computed at runtime. Exit codes: 0 no error, 1 at least one error, 2 the command line
is wrong.

### What is not public

The commands are not a library export: none is importable from `apixa`, and there is no programmatic
`generateClient`. The external PHP and Python client generators stay internal. All gates (G-1 to G-6) of the
[Phase 3 plan](./contracts/phase-3-plan.md) are met; the owner approved this public API and the packaging on 2026-12-24. The
commands are not released yet.

### Checking a backend: `apixa/contract`

`verifyContract(api)` runs `getBy`, `findFirst` and `getMany` of every resource against the real backend and reports the ones
whose filter the backend ignores. A server that drops an unknown query parameter answers `200` with its first record, so no
single response shows it. It sends reads only, with the client's own configuration, and needs two records per resource.

```ts
import { defineApi } from "apixa";
import { verifyContract } from "apixa/contract";

const api = defineApi({
  baseURL: "https://staging.example.com",
  resources: { users: { path: "/users" } },
});

const { ok, checks } = await verifyContract(api, { resources: { users: { field: "email" } } });
if (!ok) console.table(checks); // resource, operation, status, message
```

`status` is `ok`, `ignored`, `failed` or `skipped` (a mocked resource, no `getAll`, or fewer than two different records). Pass
`params` or `query` per resource when its requests need them, or `false` to leave a resource out.

### A smaller client: `apixa/lite`

`defineApi` of `apixa/lite` has the types, the engine and the errors of `apixa`, without mocks, advanced transfers, file rules
and pagination presets. `withPlugins()` adds back what an application uses:

```ts
import { withPlugins } from "apixa/lite";
import { mock } from "apixa/plugins/mock";
import { strapi } from "apixa/plugins/presets/strapi";

const defineApi = withPlugins(mock, strapi);
```

An option whose plugin is missing is a `ConfigError` that names the plugin, when the client is built. `apixa/plugins/transfers`
holds the `transfer` option and the file rules (`fileLimits`, and limits in `fileFields`). The `laravel` preset needs `apixa`.
Measured with one `getAll`, minified and gzipped: 39.7 KB for `apixa/lite` and 55.9 KB for `apixa`. Both share one set of
classes, so `instanceof HttpError` works across them.

## Entry points

| Import path                                                                                        | Exposes                                                                                                                                      | Loads React/TanStack? | Side effect |
| -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ----------- |
| `apixa`                                                                                            | Curated: `defineApi`, `defineApis`, errors, transport, retry and transform helpers, operation metadata, essential types                      | no                    | none        |
| `apixa/core`                                                                                       | Everything `@apixa/core` exports                                                                                                             | no                    | none        |
| `apixa/lite`                                                                                       | `defineApi` without the optional capabilities, `withPlugins`, type `ApixaPlugin`                                                             | no                    | none        |
| `apixa/plugins/mock`                                                                               | `mock` for `withPlugins`, `mockFiles`, `resetMock`                                                                                           | no                    | none        |
| `apixa/plugins/transfers`                                                                          | `transfers` for `withPlugins`: advanced transfers and file rules                                                                             | no                    | none        |
| `apixa/plugins/presets/strapi`                                                                     | `strapi` for `withPlugins`                                                                                                                   | no                    | none        |
| `apixa/mocking`                                                                                    | Everything `@apixa/mocking` exports                                                                                                          | no                    | none        |
| `apixa/mocking/register`                                                                           | Lets `mock: "<dataset-id>"` load named datasets                                                                                              | no                    | **yes**     |
| `apixa/mocking/datasets` (+ `/users`, `/products`, `/companies`, `/orders`, `/posts`, `/comments`) | Typed records and `loadDataset`; each module on its own                                                                                      | no                    | none        |
| `apixa/mocking/node`                                                                               | Filesystem dataset loaders (`node:fs`)                                                                                                       | no                    | none        |
| `apixa/validation`                                                                                 | Zod-friendly `defineApi` (plain-object shapes become `z.object`) and `z`. Needs the optional peer `zod` (`^4`); only this entry loads it     | no                    | none        |
| `apixa/contract`                                                                                   | `verifyContract` and its types                                                                                                               | no                    | none        |
| `apixa/react`                                                                                      | `ApixaProvider`, `QueryClient`, `ApixaHydrationBoundary`, `useResource`, `useResourceQuery`, `useResourceMutation` and types. `"use client"` | yes                   | none        |
| `apixa/react/advanced`                                                                             | `QueryClient`, `dehydrate`, prefetch helpers, controllers, query options, optimistic layers. Server-safe: never reaches `react`              | TanStack only         | none        |

All public subpaths share the same Core implementation and types. React and advanced share
one QueryClient, mutation store and optimistic layer. No separately installed implementation
package is needed. Declarations preserve canonical modules using relative paths under `dist/types`.

Removed: `apixa/tanstack-query` and `apixa/tanstack-query/advanced` (they existed only in the
unpublished root manifest). `@apixa/tanstack-query` was never published to npm.

### Curated root

Value exports are the names in [`tests/facade/curated-root-exports.json`](../tests/facade/curated-root-exports.json).
That file is the list shared by the unit test and the packed-consumer check. Types are listed in
`src/index.ts`.

`MockStore`, `resetMock`, `registerMockDatasetLoader`, `createIdempotencyKey`, `expandOperations`,
the dataset helpers, and the React hooks are not in that list. They live under their specialized subpaths.

## Install matrix

| Goal             | Install                                   |
| ---------------- | ----------------------------------------- |
| Core and Mocking | `npm install apixa`                       |
| React            | `npm install apixa @tanstack/react-query` |

Core-only consumers need only `npm install apixa`. `apixa/react` requires React (`^18.0.0 || ^19.0.0`,
already present in a React app) and TanStack Query (`^5.90.1`) to be installed **in the consuming
application**; both stay optional peers, so root/Core/Mocking work without them and npm does not
install them automatically. Importing a React entry without its peers produces a native
module-not-found error. Without TanStack Query the three hooks' results are typed
`ApixaMissingPeer_Install_tanstack_react_query` (a compile error on first use that names the fix),
never `any`; see the troubleshooting note in the root README. Future framework integrations will
use their own subpaths and declare their own optional peers; Vue and Angular are not implemented.

## Runtime support

Verified by `pnpm verify` (CI: Node 22 and 24): Node.js 22 and 24; Chromium (a real browser, against
the Next.js SSR example in production and development mode); Cloudflare Workers (the `workerd`
runtime, no `nodejs_compat`) and the Vercel Edge Runtime (`edge-runtime`) running the packed
facade (`apixa`, mocking with inline records and named datasets through `defineApi`, the fetch
transport, `apixa/react/advanced`); React 18 and 19; Vite 6; Next.js 15 (App Router, Server
Component prefetch, `ApixaHydrationBoundary`). `apixa/mocking/node` is Node-only by design.
Not verified: Deno, Bun, React Native, or platform-hosted Workers/Edge deployments (the runtimes
above are the platforms' own engines, not deployed services).

## Compatibility rules

- Do not remove or rename an existing import path without recording its compatibility impact here
  and in `docs/story.md`.
- Facade files only re-export. `apixa/react` lists names explicitly (a client boundary may not use
  `export *`); `pnpm check:architecture` keeps it equal to `@apixa/react`'s export list.
- Hook signatures, error text and declaration shapes of public symbols stay stable. User-facing
  messages recommend only `apixa/...`.
- No private specifier (`@apixa/*`) may appear in published JavaScript or declarations.
- `apixa` and `apixa/core` work with neither React nor TanStack Query installed.

## Compatibility notes for this release

- The unpublished four-package RC plan is superseded by [ADR 005](./decisions/005-single-package-distribution.md).
  `@apixa/core`, `@apixa/mocking` and `@apixa/react` are now private development modules, not
  supported npm installation paths. Every existing `apixa` subpath and its exported symbols stay unchanged.
- `QueryClient` extends TanStack's. Native TanStack providers remain compatible; `ApixaProvider` is optional.
- The registration and Node-loader errors now recommend only the public `apixa/mocking/*` paths.
  Error codes and execution behavior are unchanged.
- The export snapshot retains the 13 private module entries as compatibility references alongside
  the 14 public entries. No symbol list changed in this migration.
- The unscoped `apixa` package belongs to the project maintainer. No npm organization scope is needed.

## v3.10.0 behavior notes (one set of defaults; no new exports)

Not released. These differ from the published `3.0.0`; [the guide](./guides/migrations/from-3.0.0.md) says what to do about each.

- There is no `edition` option and no `edition` in `describeApi()`. Both existed only in the repository.
- `HttpError.bodyIssues` holds the issues of an error body that fails `schema.error`. The `SchemaValidationError` with phase `error` is gone.
- `createResourceKeys` (`apixa/react/advanced`) requires `resource`, and each query key holds the resource after `queryKey`.
- A custom `DELETE` has no body without `hasBody: true`. `getById`, `update`, `patch` and `delete` with a path without a parameter take
  their declared arguments. Body types derived from an entity leave out what the path carries.
- `getBy()` and `findFirst()` refuse a row that does not match; `verify: false` turns that off for an operation.
- JSON and text responses are limited to 10 MB unless `maxResponseSize` says otherwise. No content is `undefined`.
- Core does not retry a hook's call while TanStack Query does. A token refresh after a `401` is no retry and still happens.
- `apixa doctor` no longer looks for a `queryKey` that two resources share: their entries are separate.

## v3.6.0 behavior notes (errors and retry; one new method, no new exports)

Implemented in step 1 of [v3.6.0](../versions/v3.6.0/).

- Retry: a failed response is retried or not by its status and the retry policy alone. A body that
  fails `schema.error` no longer stops a retry. (Its class changed in v3.10.0, see above.)
- `ApiError.toJSON()` returns the fields that hold a value plus `message`. `request`, `response` and
  transfer checkpoints are never included; `cause` is reduced to `{ name, message }`.
- `advancedTransfer`, `transfer` and `cause` are present on an error only when set.
- `NetworkError.message` from an operation: `resource.operation: network request failed (attempt n/m):
<reason>`. The URL is not part of it.

## v3.6.0 step 2 (development warnings and `strict: false`; no new exports)

- Warnings use `console.warn` once per cause, only when `process.env.NODE_ENV` exists and is not
  `"production"`. There is no option to route or silence them.
- Core warns when `exists` sets its own `path` and that path has no `:id`. (Until v3.10.0 also for `update`, `patch`, `getById` and
  `delete`, which now take their declared arguments.)
- `apixa/react` warns when two clients have a resource of the same name and path under one `queryKey` (and
  `scope`) in the query options, hooks and prefetch helpers. Since v3.10.0 different resources never collide.
- Types: without `strictNullChecks` a plain `getAll()` is an array and a configured pagination keeps its
  page type. The packed-consumer check compiles a `strict: false` project for this.

## v3.6.0 step 3 (types and validation; no new exports)

- `TransferObserver` is `(event: TransferEvent) => unknown`.
- `defineApis(configs, options)` types `options` as `Options | ApisCollectionOptions`, so inline
  `settings.middleware` hooks get their parameter types; `validation.strict` is read as before.
- `ConfigTypeError<M>` is `{ [`apixa config error: ${M}`]: M } & { "apixa config error": M }`.
- Omitted `query`: validated as given, then as `{}` when the schema rejects `undefined`; the issues of
  the second attempt are reported when both fail.

## v1.8.0 behavior notes (hardening; one optional option, no new exports)

No symbol or import path changed; the generated export snapshot is unchanged. One optional property was added
(`redirectOrigins`, below). Corrections in
`apixa/core` advanced transfers and mock storage:

- `TransferControl.abort()` while a completion is in flight no longer races it: it waits for the completion to settle and
  rejects with a `ConfigError` ("The upload already finished; there is no active remote upload session."); the transfer
  itself settles with its own outcome. Previously the remote session could be aborted after the backend had completed it.
- With `concurrency > 1`, a part acknowledgment that arrives while another part is renewing and reconciling is kept
  (previously the transfer could fail with "Upload is missing required part acknowledgments.").
- Checkpoint bookkeeping is constant per acknowledgment. Checkpoint snapshots are now frozen with a shared, frozen
  `source.manifest` array and frozen `parts` entries (same shape and values); the 4 MiB serialized cap is unchanged.
- `MockFileStorage.put` checks virtual-path collisions without allocating per entry (same results, about 10x faster).
- **Secure redirects (breaking security correction, owner-approved).** The built-in fetch transport no longer lets the
  runtime follow redirects of ordinary requests (which forwards custom headers such as `X-Api-Key` to the target).
  It inspects every hop: same-origin hops are followed unchanged; a cross-origin hop fails with `SecurityError` before
  the destination is contacted; an origin listed in the new optional `redirectOrigins` (operation config and
  `ctx.request` option; also `TransportRequest.redirectOrigins`) is followed with no headers, cookies, credentials or
  body, `GET`/`HEAD` only. Browsers hide redirect destinations, so any redirect fails closed there. Presigned steps are
  unchanged. **Migration:** an API that redirected to another origin must list that origin or return the URL in a JSON
  body and use a `presigned` descriptor. This is the only public type addition in v1.8.0 (one optional property); no
  export was added or removed.

## v3.0.0 breaking removal: `defineMockApi`

**Intentional, breaking, no deprecation period.** The standalone mock-client API is removed from the
v3 line. `defineApi()` with an inline `mock` (inline records, a provider, or a named dataset) is the
single documented way to define a resource; `@apixa/mocking` now provides dataset infrastructure, not a
second API-definition system. Rationale: [ADR 003 amendment](./decisions/003-client-scoped-mocking-in-core.md#amendment-v300-definemockapi-removed)
and [story.md](./story.md). Migration recipe: [v2 to v3](./guides/migrations/v2-to-v3.md#definemockapi-removed).

Removed values: `defineMockApi` (root `apixa` and `apixa/mocking`); `MockApiError`, `InvalidSliceError`
(root and `apixa/mocking`); `MockingErrors` (`apixa/mocking`).

Removed types (root `apixa` and/or `apixa/mocking`): `MockApi`, `MockApiConfig`, `MockApiConfigInput`, `MockApiResourceInput`, `MockResourceConfig`, `MockResource`, `MockOperationContext`, `MockOperationFn`, `MockOperationValue`, `MockResourceDefaults`, `MockApiErrorCode`, `MockSlice`, `Page`, `CursorPage`, `OffsetPage`, `PaginationConfig`, `PageParams` and `ResourceInput`.

Replacements: errors are Core's `MockError` (narrow with `isMockError`; codes `MOCK_NOT_FOUND`,
`MOCK_DUPLICATE_ID`, `MOCK_INVALID_INPUT`, `MOCK_UNSUPPORTED`, `MOCK_LOAD`); an invalid `slice` is a
`ConfigError` raised when the client is built; the page contracts are Core's `PageResult` /
`PaginatedResult` and `ResourcePagination`; custom mock behavior is a declarative operation's `mock`
handler (`OperationMockHandler`).

Unchanged (kept intentionally): every `apixa/mocking/*` subpath (`apixa/mocking`, `/register`,
`/datasets`, `/datasets/<name>`, `/node`); `loadDataset`, `listDatasetIds` and the dataset types;
`mockFiles`, `mockFileFixture`, `mockFixtureRef`, `MockFileStorage` and the storage types;
`MockError`, `isMockError`; and Core's inline mock features (`mock`, `paginationConfig` /
`pagination`, `slice`, `seed`, `fixtures`, `storage`, custom operation `mock` handlers).

Consequences for checks: `tests/facade/curated-root-exports.json` and the export snapshot follow this
removal and must not list the symbols above. `tests/facade/retired-api.test.ts` (runtime, every entry)
and `pnpm check:api` (built declarations, its `RETIRED` list) fail if a removed symbol is exported again.
Earlier sections of this file (and `docs/story.md`) that
mention `defineMockApi` are historical records and are kept as written.

## ADR-006 & ADR-007 changes (schemas, flat `ApiState`, and unified v3 API contract)

- Added: operation option `schema: { body?, query?, response? }` (Standard Schema V1) and `emptyResponse`
  (`import { emptyResponse } from "apixa"` for `Promise<void>` empty-response operations);
  `SchemaValidationError` (root and `apixa/core`, `code: "VALIDATION_ERROR"`, `phase: "body" | "query" | "response"`);
  types `StandardSchemaV1`, `StandardSchemaIssue`, `InferSchemaInput`, `InferSchemaOutput`, `OperationSchema`,
  `SchemaPhase`, `EmptyResponseSchema`, `BatchResponse`, `SkippedBatchResponse`, `GetManyOptions`, `GetManySort`,
  `RetryBackoff`, `RetryJitter`, `TimeoutOption`, `ResolvedTimeout`, `AttemptMiddleware`, `AttemptContext`,
  `AttemptResponseMiddleware`, `AttemptResponseContext`; `prepareOperationQuery`,
  `isStandardSchema`, `isEmptyResponseSchema`, `StructuralApiInput`, `HandlerCapture`, `HandlerOverlay` (`apixa/core`);
  the `apixa/validation` subpath (`defineApi`, `z`).
- **Breaking:** removed types `ResourceState`, `OperationState`, `ResourceTypeOnlyKey`,
  `OperationTypeOnlyKey`, `QueryOf`. `ApiState` entries are entities
  (`interface ApiState { products: Product }`); the old `{ entity, list, query, operations }` wrapper is
  a type error with a migration message. Migration: [schemas guide](./guides/features/schemas.md) and
  [ADR-007](./decisions/ADR-007-apixa-v3-unified-api-contract.md).

## v3.0.0-rc.0 changes (Core overhaul; first v3 prerelease, part of stable 3.0.0)

Coordinated breaking v3 release candidate consolidating operation selection, typed signatures,
query/body serialization, response processing, transforms, middleware and per-operation pagination:

- **Facade & Core surface**: Added `ResponseShapeError` and `emptyResponse` to root and Core exports alongside
  `QueryOptions`, `ResponseOptions`, `ResponseHookContext`, `MiddlewareOptions`, `MiddlewareHooks`,
  `AttemptMiddleware`, `AttemptContext`, `AttemptResponseMiddleware`, `AttemptResponseContext`,
  `TimeoutOption`, `ResolvedTimeout`, `RetryBackoff`, `RetryJitter`,
  `BatchResponse`, `SkippedBatchResponse`, `GetManyOptions`, `GetManySort`, `SchemaPhase`,
  `PaginationQueryOf`, `PaginatedListOf`, `OperationPreset`, `OperationSelection`, `OperationsBag`,
  `QueryArrayFormat`, `TransformsConfig`, `KeyTransformConfig`, `ResourcePagination`,
  `PaginationPreset`, `LaravelPagination`, `LaravelPaginatorPagination`, `LaravelCursorPagination`,
  `StrapiPagination`, `PayloadPagination`, `NestjsPagination`, `PaginationFields`,
  `PaginationParams`, `PaginationStrategy`, `PageResult`, `OpenPageResult`, `CursorResult`,
  `OffsetResult`, `OpenOffsetResult`, `PaginatedResult`, `LogicalPaginationInput`,
  `PaginationRequestParts`, `PaginationResponseContext`, `PaginationNavigation`,
  `PaginationNavOptions`, `ResolvedPagination`, `PaginationMode`, `LayerOptions`,
  `ApiState`, `ApiStateOf`, `OperationKindsOf`, `BuiltinOpName`,
  `ExtendedBuiltinOpName`, and `AllBuiltinOpName`.
- **13 built-in operations**: Removed `getBySlug`, `upsert`, and `search` from the default builtin set
  (and `OPERATION_METADATA`); kept `getAll`, `getById`, `getMany`, `getBy`, `findFirst`, `count`,
  `exists` (7 reads) and `create`, `update`, `patch`, `delete`, `createMany`, `deleteMany` (6 writes).
  Removed deprecated `bulkCreate` / `bulkDelete` / `createBulk` / `deleteBulk` aliases.
- **Operation calls & definitions**: Standardized positional `update(id, body, options?)` and
  `patch(id, body, options?)`, resource/call `{ params }` for path parameters, declarative
  custom operations (`hasBody: false` reads take `(options?)`, body writes take `(body?, options?)`),
  and HTTP-method-derived `kind` for declarative operations. Per-call `RequestOptions` excludes
  definition-only `responseType` and `redirectOrigins`, and per-call `maxResponseSize` may only
  tighten an operation's limit.
- **Unified middleware**: Replaced `requestMiddleware` / `responseMiddleware` arrays with unified
  `middleware: MiddlewareHooks` (`{ onRequest?, onAttempt?, onAttemptResponse?, onResponse?, onError? }` arrays composed root →
  resource → operation), where `onRequest` sees `request.query` already key-transformed before final
  URL/query serialization and body transforms, `onAttempt` and `onAttemptResponse` run per live HTTP
  attempt (with bounded `retry()`), `onResponse` runs after `response` processing (`unwrap`,
  transforms, `parse`, shaping, `validate`) and before `schema.response` and final structural/pagination
  checks with `source` intact, and hooks accept `(request)` / `(response)` / `(error, { request, replay })`.
- **Pagination architecture** (root export): `nextPageInput`, `previousPageInput`, `paginationContextKey`;
  (the adapter-only `Page` / `CursorPage` / `OffsetPage` types noted here when this was written were
  removed with `defineMockApi`; see [v3.0.0 breaking removal](#v300-breaking-removal-definemockapi)).
  Resource definitions use `paginationConfig` exclusively
  (resource `pagination` is rejected with `ConfigError`); operation definitions use `pagination`; call
  options accept `options.pagination` or `options.query`. `PageResult` is now the page contract (the former
  page/cursor union is `PaginatedResult`). Pagination error text now names `"offset"`.
  See the [pagination guide](./guides/features/pagination.md).
- **Serialization, responses & pagination**: Added client-wide `query` (`nulls`, `emptyArrays`,
  `booleans`) alongside `queryArrayFormat` and `querySerializer`, strict JSON/explicit `responseType`,
  `response` (`unwrap`, `parse`, `validate`, `source`), bounded/excluded `transforms` (`TransformError`
  on cycle/depth/collision), and `pagination` (`true`, `"page"`, `"cursor"`, preset shorthands, or
  mapping objects) inherited by `getAll` (`false` opts out) and opt-in per operation on `getMany`
  and declarative custom operations with full envelope validation and live/mock parity.
  `slice` now uses native array semantics and rejects configuration alongside `pagination`.
- Validation counts each occurrence of a shared object (a plain object reachable twice is serialized twice, so its files
  count twice); previously the second occurrence was skipped, which under-counted `maxFiles` / `maxTotalSize`.
- `loadDataset(id, { basePath })` (`apixa/mocking/node`) no longer resolves an `id` that points outside the datasets root.
- Documented, not changed: `session.id` from a checkpoint is passed to protocol steps verbatim (encode it; validate it on
  the backend); `concurrency` has no ceiling (author-defined); `maxResponseSize` is opt-in; a stream in the TanStack cache is
  consumer-owned; mutation variables (including `File`s) stay in the mutation cache for `gcTime`.

## v1.6.0 behavior notes (framework integration; no new exports)

No symbol or import path changed. Three corrections in `apixa/react` and `apixa/react/advanced`:

- A `File`, `Blob`, `ArrayBuffer`, `FormData` or `ReadableStream` in the arguments of a generated query identity throws
  a clear error (it would hash as `{}` and share one cache entry); use a mutation, or an explicit `keyParts` identity.
- For reads, a caller's `signal` in the call options is combined with TanStack's query signal (aborting either cancels);
  it used to be replaced by TanStack's signal.
- `dehydrate` omits queries whose data is a `Blob`, `File`, `ArrayBuffer` or `ReadableStream`; a `shouldDehydrateQuery`
  option still applies (both must agree).

## v1.4.0 additions (file validation and safety)

New in `apixa` (root) and `apixa/core`; nothing existing changed.

- Types: `FileRules`, `FileLimits`, `FileViolation`, `FileViolationCode`. `FileFieldOptions` now extends
  `FileRules` (additive).
- Config: rules on `fileFields` options; resource and operation `fileLimits`; operation `fileFields`
  (rule overrides), `maxResponseSize`, `responseAccept`; per-call and `ctx.request` `maxResponseSize`;
  optional `TransportRequest.limits`.
- Errors: `ValidationError.violations` (empty for the existing path-parameter errors); file failures use
  `code: "VALIDATION"`, `retryable: false`.
- Behavior: nothing happens unless configured. A rejected request makes no network call and no mock write.
  `maxResponseSize` is not part of query keys. The validator's `maxSize`-style option names are now valid
  `fileFields` options (they were rejected as unknown before).
- Not included: content sniffing, per-call bypass, new hooks, new packages.

## v1.3.0 additions (transfer progress and streaming)

New in `apixa` (root) and `apixa/core`; nothing existing changed.

- Values: `detectTransferSupport` (feature probes only).
- Types: `TransferEvent`, `TransferObserver`, `TransferDirection`, `TransferPhase`, `TransferSupport`,
  `TransportTransferEvent`.
- Config: `onTransfer` on per-call `RequestOptions`, declarative operations and `ctx.request({ ... })`;
  optional `TransportRequest.onTransfer` for transports; optional `ApiError.transfer`.
- Behavior: without `onTransfer` nothing is wrapped. A `responseType: "stream"` result now keeps the
  call's signal and timeout until it is consumed (previously they were released when the Promise
  resolved). `ReadableStream` request bodies are sent with `duplex: "half"` (previously rejected by
  fetch). Inline callbacks in call options are now contextually typed (`getById("1", { onTransfer: (e) => ... })`).
- Not part of query keys in `useResourceQuery` / `useResource`.

## v1.2.0 additions (downloads and binary responses)

New in `apixa` (root) and `apixa/core`; nothing existing changed.

- Values: `parseContentDisposition` (pure, never throws).
- Types: `ContentDisposition` (root, `/core`); `MockFilesHandle` (`/core`, the type of the new `files`
  property of the `mock` handler context).
- Config: declarative operation `responseType` (`"json" | "text" | "blob" | "arrayBuffer" | "stream"`);
  a literal value types the result. Per-call `responseType` and `ctx.request({ responseType })` are typed
  too (previously untyped).
- Behavior, only for explicit non-JSON modes: a 204/205 returns `""` / empty `Blob` / empty
  `ArrayBuffer` instead of `null`; an error response is parsed by content type instead of read as the
  requested binary type; an unknown `responseType` throws `ConfigError` instead of acting as JSON; binary
  results skip key transforms and JSON shaping. JSON behavior is unchanged.
- Mocks: handlers receive `files`; mocked results are coerced to `responseType` with content headers;
  mocked `stream` is `MOCK_UNSUPPORTED`.

## v1.1.0 additions (file handling)

New in `apixa` (root), `apixa/core` and `apixa/mocking` where noted; nothing existing changed.

- Values: `SerializationError`, `mockFiles` (root, `/core`, and `mockFiles` also `/mocking`);
  `MockFileStorage`, `isMockFileRef` (`/core`, `/mocking`).
- Types: `FileFieldsConfig`, `FileFieldOptions`, `MultipartOptions`, `DataFormat`, `MockFileMeta`,
  `MockStoredFile` (root, `/core`; the mock types also `/mocking`).
- Config: resource `fileFields` and `multipart`; operation `dataFormat` and `multipart`;
  `ctx.request({ dataFormat })`. New error code `SERIALIZATION`.
- Behavior: a body containing `File` / `Blob` now becomes multipart instead of `{}`-corrupted JSON;
  a caller-built `FormData` is sent without `Content-Type` so the boundary is generated. Bodies
  without binary values are encoded exactly as before. Mocked writes carrying binary values store
  them in the client's file store.

## v1.5.0 additions (advanced mock file storage)

Additions belong to `apixa/core` and `apixa/mocking`; the curated root exports are unchanged.

- Values: `mockFileFixture(content, { name, type?, lastModified? })`, `mockFixtureRef(key)`.
- Types: `MockFileFixture`, `MockFileFixtures`, `MockFixtureRef`, `MockStorageOptions`, `MockFileFilter`.
- `MockFileStorage` accepts optional storage defaults; `put` accepts optional disk/directory/naming/
  ID generation and explicit name/lastModified metadata. Existing calls remain valid. `list` and
  `MockFilesHandle.list` add `disk` and segment-aware `path` filters.
- Existing `MockFileMeta` gains optional `disk`, `path`, `originalName` fields. Every normalized entry
  includes disk/path. UUID refs and all previous metadata/retrieval methods remain compatible.
- Resource `mock: { data, idKey?, seed?, storage?, fixtures? }` supports strict explicit fixture
  resolution. Reads infer ordinary strings; builtin File/Blob write signatures remain unchanged.
- _(Historical, v1.5.0; `defineMockApi` was removed in v3, see
  [v3.0.0 breaking removal](#v300-breaking-removal-definemockapi).)_ `defineMockApi` resources
  accepted `storage`, `fixtures`, `fileFields`, `fileLimits`; the same settings are available on
  `defineApi()` resources (`fixtures` and `storage` inside the `mock` object).
- Managed handler writes are transactional, including mock handler writes; throw, abort,
  timeout and reset before commit discard changes. Completed handler handles reject late writes.
  This intentionally strengthens earlier immediate-write semantics. External user effects and
  post-commit response middleware remain outside rollback. Shared refs survive automatic cleanup
  until their final managed owner/pin is removed. Explicit delete/clear remain destructive.
- Engine coordination members on the existing `MockStore` are marked `@internal`; they are used by
  the client engine and are not a supported public transaction product. No driver API is exported.

See [Core usage](../packages/core/README.md#advanced-mock-file-storage) and the
[architecture lifecycle contract](./architecture.md).

## v1.7.0 additions (advanced transfers; implemented, not npm-published)

Additions are specialized to `apixa/core`; curated root values and all import paths stay unchanged.

- Value: `createTransferControl` (caller-owned input with pause/resume/cancel/remote-abort methods).
- Types: `AdvancedTransferConfig`, `AdvancedTransferOptions`, `AdvancedTransferFailure`,
  `TransferProtocol`, `TransferStepContext`, `TransferCheckpoint`, `TransferPart`, `TransferPartAck`,
  `TransferSnapshot`, `TransferControl`, `TransferSessionState`, `PresignedPolicy`, `PresignedRequest`.
- Optional operation `transfer` and `presigned`; function operation `presigned`; call-option
  `transfer`/`presigned`; `ctx.transfer` and `ctx.request` presigned descriptors. Only protocol
  context requests accept explicit mixed read/write kinds. Ordinary function kinds remain fixed.
- Optional `Transport.capabilities.presigned`, `TransportRequest.security`, `ApiRequest.delegated`,
  `ApiError.advancedTransfer`. Existing custom transports remain valid for ordinary calls; delegated
  requests require capability opt-in and actual credential/redirect enforcement.
- Ordinary file requests, hooks, errors and onTransfer are unchanged. Advanced aggregate events use
  `onSession`. Checkpoint persistence is caller-owned; resume requires server inspection and strong
  chunk-manifest source identity. Checkpoints are never authoritative server state.
- Fix: `ctx.request` now forwards the already-declared maxResponseSize option into its pipeline.
- React query identities exclude transfer controls; new presigned reads require explicit safe
  keyParts so temporary signed destinations cannot enter generated keys. No new React exports.

Implemented configuration, backend obligations, security boundaries and runtime limits are in the
[Core README](../packages/core/README.md#advanced-transfers-v170). No cloud SDK, new public package,
S3 adapter framework or ranged-download API is introduced.
