# Architecture

This document describes the architecture Apixa is building toward, and how the current codebase maps to it.

Apixa Core owns definitions, validation, and one execution lifecycle that ends in either HTTP or
the in-memory mock engine (see [ADR 003](./decisions/003-client-scoped-mocking-in-core.md)).
Mocking owns dataset infrastructure only (lazy dataset records, loaders, `register`, Node utilities); it
defines no resources or clients. `defineApi()` with an inline `mock` is the single API-definition
system, executed by Core's `MockStore`.
React owns the optional React integration with TanStack Query as its engine. The only npm package
is `apixa`; `src/` contains re-export entry points. Core, Mocking, React and shared helpers are
private workspace modules whose canonical source is compiled into this single distribution.
React and TanStack remain optional external peers. Core imports neither.

## High-level shape

```text
defineApi({ baseURL, headers, resources: { … } })   defineApis({ a: {…}, b: {…} })
        │
        ▼
   typed API client
        │
        ├── resource (users, posts, …)
        │       ├── generated operations (getAll, getById, create, …)
        │       └── custom operations (explicit endpoints)
        │
        ▼
   request pipeline
        │
        ├── URL / path / query construction
        ├── headers + body serialization
        ├── Transport.request(...)
        └── parse / errors → Promise<T>
```

```mermaid
flowchart TD
  defineApi[defineApi] --> resources[Resources]
  resources --> generated[Generated operations]
  resources --> custom[Custom operations]
  generated --> pipeline[Request pipeline]
  custom --> pipeline
  pipeline --> transport[Transport]
  transport --> fetchDefault[Fetch default]
  transport --> testTransport[Test transport]
  pipeline --> promise[Promise T]
```

## Design rules

1. **Single source of truth** — resources and operations are defined once.
2. **Type inference first** — argument, body, and response types come from definitions.
3. **Runtime config is authoritative** — resources live under `resources`; generic metadata supplies types only and never creates a resource or operation. Built-in CRUD exists for a resource with `path`; optional `operations` merges overrides; custom/explicit settings win.
4. **Native promises** — no custom Promise wrappers in Core.
5. **Framework-agnostic** — Core must not depend on React, Next.js, or TanStack Query.
6. **Transport-backed** — HTTP runs through a `Transport` interface; Fetch is the default implementation and stays **inside Core** until a package split is justified.
7. **Operations are selected and overridden by name** — the `operations` preset, list and named overrides resolve once at client construction. Each builtin has its own resolved request definition; custom functions use the shared `ctx.request()` pipeline. Runtime config controls the client shape and paths, while generic metadata controls payload types (see [conventions.md](./conventions.md#operation-customization)).

See also:

- [001-framework-agnostic-core.md](./decisions/001-framework-agnostic-core.md)
- [002-transport-abstraction.md](./decisions/002-transport-abstraction.md)
- [003-client-scoped-mocking-in-core.md](./decisions/003-client-scoped-mocking-in-core.md)

## Request flow

`defineApi()` and `defineApis()` share one engine (`api/client.ts`). Construction validates
everything, resolves each operation once (selection, defaults, layers, transforms, retry
policy) and returns a frozen client. It makes no network calls and loads no datasets.

`settings` is not a second resolver. Collection options, the API, and the resource are folded
into the same root → resource → operation layers ([ADR-008](./decisions/008-unified-advanced-settings.md)).
Precedence is Apixa defaults, then `defineApis` options, then the API, then the resource, then
operation fields, then allowed call overrides (`timeout`, `retry`). An operation has no `settings`
object. The same option set twice on one scope throws; a deeper scope may override a shallower one.
`settings.response.parse` infers like `response.parse`. A resource entity schema's output stays the
builtin result when that schema runs. `inspectSettings(resource)` reports the resolved resource view
(string unwrap paths kept, functions as present, headers omitted) and does not add a method to the client.
`describeApi(client)` does the same for the whole definition (paths, operations, schema references) as
frozen plain data, built from the resolved operations and cached per client.

Every call then runs through `request/pipeline.ts`:

1. Use the effective config pre-resolved on the operation. Precedence is root < resource <
   operation < request.
2. Resolve dynamic headers. Static, sync, and async providers run once per logical call and
   merge case-insensitively.
   2a. **Request schemas (ADR-006).** When the operation declares `schema`, `schema.query` runs
   synchronously on the caller's query (SDK pagination controls bypass it) and `schema.body`
   (async allowed) on the body, once per logical call, before pagination composition, middleware,
   file rules and dispatch. Parsed values replace the caller's for every later stage and for an
   error-middleware replay. Failures are `SchemaValidationError` (no dispatch, no mock mutation).
3. Build the initial destination URL and apply `transforms.request` (with optional `exclude` /
   `preserve` / `maxDepth`, plus live pagination: logical `page` / `pageSize` / `cursor` / `offset` values are validated, collision-checked and mapped to backend names, or placed in the body/headers by `buildRequest`) to `request.query`.
4. Run unified `middleware.onRequest` hooks (root → resource → operation, in array order). Request
   middleware sees the transformed `request.query` and the pre-transform `request.body`. After
   hooks run, mutations to `request.url` and `request.query` are synchronized (`request.query` wins
   on key conflicts), checked against wire pagination collisions, re-validated against `schema.query`
   (preserving pagination wire mappings), and re-serialized via `querySerializer` or `buildQueryString`.
5. Apply `transforms.request` to `request.body` (leaving `File` / `Blob` values untouched), run
   opt-in file/body validation (`ValidationError` before dispatch), and serialize the request body.
6. For HTTP only, check the final URL against the API origin after middleware. Any other
   origin is a `SecurityError`, and nothing is sent.
7. Execute. For HTTP, transport attempts run with retry (including `onAttempt` and `onAttemptResponse`
   with bounded `retry()`), exponential or linear backoff with jitter, and
   `Retry-After`. Request middleware (`onRequest`) does not re-run on retries. For a mocked resource, the resolved
   builtin runs against its `MockStore`, custom declarative operations run their `mock` handler, or
   `ctx.request()` is routed by method and relative path (`getMany([])` short-circuits before dispatch in both live and mock paths). No transport is involved. Writes carrying
   `File` / `Blob` values first move them into the client's virtual file store (see "File handling");
   records keep string references.
8. Run response processing in the historical order unless `settings.response.order` lists another
   permutation of `unwrap`, `transform`, `parse`, `normalize`, and `validate` (skipped for non-JSON
   `responseType`; a paginated operation rejects a non-default order). Preserve the raw parsed
   payload as `source`; on live paginated calls decode the envelope from the raw payload (`response.unwrap` does not apply) and transform only the rows
   (`TransformError` on cycles/depth/collisions), otherwise run `response.unwrap` and response key
   transforms; run `response.parse` on JSON responses, apply builtin shaping (`exists`, `getMany`,
   `findFirst`, `count`, `getAll`, `slice`, `ResponseShapeError` on invalid shapes), and run
   `response.validate` (`ValidationError` on non-`ApiError` throws). Mocks skip `unwrap` in every order.
9. Run unified `middleware.onResponse` hooks with the processed `ApiResponse` (preserving `source`).
10. **Response schema & final invariants (ADR-006 / ADR-007 / ADR-008).** An operation `schema.response`
    (or `emptyResponse`) validates the post-middleware value about to be returned (for a paginated call, the whole page).
    Otherwise a resource `schema.response` validates builtins that return that entity (items, or `null`
    for nullable lookups); `schema: { entity: false }` skips it. `count`, `exists`, deletes, and custom
    operations do not use the entity schema. Final built-in structural and pagination checks follow.
    Empty 204/205 is validated as `undefined`; an allowed 404 skips it. A resource `schema.error`
    validates a non-success JSON body and still fails the call (an `HttpError` with `bodyIssues` when it does not match).
    Advanced-transfer protocol steps do not inherit those schemas or a custom response order.
11. Return the data, or the `ApiResponse` envelope (including `source`, and `skipped: true` on `getMany([])`) when `{ full: true }` is passed.

One controller per call combines the overall timeout (`timeout: number | { total?, perAttempt? }`) and the caller's signal. A total timeout covers
retries and backoff, while an optional `perAttempt` timeout bounds each individual transport attempt; both are reported as `TimeoutError`, never as `AbortError`. On failure, error
middleware runs (root → resource → operation). A handler that throws replaces the error; one
that returns a value other than `undefined` recovers the call.

## React peer guard (v1.1.0, implemented)

`@tanstack/react-query` is an optional peer of the single package. An unresolved import is an
error type that behaves as `any`, and `any & X` is `any`, so hook results built on TanStack's
`UseQueryResult` would silently lose every type. `packages/react/src/peer.ts` probes
`unknown extends QueryClient` and every hook overload returns `RequireTanStackQuery<Result>`:
the real result when TanStack resolves, otherwise a named error interface. Verified by
`scripts/verify-type-consumers.mjs` (npm, packed tarball, outside the workspace). Limit: under
`skipLibCheck: true` TypeScript cannot report the unresolved module itself; the guard type is the
detectable failure. `ApixaProvider`, `QueryClient` and the hydration components extend/take
TanStack types and are not guarded (they need the package at runtime anyway).

## Downloads and binary responses (v1.2.0, implemented)

A declarative operation can declare `responseType` (and function operations can pass `responseType` to `ctx.request`; per-call `RequestOptions.responseType` was removed in ADR-007); `pipeline.ts` validates it, passes it to the transport and, for non-JSON types,
skips key transforms and JSON shaping (`fromHttp`, `slice`). `transport/read-body.ts` reads a
successful body as requested but always reads an error body by content type, and returns typed
empty values for 204/205. Types: `ResponseTypeData` plus `ApplyResponseType` (runtime literal,
beneath `defineApi<T>()` metadata) and `CallData` (`ctx.request` overloads).
Metadata is the existing `ApiResponse`; `http/content-disposition.ts` is a pure parser. Mock
operations read the v1.1.0 `MockFileStorage` through a read-only `files` handle, and
`finalizeMockResponse` (`mock/files.ts`) coerces results to `responseType` and synthesizes the
content headers. No new package, transport interface or download client.

## Transfer progress, streaming and reliability (v1.3.0, implemented)

One opt-in `onTransfer` observer (call option, or an operation default; the call wins) rides the
existing pipeline; nothing is wrapped without it. `request/pipeline.ts` creates one `TransferChannel`
(`transfer/channel.ts`) per attempt and hands its `sink` to the transport as the optional
`TransportRequest.onTransfer`. The fetch transport reports bytes it actually moves: request bodies
are counted by a pull-based `countedStream` (`transfer/counting.ts`, `highWaterMark: 0`, so
backpressure and cancellation reach the source) and response bodies are counted before the existing
`readBody` decodes them, so observed and unobserved results are byte-equal. The channel enforces the
contract: per direction `start`, `progress`\*, then exactly one of `complete` / `error` / `abort`,
or a single `unsupported`. A custom transport that ignores `onTransfer` still works and is
reported `unsupported`; mocks report real sizes only (binary/text) and never invent bytes.

Honesty rules. Upload `loaded` counts bytes pulled from the request body for the network stack,
never server acknowledgment. A sized body (`Blob`, `File`, buffers, strings, `FormData`) is observed
only when the runtime lets Apixa keep the original `Content-Length` and `Content-Type`
(`detectTransferSupport().uploadProgress`, from feature probes); browsers forbid setting
`Content-Length`, so there those uploads are sent untouched and reported `unsupported`. A caller
`ReadableStream` is counted wherever streaming bodies exist (`duplex: "half"` is now always set);
browsers need HTTP/2 or newer for it and refuse otherwise (an `error`, never a fake completion).
Download `total` is a finite `Content-Length` on an uncompressed, non-empty response; otherwise
absent, and dropped if the body outgrows it. No `XMLHttpRequest` fallback (a second execution path,
absent in Node and Edge).

What upload progress is not. `loaded` is bytes pulled from the body by the runtime, and `complete` is
emitted when the last read happens, **before** the response: a server that never read the body, then
answers 413, still saw `complete` at 100%. The granularity is the runtime's: on Node 24 an in-memory
`Blob` / `File` / `FormData` is delivered by `Blob.stream()` as one chunk, so such an upload produces
one `progress` event with `loaded === total` (a multipart `total` includes the boundary framing, not
only the file bytes), whereas a caller `ReadableStream` reports per chunk. Cancellation: an abort
before any byte moves reports nothing; during the pull it ends the sequence with one `abort` and no
later `progress`; after `complete` it rejects with `AbortError` and adds no upload event. Server-confirmed
bytes exist only for advanced transfers (`transfer.onSession.confirmedBytes`). Chunked progress for a
large in-memory file therefore means an advanced transfer, not a window over the Blob (not implemented).
Evidence: `tests/core/upload-progress{,-meaning}.test.ts`.

Stream ownership. A `responseType: "stream"` result is bound to its call (`transfer/stream.ts`):
the caller signal and overall timeout stay in force until the stream ends, fails or is cancelled,
and cleanup happens then, not when the operation Promise resolves. Abort errors the stream with
`AbortError`, a timeout with `TimeoutError`. Retries are unchanged (a request stream is never
replayed); each attempt starts a new event sequence at `loaded: 0`, and an `error` event says
whether a retry follows (`willRetry`). `ApiError.transfer` carries direction and bytes for a failure
during an observed transfer.

## File lifecycle and hardening (v1.8.0, implemented)

Guarantees are stated per owner (`docs/guides/features/production-file-handling.md`): Apixa owns client-side mock storage
(atomic managed commits per client; low-level `delete`/`clear` stay deliberate and may leave stale refs) and its own
transfer sessions (part delivery at least once, completion exactly once by authoritative reconciliation, abort ordered
against completion); a backend owns remote files, sessions and their expiry; the author owns replacement and deletion
policy. Apixa never deletes a remote file because a frontend record changed and makes no cross-system atomicity claim.
Resource bounds: the binary Apixa itself holds for an advanced upload is `concurrency x chunkSize` plus one hash chunk
(tested structurally: a slice never exceeds the chunk size, at most one is hashed at a time, in-flight requests never
exceed `concurrency`; end-to-end resident memory is not asserted); checkpoint bookkeeping is O(1) per acknowledgment
(sorted ledger, running size total, frozen shared manifest). Apixa never reads or copies a `Blob` body itself (a raw
`Blob` with `onTransfer` reaches `fetch` as a counted stream, with `Content-Length` kept); how much of it the runtime keeps
resident is the runtime's, and Core claims no bound for it.
Redirects of ordinary requests are inspected hop by hop in `transport/redirects.ts` (`fetchSafely`): same-origin followed,
cross-origin refused before it is contacted, `redirectOrigins` (operation config or `ctx.request`) followed bare (GET/HEAD), browsers (opaque redirects) fail
closed; presigned steps keep `redirect: "error"`. Known limits kept visible: a cached stream is consumer-owned (cancelling an unlocked replaced stream would read as an
empty success), custom transports must bound their own reads, custom headers follow cross-origin redirects, `session.id`
is opaque input. Evidence: `tests/core/advanced-transfer-{races,faults}`, `file-{security-boundaries,memory-bounds,
error-matrix}`, `mock-file-lifecycle`, `tests/react/file-{stream-lifecycle,error-propagation}` and
the v1.8.0 measurement figures (the script that produced them, `scripts/measure-file-memory.mjs`, was removed in #124, and
a fresh-process re-run did not reproduce its raw-`Blob` and `FormData` rows; treat them as historical, see the guide).

## Files through the framework integration (v1.6.0, implemented)

No new hook or store: files ride the existing hooks and Core operations. Audit findings (see
`versions/v1.6.0/implementation-plan.md`): a binary value in a **generated query identity** now throws
(`assertNoBinaryIdentity` in `query-options.ts`) because TanStack hashes `File`/`Blob`/`ArrayBuffer`/`FormData`/stream
as `{}` (silent cache collision); `bindSignal` combines a caller's `signal` with TanStack's query signal (a read's
caller signal used to be overwritten); `dehydrate` (`hydration.ts`) leaves binary and stream query data out of the
Server -> Client payload. Unchanged by design: resource-wide mutation invalidation (scoped via the existing
`invalidate` option), a stream held in the query cache is the app's to consume (Core's `timeout` bounds it), and flat
reads through a hook are cached queries. Evidence: `tests/react/framework-files-*.test.tsx`, `query-identity-binary`,
`ssr-binary-dehydrate`, the packed React 18/19 runtime (`scripts/file-consumer-runtime.mjs`) and the Chromium-driven
`tests/fixtures/browser-next` `/files` scenario. Since 3.0.0 the same guard also refuses `SharedArrayBuffer`,
`DataView` and the slot-based built-ins that hash as `{}` (`URLSearchParams`, `Map`, `Set`, `WeakMap`, `WeakSet`,
`Headers`, `Request`, `Response`) in `args` and `keyParts`, and `dehydrate` omits `SharedArrayBuffer` data
(`query-identity-non-plain`).

## File validation and safety (v1.4.0, implemented)

Opt-in rules live where files are already declared: `FileFieldOptions` (`minSize`, `maxSize`, `min`,
`max`, `accept`, `reject`, `unknownType`, `noExtension`, `filename`) and `fileLimits`
(`maxTotalSize`, `maxFiles`, `maxBodySize`) on the resource, overridable key-wise per operation
(`fileFields` for declared fields, `fileLimits`); `maxResponseSize` / `responseAccept` belong to
operations (a per-call `maxResponseSize` may only tighten the operation limit). `prepareFiles` resolves them once into
`PreparedOperation.fileRules`, which is `undefined` unless something is configured, so unconfigured
calls do no work. There is no per-call opt-out.

One checkpoint in `runOperation` (`validation/`), after header providers, request middleware and key
transforms and before serialization, the transport and mock execution, runs `validateRequestFiles` over the wire
body (so an invalid request still runs the header providers and `onRequest` middleware, and `onError`
sees the rejection; `onAttempt` and the transport never run, live or mocked): a bounded, cycle-safe walk reading metadata only (`size`, `type`, `name`, never bytes). The
mock branch passes through the same step, so a rejected request makes no transport call, no mock
write and no transfer event, and is thrown as the existing `ValidationError` with typed
`violations` (`code`, `path`, `limit`, `actual`, `rule`; no file names or contents). A `path` is
built from the keys **as sent**, after request key transforms: with `snake_case`, a declared
`extraDocs` is reported as `$[1].extra_docs`, and keys below it as the wire has them. This is the
same convention as `SerializationError.path`, so one call never mixes two. A part-name alias
(`fileFields[x].name`) renames the part, not the path. Showing the declared name instead would need a
developer-facing field on the violation or a reliable reverse of every transform; neither is part of
this contract. A response-limit failure is the same `ValidationError` and code but says what
happened: `Response validation failed: the body is larger than maxResponseSize (10 bytes, at least
12 bytes)`; file rules keep `File validation failed (…)`. Field rules
apply to files in declared fields (and caller `FormData` parts, by alias); raw `Blob` / buffer /
string / stream bodies are governed by `maxBodySize` / `maxTotalSize` only.

Scope of the counts. Per-field `min` / `max` count the files of one field in **one record**. The
builtin `createMany` marks its call `bulk`, so `validateRequestFiles(body, rules, metadata, { records: true })`
tags every file and present field with the index of its record and checks each record on its own;
a violation path names the record (`$[1].docs`, with the wire field name like every other path). The
request-wide limits `maxFiles`, `maxTotalSize` and `maxBodySize` always count the whole request
(path `$`), so a bulk write is still bounded as one upload. The marker is set only by the builtin
`createMany`: a custom operation, a `ctx.request` call or any other array body keeps request-wide
counting, because Core cannot know what its records mean. A single record (`create`, `update`,
`patch`) is unchanged, and a mocked write is validated at the same checkpoint with the same result.

Streams and responses are bounded by the v1.3.0 counting stream, which gained a byte `limit`
(pull-based, no buffering): a request stream is wrapped by the pipeline (the original error is kept
and surfaced instead of fetch's generic failure), buffered response types are counted in the fetch
transport (`TransportRequest.limits`) after an early reject from a trustworthy `Content-Length` or
declared `Content-Type`, and a `stream` result is counted in the pipeline before stream-lifetime
binding. The pipeline re-checks heads and fully read bodies for custom transports. A failed (non-2xx) response
keeps its status and `HttpError`, but its body is bounded by the same limit (the fetch transport drops an
oversized error body, `data` is `null`, instead of buffering it; custom transports are not bounded). A `ValidationError` is never retried.

Trust boundary. These checks are developer experience, not security. `File.type` and `File.name`
are chosen by whoever built the `File`, an extension does not prove content, and no content sniffing
happens. The backend must validate again. A limit hit mid-stream is best effort: bytes up to the
limit may already have been sent or received.

## File handling (v1.1.0, implemented)

Files travel inside the existing operations; there is no separate upload client.

**Declaring file fields.** `fileFields: ["avatar", "documents"]` or
`fileFields: { avatar: { name: "profile_image" } }` on a resource. Names are checked against the
entity (compile time) and must be `string` / `string[]` fields (nullable allowed). Reads keep
those types. Eligible writes (`create`, `update`, `patch`, `createMany`) accept
`File | Blob` and `readonly (File | Blob)[]` for them, preserving optionality and `null`. Explicit
body types and `dataFormat: "json"` keep the entity types; custom operations are not rewritten.

**Uploaded files and stored references.** A declared file field's _type_ takes uploaded content
only: `File | Blob` (arrays for list fields), plus `null` / omission where the entity allows them. A
string is a persisted reference, and the types deliberately do not offer it (`update(id, { avatar:
"https://…" })` is a compile error; a custom operation's body is not rewritten). The _runtime_ is
more tolerant, on purpose and under test: a string is never validated, uploaded or fetched, and passes
through unchanged. Live, it is an ordinary JSON value, or a text part next to an uploaded file
(`docs[]=stored:1`, `docs[]=<file>`). On a mocked resource a `mock-file://` reference the record
already holds keeps its virtual file alive when it is sent back (`update` / `patch` / a second record
sharing it) and is mixed with new files in one array; any other string (a URL, a reference this store
does not hold) is stored verbatim and creates no file. To pass a reference the application holds,
cast it (`avatar: ref as never`); to keep a file, omit the key (a mocked `update` replaces the record
and drops it, a `patch` keeps it; what a real backend does with an omitted key is its own contract);
`null` clears a nullable field and frees the mocked file once no record references it. Widening the
write types to strings, or adding a reference type, would change inference for every consumer and is
a public API decision, not part of this contract.

**Choosing the format** (at serialization, after middleware and key transforms):

1. Caller-built `FormData` / `Blob` / string / buffers / streams are sent as is; for `FormData`
   Core removes `Content-Type` so the transport generates the boundary.
2. Plain objects and arrays: JSON by default; multipart automatically when the body contains a
   `File` / `Blob` anywhere; `dataFormat: "multipart"` always encodes.
3. `dataFormat: "json"` with binary values throws `SerializationError`. Binary values are never
   JSON-stringified. `dataFormat` exists on write operations only; `ctx.request({ dataFormat })`
   offers the same override to function operations. The only values are `"json"` and `"multipart"`:
   anything else (a typo, another case, `null`, `""`) is a `ConfigError` before the request is built,
   live and mocked, and never a silent fall back to the automatic choice. A generated operation's call
   options have no `dataFormat`.

**Multipart encoding** (`http/multipart.ts`):

| Value                                                                | Wire                                                                |
| -------------------------------------------------------------------- | ------------------------------------------------------------------- |
| string, number, boolean, bigint                                      | text part (`String(value)`)                                         |
| `Date`                                                               | ISO-8601 text                                                       |
| `File` / `Blob`                                                      | file part; name, type, bytes kept (a bare `Blob` is `blob`)         |
| `undefined`                                                          | omitted                                                             |
| `null`                                                               | empty text part; `multipart.nulls: "omit"` drops it                 |
| nested object                                                        | `parent[child]`, recursively                                        |
| array of scalars                                                     | `key[]`; `multipart.arrays` → `"indices"` (`key[0]`) / `"repeat"`   |
| array of objects (not `Date`)                                        | `key[0][field]`, always indexed                                     |
| non-empty array of only files                                        | repeated bare `key` (or alias); `multipart.arrays` does not apply   |
| array of files mixed with `null` or scalars                          | the scalar rule: `key[]` (`arrays` applies; `null` follows `nulls`) |
| array mixing scalars and objects                                     | per item: a scalar `key[]`, an object `key[i][field]` (true index)  |
| empty array                                                          | no part                                                             |
| top-level array body (`createMany`)                                  | `items[0][field]`; aliases and `jsonFields` apply per item          |
| `multipart.jsonFields` entry                                         | one part with `JSON.stringify(value)`                               |
| function, symbol, class instance, `FileList`, cycle, depth > 32      | `SerializationError` with the path only                             |
| `Uint8Array`, `ArrayBuffer`, any view, `Buffer`, `SharedArrayBuffer` | `SerializationError` naming the path and type (see below)           |

`fileFields[name].name` aliases a top-level part name verbatim (inside `items[i][...]` for a
`createMany` body, so `create` and `createMany` send the same field names); `multipart` (resource,
overridable per operation) holds `jsonFields`, `nulls` and `arrays`. Aliases and `jsonFields` use public field
names and follow the request key transform. Serialization runs once per logical call: the built
`FormData` is reused by every retry attempt, `ReadableStream` bodies are never retried, and the
caller's object is never mutated. Convert a `FileList` explicitly (`Array.from(input.files)`) before
passing it; Core takes native `File` values only, so form libraries such as React Hook Form work
without an adapter.

**Array naming, precisely (FILE-005).** The names above are what Core sends; they are not a claim
that any one convention suits every backend (parsers differ on whether repeated names, `name[]` or
`name[0]` form a list), and Core does not change them to suit one. Consequences worth knowing, all
pinned by `tests/core/multipart-wire-contract.test.ts`:

- An array is "all files" only if it is non-empty and every item is a `File` / `Blob`. Then it is
  repeated bare `docs` whatever `multipart.arrays` says. One `null`, `undefined`, string or number
  in it switches the whole array to the scalar rule (`docs[]`, or `docs` / `docs[0]` under `arrays`);
  `undefined` is skipped and `null` is an empty part (dropped with `nulls: "omit"`, but the name keeps
  `[]`).
- `[file]` is indistinguishable from `file`. `[]` sends no part. When nothing else in the body is a
  file, the body is JSON, so `{ docs: [] }` is JSON `"docs": []` and `{ docs: [null] }` is JSON too:
  a multipart request has no representation for an empty list, and a backend that must see "the list
  is now empty" needs its own signal (a JSON field, or a caller-built `FormData`).
- An alias is the part name verbatim and the array rules still add their suffix. `fileFields: { docs:
{ name: "docs[]" } }` yields repeated `docs[]` only for an all-file array; with a `null` or string
  it yields `docs[][]`, and for objects `docs[][0][field]`. Alias `files` / `files[]` therefore
  re-labels an all-file list and nothing else. An alias applies to the declared top-level field (and
  inside `items[i]` for `createMany`), never to a key nested deeper.
- A body Core cannot express (another bracket style, a different order, a part per index) is sent as
  a caller-built `FormData`, which is passed through untouched (`planBody`'s caller-form path) with
  the boundary generated by the transport. File rules still count its parts.

**File inputs.** A file is a `File` or a `Blob`, nothing else, in the types and at runtime. Raw
bytes (`Uint8Array`, `ArrayBuffer`, `DataView`, any typed array, a Node `Buffer`, a
`SharedArrayBuffer`) inside a body are rejected, live and mocked, with one `SerializationError`
that names the path and the type and tells the caller to wrap them: `Unsupported binary value
(Uint8Array) at $.avatar. Only File and Blob can be sent as files: wrap the bytes in new Blob([bytes])
(or a File) first.` Core does not convert them: a `Blob` needs a `type`, and a `File` a name, which
only the caller knows. The same values are valid as the **whole** body (`create(new Uint8Array())`,
a raw upload) and as the content of a `Blob`.

**One encodability contract for live and mocked requests** (`http/body.ts`). `planBody` resolves
how a body is encoded (empty, caller-built form, raw, text, JSON, multipart, or the
binary-under-`"json"` conflict). `serializeBody` encodes by that plan; `assertEncodable` judges by
the same plan and the same walkers (`assertJsonSerializable`, and the multipart walker whose output
sink is simply left empty) and throws the same `SerializationError`, without building a `FormData`,
a JSON string, reading, copying or slicing a file, or touching a stream. A live call encodes once,
in `sendWithRetry`; a mocked call is judged at the shared checkpoint in `runOperation`, after the
file rules and before any record, id or virtual file is touched, with the effective (transformed,
middleware-edited) body and the resolved `dataFormat` / `multipart` of the operation or of the
`ctx.request` that made the call. `tests/core/encodability.test.ts` proves the two agree over a
body corpus, and `tests/core/file-serialization-parity.test.ts` runs every case against a live and a
mocked client.

This is parity of what a body **may contain**, not of the transport. Intentional differences stay:
a mock never serializes or sends anything (so the one failure only the wire can cause, a `Date`
that carries its own throwing `toJSON`, does not occur, and no serialization hook ever runs in a
mock; a plain object with a `toJSON` method is refused by both), a value the mock cannot structured-
clone (a `Proxy`) is refused as `MOCK_INVALID_INPUT`, a presigned call and an advanced transfer are refused with
`MOCK_UNSUPPORTED`, and a mock stores **records**: it takes a plain object for a builtin write (a
raw `Uint8Array`, `Blob`, `FormData` or `URLSearchParams` body is valid on the wire and to a custom
operation, but is refused as a record with `MOCK_INVALID_INPUT`), file values only in declared
`fileFields` and only as a `File`, a `Blob` or an array of them. **Nested files** (`docs:
[{ file, title }]`, `docs: { a: { b: file } }`) and files in undeclared fields encode fine live but
are refused by the mock with `MOCK_INVALID_INPUT`, before anything changes. Supporting them means
ownership, replacement, deletion, seeding and reset would have to follow files inside arbitrary
structures, and the record read type for a nested file field has no contract; that is a redesign of
the mock file store, not a small extension, so the explicit refusal stays.

**Mock file storage** (`mock/files.ts`, `mock/files-exec.ts`, `mock/transaction.ts`). Each client
has one in-memory `MockFileStorage`. UUID refs remain `mock-file://<id>/<encoded-name>`; IDs, not
paths or suffixes, resolve bytes. Defaults preserve original filenames and use an ID directory in
metadata to avoid path collisions. Optional `mock.storage` resource defaults (`disk`, `directory`,
`naming`, `generateId`) organize the same store. Paths use `/`, preserve case/Unicode and reject
absolute paths, traversal, encoded traversal/separators, schemes and controls. A logical disk is
organization, not an access-control boundary. Metadata adds optional `disk`, `path`, `originalName`
for structural compatibility; normalized entries always include disk/path. Listing is a linear,
metadata-only filter by resource, field, disk and segment-aware path prefix.

`mockFileFixture` creates a runtime-neutral descriptor; `mockFixtureRef(key)` is an explicit
`{ $apixaFixture: key }` seed marker, never an ordinary string. The resource's optional `mock.fixtures`
registry resolves only selected seed records' declared file fields, sequentially and single-flight.
Exposed records contain ordinary refs. Unknown markers/keys fail initialization; a configured
registry also rejects missing local UUID refs. Legacy sources without a registry keep arbitrary
reference strings. Fixture rules reuse the existing validator with stored metadata (no byte copies
for validation, including without a File constructor). Cached catalog records are never mutated.

Managed writes serialize per resource and use copy-on-write record drafts plus private file staging.
Commit publishes bytes, records and ownership together after the handler, managed-data validation and
mock result preparation (serializing the reply to `responseType`). Failed bulk writes, byte reads,
naming, validation, abort, timeout or reset before commit publish nothing. Like a server, a mock
mutation that committed stays committed when the client then rejects the reply: `maxResponseSize`,
response schemas and response middleware run after commit. `responseAccept` is not decided yet: it
still runs before commit (so a rejected reply type rolls back) until its semantics are reviewed. Handlers keep raw bodies and read their own draft writes; successful handler file
values become refs. A handler throw discards its writes and a completed/aborted handle rejects late
writes. This strengthens the earlier immediate-write/no-rollback handler semantics. User-defined
external effects and response middleware **after commit** are outside rollback. Ordinary builtin
reads use the existing record indexes without copying transaction indexes or scanning every row.

Store initialization is one load per resource, owned by the store, not by the call that triggered it.
Every managed call waits for it **before** taking the resource lock, so a burst of calls joins one
load and shares its outcome (a failing provider runs once for the burst, not once per queued call),
and a slow load never holds the lock. Operations are then serialized per resource as before. A
call's `signal` or timeout ends only that call's wait; the load continues for everyone else, also
when every caller has gone, and a successful load is kept. A failed load (provider rejection, invalid
records, clone or fixture failure) publishes nothing and is not cached: the next call starts a new
attempt. Inline arrays are copied when the client is built; providers, fixtures and named datasets
still run lazily, once, and `resetMock` restores the loaded snapshot without calling the provider
again. The snapshot, records and files become visible together, after the last step that can fail.

`resetMock` invalidates the current generation: waiters of a load still in flight are rejected at
once (`MOCK_INVALID_INPUT`), the next call starts a fresh load, and the old load's result, file stage
and cleanup can no longer publish or clear anything. A call admitted before a reset is rejected
rather than run against the newer generation. Providers take no signal and cannot be cancelled, so
an old provider may keep running; its result is discarded. Apixa has no provider timeout:
`resetMock` is the recovery for a provider that never settles. Because a failed file preparation
discards the load, a retry may call the provider again, and after a reset that must reseed files the
fixture functions run again (the record provider does not).

Built-in `findFirst` and `count` select rows exactly like `getAll`
(`id` / `id[]` included). Matching is exact on fields a record actually has; `id` / `id[]` alias the
identity field; generic lookups ignore `options.query`. A seeded-empty store cannot generate ids until
its first explicit id picks the strategy, which commits only with the mutation that supplied it.

Automatic cleanup tracks each resource's committed refs and fixture baseline pins. Removing one
record/reference preserves bytes still owned by another record/resource; last-owner removal releases
managed files. Public `put` entries remain manually owned until explicit deletion/clear/reset.
`resetMock` synchronously invalidates pending generations, releases transient ownership and preserves
another resource's active refs; seed files rehydrate lazily on the next awaited operation. A reset
may generate new UUID refs; injected generator state is caller-owned and is not rewound. Direct
`mockFiles` reads remain synchronous, so files can be absent between reset and rehydration. Explicit
`delete`/`clear` remain destructive tools and can leave stale record refs; they never rewrite records.
Low-level missing reads return undefined/false; handler get/meta throws `MOCK_NOT_FOUND`.

There is no second mock-client API. The standalone `defineMockApi()` adapter (with its `MockApiError`
mapping, `rows()` callbacks and adapter wrappers) was removed in v3: every mocked resource is a
`defineApi()` resource, so `mockFiles`/`resetMock` resolve Core clients and resources directly and
need no adapter link. Core has no dependency on Mocking. All bytes stay client-owned: staging
shares immutable committed byte buffers and releases its snapshots/reservations at settlement.
`get().bytes()/blob()` still return defensive copies; record reads/listing never copy stored bytes.
No object URLs, storage drivers, Node filesystem requirements or provider dependencies are added.
Fixtures emit no transfer events during setup; operation events and validation retain v1.3.0/v1.4.0
semantics, including unsupported mock uploads and stream responses.

## Source map (`packages/core`)

| Responsibility       | Home         | Notes                                                                                |
| -------------------- | ------------ | ------------------------------------------------------------------------------------ |
| Client construction  | `api/`       | `defineApi`, `defineApis`, `resetMock`, validation, resource builder                 |
| Operation selection  | `operation/` | Builtin conventions, precedence (`expand.ts`), argument parsing                      |
| Execution lifecycle  | `request/`   | `pipeline.ts` (single lifecycle), `retry.ts`                                         |
| Mock engine          | `mock/`      | `MockStore`, data sources, executors, dataset metadata, file store                   |
| Key transforms       | `transform/` | Runtime converters (types in `types/transform.ts`)                                   |
| URL / headers / body | `http/`      | Base URL parsing, origin checks, header providers, query, JSON/multipart body        |
| Fetch transport      | `transport/` | Default transport                                                                    |
| Transfer events      | `transfer/`  | Capability probe, counting streams, per-attempt event channel, stream ownership      |
| Errors               | `errors/`    | `ApiError` + HTTP/Network/Timeout/Abort/Config/Security/Transform/Serialization/Mock |
| Types                | `types/`     | Definition, inference (runtime-authoritative), transforms, datasets                  |

## Architecture contract (v1.0.0)

Enforced by `pnpm check:architecture` (`scripts/check-architecture.mjs`, TypeScript module
resolution over every package's real import graph, plus the built output). Marked **implemented**
or **planned**. Rationale: [ADR 005](./decisions/005-single-package-distribution.md).
Export contracts: [public-api.md](./public-api.md).

| Package                  | Owns                                                                                                                                                                                                   | May import                                                                                                                                     | Status                                                                                                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@apixa/core`            | Definitions, operations, request lifecycle, middleware, transforms, retry, errors, types, metadata, the `MockStore` bridge                                                                             | nothing (no framework, no Node)                                                                                                                | implemented, private                                                                                                                                                  |
| `@apixa/mocking`         | Dataset catalog/loaders/modules, `register`, Node utilities (no resource or client definition)                                                                                                         | Core; `node:*` only from `node.ts`                                                                                                             | implemented, private                                                                                                                                                  |
| `@apixa/internal-shared` | Framework-neutral integration algorithms (resource keys, operation classification)                                                                                                                     | Core only                                                                                                                                      | implemented, private                                                                                                                                                  |
| `@apixa/react`           | `useResource*` hooks, `ApixaProvider`, `QueryClient`, `ApixaHydrationBoundary`, controllers, query options, cache sync, optimistic layers, mutation store                                              | Core, shared, `react`, `@tanstack/react-query`                                                                                                 | implemented, private                                                                                                                                                  |
| `@apixa/contract`        | Two-way OpenAPI contracts: strict loader, canonical form, profile reader, planner and generator, `defineApi()` exporter and an internal command layer (`node` entry only for files, tools and process) | Core; the optional peers `yaml`, `ajv`, `ajv-formats`, `esbuild`, `openapi-typescript`, `typescript`; `node:*` only from `node.ts`             | implemented, private; its `export`, `validate` and `generate` commands are the `apixa` bin and its `verifyContract` is `apixa/contract` (nothing else is re-exported) |
| `@apixa/validation`      | Zod-friendly `defineApi` (plain-object schema shapes become `z.object`) and `z`, behind the optional `apixa/validation` subpath                                                                        | Core, `zod` (optional peer of `apixa`)                                                                                                         | implemented, private                                                                                                                                                  |
| `apixa`                  | Entry points and curated re-exports only (the repository root package)                                                                                                                                 | `@apixa/core`, `@apixa/mocking`, `@apixa/react`, `@apixa/validation` (private source); `@apixa/contract` for the bin and `apixa/contract` only | implemented, public                                                                                                                                                   |

```text
@apixa/core  ◀── @apixa/mocking
     ▲
     └────────── @apixa/internal-shared ◀── @apixa/react
                                                   └── @tanstack/react-query, react (peers)
apixa public entries ──▶ compile private Core, Mocking, React and shared source into dist
```

Rules (each is checked, except where noted):

1. Core never imports an integration, a framework, a built-in Node module, or another workspace package.
2. The shared layer imports only Core and no framework. It is private: a `devDependency` of its
   consumers, bundled into their output, never a runtime or peer dependency, never named in
   published JavaScript or declarations.
3. Mocking depends on Core, never the reverse. Named datasets load lazily; only `datasets.ts` and
   `dataset-modules/*` import dataset JSON statically. `node:*` is confined to the closure of `node.ts`.
4. Framework integrations never import each other and never import Mocking.
5. Relative imports stay inside the package's `src` (Mocking may reach the repo-root `datasets/` JSON).
   Cross-package imports use the package name and a subpath in its `exports` map, never `src/`.
6. No cycles, at package or module level (type-only and dynamic imports excluded).
7. Public entries re-export; they never `export *` from the private shared layer. Facade files
   contain only re-exports, and `apixa/react` lists exactly the names `@apixa/react` exports
   (a client boundary may not use `export *`). (checked)
8. Root/Core/Mocking runtime and declaration closures stay framework-free. Node imports stay
   confined to `apixa/mocking/node`. Missing relative emitted modules and private bare imports fail checks.
9. Runtime: one multi-entry code-split build resolves private workspace names to canonical source
   via `tsconfig.publish.json`. React and TanStack remain external. Each Core class, MockStore,
   QueryClient, provider, mutation store and optimistic layer has one definition in `dist`.
   Packed consumers prove cross-subpath identity, dataset array identity and registration.
10. Declarations: a separate TypeScript emit preserves one declaration per source module under
    `dist/types`, rewriting private imports to relative paths. Facade declaration entries re-export
    those canonical modules. This preserves unique symbols, generic inference and type identity,
    without the cross-entry React imports introduced by declaration bundling. The entire emitted
    declaration closure is typechecked, including TypeScript 5.5.4 in clean external consumers.
11. Only `apixa/react` is a client boundary. `apixa/react/advanced` must not reach a client chunk
    or React runtime import. Real Next Server Components construct a request-scoped QueryClient,
    prefetch, and pass state to the hydration boundary. Native TanStack providers remain compatible.
12. Only root `apixa` is publishable; all implementation manifests have `private: true`. Root has
    no workspace dependencies, runtime dependencies or mandatory framework peers. Build aliases
    replace installed private dependencies. RC publication targets root only, ESM, Node >=22, tag `next`.
13. `pnpm verify:consumers`, `verify:browser` and `verify:edge` install one root tarball. Private
    module builds remain available for independent development and source tests, but are never packed
    for consumer verification or release. `pnpm verify:publish` only reads npm state and dry-runs one tarball.
14. The `apixa` bin (`dist/cli.js`, from `packages/contract/src/bin.ts`) runs `export`, `validate`, `generate` and `doctor`. Neither
    its source closure nor the static closure of `dist/cli.js` imports the generator or its optional peers (`ajv`,
    `ajv-formats`, `esbuild`, `openapi-typescript`, `typescript`): `generate` reaches them through one dynamic import, and
    no public entry's closure reaches them at all. The generated adapter is shipped as `dist/generate/adapter.ts` and
    copied beside each generated client. `-b` runs a pinned OpenAPI Generator through `spawn` with an argument list and
    no shell, on the split contract only. `doctor` loads the TypeScript beside `apixa` and executes nothing of the checked directory.
15. `apixa` and `apixa/lite` build clients through one `buildClient(config, capabilities)`. Mocks, advanced transfers, file
    rules and pagination presets are values in `packages/core/src/plugins/`; `apixa` passes all of them, `apixa/lite` those
    given to `withPlugins()`. The modules `apixa/lite` reaches must not import a plugin; `pnpm check:size` holds its size.

### Where does new code go?

| If it…                                                                                    | It belongs in                                                                                 |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| defines, resolves, executes or types an API operation                                     | `@apixa/core`                                                                                 |
| supplies datasets or dataset loading                                                      | `@apixa/mocking`                                                                              |
| is a pure algorithm two framework integrations would both need, and uses nothing but Core | `packages/internal/shared` — only once a real second consumer or an existing duplicate exists |
| touches `QueryClient`, observers, hooks, React context, hydration                         | the React package                                                                             |
| only re-exports                                                                           | the `apixa` facade                                                                            |

### Shared integration layer today

Extracted (pure, tested in `tests/internal-shared/`): `createResourceKeys` (key hierarchy) and
`describeOperations` / `assertNoFullResponse` (Core-metadata-based operation classification). Kept
React/TanStack-specific on purpose: `query-options` (TanStack `queryOptions`), `cache` and
`optimistic` (mutate a `QueryClient`), `mutation-store` / `mutation-controller` (TanStack mutation
semantics), `compose` (TanStack's tracking proxy), and all hooks. Invalidation policy and optimistic
algorithms may move once a second integration needs them; moving them earlier would be speculative.

### Extending to another framework (future, not started)

A future integration is a private workspace module that imports Core and `@apixa/internal-shared`, adds its own
adapter for its framework's cache, and is added to the package table in the check script and to
`public-api.md` with its `apixa/<framework>` subpath. Vue and Angular packages do not exist and must not be created ahead of that work.

### Stability

Public symbols listed in `public-api.md` keep their signatures. Moving code between internal
modules must not change emitted behavior, error text, or declaration shapes of public symbols.

## Workspace today vs planned

**Today:**

```text
packages/core/
packages/mocking/          # datasets entry (lazy loadDataset + eager records), register hook, Node loaders
packages/react/            # @apixa/react: native Query reads + separate Mutation writes, provider, QueryClient
packages/validation/       # @apixa/validation: Zod shorthand `defineApi`, compiled into `apixa/validation`
packages/contract/         # @apixa/contract: two-way OpenAPI contracts; `src/verify.ts` is public as `apixa/contract`
packages/internal/shared/  # private, never published: framework-neutral keys + operation classification
datasets/                  # version-controlled JSON fixtures
templates/                 # standalone starters: vanilla, react, nextjs, angular
manual-testing/            # local, gitignored manual-testing backends and frontends
src/                       # the `apixa` facade: re-export entries only
tests/                     # vitest (Core + mocking + react + facade + shared) and internal fixtures (`tests/fixtures/`)
```

**Planned later (do not create yet):**

```text
packages/transport-fetch/
packages/client/
packages/server/
packages/openapi/
```

A future **online dataset catalog** may reuse the local `meta.json` shape; hosting is not implemented.

Integrations always depend on Core. Core never depends on integrations. Machine-checked: see the
architecture contract above.

## Related docs

- Living context: [context.md](./context.md)
- Public API contract and migration map: [public-api.md](./public-api.md)
- Roadmap: [roadmap.md](./roadmap.md)
- Latest coding contract: [../versions/v3.0.0/](../versions/v3.0.0/) (active; see [versions/README.md](../versions/README.md))

## Advanced transfers (v1.7.0; implemented, not npm-published)

Advanced uploads are optional operation strategies inside Core's existing `transfer/` area.
`runOperation` builds the logical request, runs its request middleware and whole-source validation,
then invokes the private session orchestrator instead of sending the outer body once. Protocol
steps recursively use `runOperation` with strategy selection disabled; `sendWithRetry` remains the
only transport attempt/retry loop. Root/resource middleware applies to step requests, while the
outer operation's middleware runs on the logical call and final result. Protocol requests have
explicit validated method kinds; ordinary function request classification is unchanged.

One overall deadline/signal covers the session, child calls, backoff, hashing, pause and persistence.
A finite worker set slices parts lazily; one sequential digest pass creates a capped chunk-manifest
identity where resume requires it. Checkpoints hold metadata, not binary source or delegated URLs;
reconciliation uses authoritative backend parts, never local flags alone. Successful logical
completion requires decoded backend confirmation. The final real response supplies full metadata.
Session observation and controls are optional inputs; operations remain native promises and hooks
remain consumers of Core. No global scheduler, cache or separate transfer client is introduced.

Presigned requests require an explicit exact-origin policy and a transport capable of enforcing
credential omission/redirect rejection. They bypass inherited auth providers and ordinary request
middleware, use a separate explicit trusted request-middleware list, and are revalidated before
transport. Ordinary calls retain their existing same-origin guard. Signed URL/credential metadata
is sanitized before response/error middleware and error observation; request replay is disabled for
signed failures. Custom transports opt in explicitly. Backend protocol decoders and trusted
middleware remain application code and must not expose secrets or fabricate acknowledgments.

S3 integration is a tested backend-mediated recipe in the maintained Next example, not a public
provider abstraction. Existing mock storage remains a client-scoped record/file engine and does not
become a multipart session server. Ranged downloads, mandatory whole-file hashing dependencies and
background persistence remain outside this milestone. See the [Core recipes](../packages/core/README.md#advanced-transfers-v170)
and [version decisions](../versions/v1.7.0/implementation-plan.md).
