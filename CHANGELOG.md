# Changelog

Releases follow the [Apixa versioning and release policy](./docs/guides/contributing/publish-a-release.md).
`3.0.0` is the first stable v3 release. The previous stable release is `2.0.0`. `3.0.0-rc.0` and
`3.0.0-rc.1` were published prereleases during the v3 transition; their notes are kept below.

## [Unreleased]

### Changed: one set of defaults (ADR 014, R3)

Breaking against `3.0.0`, for every client. The `edition` option that switched them on during development is removed; it was never
published. See [the changes since `3.0.0`](./docs/guides/migrations/from-3.0.0.md).

- **`getById`, `update`, `patch` and `delete` with a `path` without a parameter** take what the definition declares, not an id (F-004).
- **A custom `DELETE` has no body** unless it declares `hasBody: true` (F-004).
- **A body type derived from the entity leaves out what the path carries** (F-062).
- **`getBy()` and `findFirst()` refuse a row that does not match the filter** with a `ResponseShapeError` (F-011).
- **A failed response is always an `HttpError`.** If its body fails `schema.error`, `bodyIssues` holds the issues (F-006). Response key
  transforms run before that check (F-028).
- **A missing mock record is an `HttpError` 404**, as from a live backend. `isMockError` still matches it (F-058).
- **No content is `undefined`**, not `null` (F-053).
- **JSON and text responses are limited to 10 MB.** `maxResponseSize: false` removes the limit (F-038).
- **Query keys hold the resource, after `queryKey`:** `["users", "users:/users", "list"]`. Prefixes written by hand still match,
  complete keys do not (F-054). `createResourceKeys` requires `resource`.
- **Core does not retry while TanStack Query does** (F-055).
- **`schema.input` also checks a body that request middleware replaced.**
- **`schema.response` on a resource warns once** that it is now `schema.entity`.

### Security

- **`getBy()` with its own path template refuses `.` and `..`.** With `path: "/by/:field/:value"`, `getBy("name", "..")` was sent to
  `/by/`. Every other path parameter was already checked. An empty value is refused too.

### Fixed and improved

- **`apixa/validation` accepts plain shapes in `schema.entity` and in each status of `schema.error`.** The first was ignored, and a
  table of errors per status was read as one object.
- **`apixa export` writes named and recursive Zod schemas** as components, and accepts `z.email().max(254)` and `z.ipv6().max(45)`. A format still needs a maximum length (`APX320`: the
  pattern beside the format is left out).
- **`apixa export` loads files whose relative imports have no extension**, or end in `.js` (Node 22.15 or later).
- **`apixa generate -b` prints what the generated server needs before it follows the contract**, and gives FastAPI no pattern on a
  date, which made each request fail.
- **`apixa generate` accepts a resource named `valueOf` or `hasOwnProperty`.** It stopped with an internal error.
- **`apixa generate api.ts` says to export the file first.**
- **An `onError` result with the wrong shape is a `ResponseShapeError`** also when the call failed before it had a request. It was a
  `TypeError`.
- **An id, path parameter or filter with half of a surrogate pair** is a `ValidationError` or a `SerializationError`. It was a plain
  `URIError`, and `getBy()` threw it instead of rejecting.
- **`verifyContract()` reports an ignored filter again.** The new check in Core made it report a failed call.
- **Smaller bundles:** `apixa` 55.7 KB, `apixa/lite` 39.5 KB and `apixa/react` with `apixa` 61.6 KB (gzip, one resource). `apixa/contract` is 1 KB larger, because the code of `describeApi()` moved there.

### Added (ADR 014, R3)

- **`schema.entity` on a resource** is the new name of `schema.response` there. The old name keeps working (F-011).
- **`verify: false` on `getBy` and `findFirst`** accepts a row that does not match the filter.
- **`readOnly` and `writeOnly` in a contract** give a request and a response view (ADR 010, Q-6). `User` keeps its name for the
  response and `UserRequest` is generated for the request. An ambiguous view is refused (`APX081`).
- **`apixa export` reports what it used to drop:** multipart bodies (`APX315`), custom query serialization (`APX303`), lookup
  builtins with their own path (`APX311`), presigned operations and advanced transfers (`APX318`), and `auth` or `headers`
  that the document does not state (`APX319`, a warning). `readOnly` and `writeOnly` in a runtime schema are now left out with
  a warning instead of refused.

### Fixed (after R2)

- **`safeToRetry: false` also stops a retry requested by a hook after a `401`.** The auth plugin or `retry()` could send the
  request a second time.
- **A change of `ApixaProvider identity` aborts the running writes of the previous user and drops their callbacks.** A retry
  could be sent with the next user's token, and a callback could write to the next user's cache in a supplied `client`.
- **Mutation options retried by TanStack Query keep one idempotency key.** `operationMutationOptions` and
  `createResourceMutationController` sent a new key with each attempt.
- **A failed presigned response no longer exposes schema issues**, which can quote its body.
- **`apixa generate -b laravel` and `-b fastapi` write code that parses** when the contract has status ranges, which
  `apixa export` writes by default, or, for Laravel, two statuses with the same body.
- **A failed response that is labelled JSON but is not keeps its status.** It was a `ParseError` without the status, so a
  proxy's `502` page was not retried, a `401` did not refresh the token and `exists()` failed on a `404`. It is now the
  `HttpError` with the text as `data`.
- **An `operationId` such as `toString` generates code that compiles.** It is now called `toString_`, like other reserved names.
- **A timeout longer than about 24.8 days no longer fails at once.** Timers overflow above 2^31 - 1 ms.
- **A generated `POST`, `PUT` or `PATCH` without a request body has `hasBody: false`.** The client asked for a body it never sent.

### Added (ADR 014, R2)

- **`auth: { token, refresh, on401 }` on `defineApi()`.** Bearer tokens with one shared refresh for concurrent `401`s.
  `auth: false` turns it off for a resource or an operation (F-010).
- **`readOnly: true` on an operation** makes a `POST` a read: hooks cache it and accept it in `useResourceQuery` (F-043).
- **`safeToRetry` and `safeToReplay` on an operation** replace the decision taken from the HTTP method (F-008, F-009).
- **`maxResponseSize` and `responseAccept` on the API and on a resource**, inherited by operations; `false` disables an
  inherited value (F-038).
- **`ApixaProvider identity`** clears the cache and mounts the tree again when the user or tenant changes (F-056).
- **`sensitive: true` on a hook** keeps ids and filters out of the query key and the entry out of `dehydrate()` (F-035).
  `useResourceMutation` takes the same option, so its optimistic updates reach such an entry.
- **`params` in the hooks' `query` shorthand** for a nested `getAll` (F-046).
- **`prefetchResourceQuery(client, resource, options, { throwOnError: true })`**, and the same for infinite lists (F-048).
- **`response: false`** turns off every inherited response hook (F-001).
- **`schema.error` on the API**, merged by status like the resource's, and `schema: { error: false }` on a resource (F-002).
- **`signature: "declared"`** gives an operation named like a builtin the arguments, path and result of its definition (F-007, F-022).
- **`list: { unwrap, parse }` on a resource** applies to `getAll`, `getMany`, `findFirst` and `getBy` (F-012).
- **`select: ["id", "name"]` in a call** returns and types only those fields (F-015).
- **`schema: { query: "infer" }`** types filters from the entity (F-017).
- **`transforms.request: { query, body }`** sets the two apart (F-027).
- **`schema.input` on a resource** types and validates `create` and `createMany`, and types `update` and `patch` (F-031).
- **`schema.item`** validates each row of a page or a bulk result (F-042).
- **`paginationConfig.extras`** adds validated keys beside a page (F-063).
- **`request: { envelope: "data" }`** wraps JSON bodies on the wire (F-018, F-019).
- **`credentials`** on the API, a resource and an operation (F-034).
- **`bulk: { itemsPath, statusPath, okStatuses }`** returns one result per item for a partial failure (F-025).
- **`notModified: "result"`** resolves a `304` in a `full: true` call (F-032).
- **`retry.delayFrom(response)`** reads the wait from the response (F-033).
- **A literal colon in a path (`"\\:batchDelete"`) and `join: "append"`** (F-021).
- **`exists: { falseOn: [404, 410] }`** (F-064).
- **`apixa/contract` with `verifyContract(api)`** finds backends that ignore the filters of `getBy`, `findFirst` and `getMany`.
- **`apixa/lite`** with `withPlugins()`, and `apixa/plugins/mock`, `apixa/plugins/transfers` and
  `apixa/plugins/presets/strapi`: the same engine, with only the capabilities a client uses (F-061).
- **`apixa doctor`** checks a project's TypeScript strictness, peer versions, query keys and cache scopes.
- **Contract profile 1.1.0:** `x-apixa.readOnly`, `x-apixa.safeToRetry` and paths such as `/cards:batchDelete`. `apixa export`
  describes `request.envelope` and `schema.input` in the request body, and refuses a `bulk` operation (`APX317`).

### Changed by R2

- **`retry()` in `onAttemptResponse` works after a `401` for every method.** It did nothing for `POST` and `PATCH`.
  An operation with `safeToRetry: false` is still never sent twice.
- **An oversized response has the code `RESPONSE_TOO_LARGE`.** The class is still `ValidationError`, but `error.code` was
  `"VALIDATION"` (F-039).
- **`getBy("/path/:x", value)` is a `ConfigError`.** It was sent as a query parameter with that name. Put the template in
  the operation's `path` (F-020).
- **A `paginationConfig` whose `strategy` was widened no longer compiles.** A constant typed `ResourcePagination` made
  `getAll()` a plain array in the types and a page at runtime. Use `satisfies ResourcePagination` (F-014).
- **`schema.error` on an operation that does not read JSON is ignored** instead of a `ConfigError`, so a resource can set one
  for all its operations (F-024).
- **The development warning for an operation named like a builtin** also offers `signature: "declared"` (F-007).
- **A colon in a contract path is literal.** `apixa generate` wrote `/users/x:y` as a path parameter named `y`.

### Changed

- **Retry follows the HTTP status, not the error body.** A failed response whose body does not match
  `schema.error` used to end as a `SchemaValidationError` after one attempt, even for a `502` or
  `429`. It is now retried by the same policy as any other failed response (`retry.methods`,
  `retry.statusCodes`, `shouldRetry`). The class and `error.data` are unchanged. If you relied on a
  mismatched error body to stop retries, return `false` from `retry.shouldRetry` for that case.
- **`NetworkError` names the operation.** The message is now
  `items.getAll: network request failed (attempt 2/3): fetch failed`. It never contains the URL.
  Match on `error.code === "NETWORK"` or `instanceof NetworkError`, not on the message text.
- **Errors do not carry empty fields.** `advancedTransfer`, `transfer` and `cause` exist on an error
  only when set. They were own properties with the value `undefined`.

- **An omitted `query` validates as `{}` when `undefined` is rejected.** A call without `query` was
  valid in the types for an all-optional `schema.query` but threw `SchemaValidationError` ("expected
  object, received undefined"). The value is now tried as given first, and only a rejection is retried
  with `{}`, so an all-optional schema applies its defaults. A schema with a required field still
  rejects, and its issues now name the field. A schema that handles `undefined` itself keeps its
  result. Code that relied on the old rejection of a bare call needs a required field in the schema.
- **`TransferObserver` returns `unknown`.** `onTransfer: (e) => events.push(e.phase)` type-checks.
- **Inline `settings.middleware` callbacks in `defineApis` are typed** like those of
  `defineApi({ middleware })`; they were implicit `any`.
- **A config type error shows its reason first.** `ConfigTypeError<M>` has a property named
  `apixa config error: M`, so the compiler message starts with the reason. The old
  `"apixa config error"` property is still there.
- **Lists keep their type under `strict: false`.** With `strictNullChecks` off, a plain `getAll()`
  was typed as a page object (`{ data }`) instead of an array. It is an array again, as with
  `strict: true`; a resource with `paginationConfig` still returns its page type. Code that was
  written against the wrong page type under `strict: false` needs its type fixed.

### Fixed

- **`apixa/react` declarations compile with `@tanstack/react-query` 5.108 and later** (React 19,
  `skipLibCheck: false`). `GeneratedInfiniteQueryOptions` was derived from an instantiation of
  `infiniteQueryOptions`, and newer TanStack overloads constrain its third type parameter to a
  `unique symbol`, which failed with TS2344 inside the package's own `.d.ts`. The type is written out
  and is mutually assignable with the old one.
- **A `..` segment in a definition path is a `ConfigError`.** A resource or operation `path` such as
  `/../../admin` was sent as written, so the URL parser resolved the request out of the `baseURL`
  prefix (`http://x/api` + `/items/../../admin` reached `http://x/admin`). `defineApi()` and
  `defineApis()` now throw when the client is built, naming the key and the path, for `..` and its
  percent-encoded forms (`.%2e`, `%2e.`, `%2e%2e`, any case), with `/` or `\` as the separator. A
  segment that only contains dots among other characters (`/v1..2`, `/..hidden`) is still accepted.
  Path parameter values are not affected by this change.
- **A resource, operation or API named `__proto__`, `constructor` or `prototype` is a
  `ConfigError`.** A `__proto__` resource read from JSON replaced the client's prototype and vanished
  from its keys. `defineApi()` and `defineApis()` now refuse the three names when the client is built,
  the same names Core already refused as option keys. Rename the resource or operation (#171).
- **A path-parameter value of `.` or `..` is a `ValidationError`.** `getById("..")` was sent as
  `/users/..`, which the URL parser resolves to the parent path. The value, and its percent-encoded
  forms (`%2e`, `%2e%2e`, `.%2E`, any case), is now refused before any request is sent, mocked or
  live. Encoding cannot help: `%2e%2e` is a dot segment too. A value that only contains dots among
  other characters (`...`, `v1.2`, `a%2e%2eb`) is encoded and sent as before (#172). Tests now pin
  that a literal `{id}`, `:id` or `%2e%2e` inside a value is encoded, never interpreted (#173).
- **An `idKey` of `__proto__`, `constructor` or `prototype` is a `ConfigError`.** For a resource and for a
  `mock`. The mock store read the inherited member as the identity of every record, and `create` failed.
- **`apixa validate` and `apixa generate` follow every rule of the contract specification.** `validate` now
  reports what used to crash the planner (a missing `responses`) or fail inside a generator tool (a keyword
  without its `type`: `APX085`). New rejections, each with a code and a pointer: a missing or numeric
  `info.title` or `info.version`, a value of the wrong type (`required: "yes"`), a response without
  `description`, a field beside an object `$ref`, `builtin` together with `name`, a body on `delete`, a
  missing `x-apixa.profile`, an unknown OAuth flow, an invalid `envelope` or `pagination` value, a nullable
  query parameter, a reference that leads into data instead of to a schema or component (`APX006`), an
  unknown field in `contact`, `license`, a server variable or an OAuth flow, and any broken rule in a
  component that no operation uses. `apixa export` checks its document with the same reader, so it now
  refuses a nullable query parameter and a tuple with a rest element too (`APX308`).
- **Generating never reads a file or a URL that a contract names.** `openapi-typescript` followed an external
  `$ref` in example data or in an overridden path parameter, an `externalValue` and a
  `discriminator.mapping`. A reference is now refused, and example data that points outside is left
  out of what the tools read, `<name>.openapi.json` included.
- **Generated clients import `apixa`.** The client module and adapter that the contract generator
  writes imported the private `@apixa/core`; they import the published `apixa` (the adapter imports
  nothing).

### Added

- **Contract names that are not TypeScript identifiers.** `list-users`, `v1.items` and `class` are accepted
  and become `list_users`, `v1_items` and `class_` in the generated client. The wire keeps the contract's
  names, `<name>Names` maps each changed name to its original, and two names that become one are an error.
- **`apixa validate` and `apixa generate`.** Two more commands of the `apixa` bin, beside `export`.
  `apixa validate <contract>... [--name <identifier>]` checks `.yaml`, `.yml` or `.json` OpenAPI contracts against the Apixa
  profile. `apixa generate <contract> [-o <dir>] [--name <identifier>]` writes a typed client
  (`<name>.api.ts` with its types and validators) and `<name>.openapi.json`, the contract without
  `x-apixa` and other extensions, to `./generated` by default. `generate` needs the optional peers
  `ajv`, `ajv-formats`, `esbuild`, `openapi-typescript` and `typescript`; a missing one is named, one
  that does not load is `APX203` (running `generate` needs TypeScript 5; its output compiles with 7 too), and
  `import "apixa"`, `export` and `validate` load none of them. Exit codes: 0 done, 1 the contract or a
  tool failed, 2 the command line is wrong.
- **`apixa generate -b laravel|express|fastapi`.** Also generates a backend from `<name>.openapi.json`
  into `<dir>/<backend>/` by running OpenAPI Generator (`php-laravel`, `nodejs-express-server`,
  `python-fastapi`), pinned to 7.28.0 (`--generator-version x.y.z` overrides it). Express and FastAPI
  are beta in OpenAPI Generator and print a notice. `php-laravel` and `python-fastapi` 7.28.0 cannot
  handle a response status range such as `2XX`; the command warns when the contract has one. Apixa does not install OpenAPI Generator or Java:
  a missing one is reported with the install command. `-b django` is refused: no reliable generator
  exists.
- **Development warnings.** Printed once per cause with `console.warn`, only where
  `process.env.NODE_ENV` exists and is not `"production"`; they change no behavior. A custom operation
  named like a builtin (`update`, `patch`, `getById`, `delete`, `exists`) with its own path and no
  `:id` keeps the builtin call shape `(id, body, options?)`, which the warning names. Two different
  resources that use the same `queryKey` in `apixa/react` share one cache entry, which the warning names.
- `ApiError.toJSON()`: the fields that hold a value plus the message. It leaves out the request, the
  response and transfer checkpoints, and reduces `cause` to its name and message, so
  `JSON.stringify(error)` is safe to log.

## [3.0.0] — Stable v3

The first stable v3 release. Everything below is relative to `2.0.0`, the previous stable release,
and consolidates the published `3.0.0-rc.0` and `3.0.0-rc.1` prereleases with the fixes that
followed them. Upgrade with [Migrating from Apixa v2 to v3](./docs/guides/migrations/v2-to-v3.md).
Apixa is still one public npm package, `apixa` (ESM, Node.js 22+). `react`, `@tanstack/react-query`
and `zod` remain optional peers.

### Breaking changes and migration requirements

- **Built-ins consolidated (16 → 13).** `getBySlug`, `upsert` and `search` are no longer generated,
  selected by presets or executed by the mock. _(rc.0)_
- **Positional detail writes.** `update(id, body, options?)` and `patch(id, body, options?)`, also for
  `apixa/react` mutations and optimistic updaters (`[id, body, options?]`). A missing `body` throws
  `ValidationError`. _(rc.0)_
- **One `middleware` object.** `middleware`, `requestMiddleware`, `responseMiddleware` and
  `errorMiddleware` became `middleware: { onRequest?, onAttempt?, onAttemptResponse?, onResponse?,
onError? }`, composed root → resource → operation. _(rc.0)_
- **Declarative operations derive `kind` from `method`.** Reads take `(options?)`; writes take
  `(body, options?)` unless `hasBody: false`. A mismatched `kind` is rejected. _(rc.0)_
- **Flat `ApiState`.** `ApiState` maps resource names to entities (`{ products: Product }`). The
  `entity` / `list` / `query` / `operations` wrapper, `ResourceState` and `OperationState` are removed;
  custom operation payload types come from each operation's `schema`. _(rc.0)_
- **Per-call option boundaries.** Per-call `responseType` and `redirectOrigins` are removed (they stay
  on operation definitions and `ctx.request`). A per-call `maxResponseSize` may only tighten. _(rc.0)_
- **Pagination keys.** Resource `pagination` is a `ConfigError`: use resource `paginationConfig`,
  operation `pagination` and call `options.pagination`. `PageResult` is now the page type (the union
  is `PaginatedResult`). _(rc.0)_
- **Strict shapes.** `slice` follows `Array.prototype.slice` and is a `ConfigError` together with
  `pagination`. An invalid collection shape raises `ResponseShapeError` instead of becoming `[]`. _(rc.0)_
- **`defineMockApi()` removed.** This shipped in the published `3.0.0-rc.1`. `defineApi()` with an
  inline `mock` (records, a provider, or a named dataset) is the single way to define a resource;
  `apixa/mocking` provides dataset infrastructure only. Mock errors are `MockError`; an invalid
  `slice` is a `ConfigError`. The removed symbols are listed under
  [3.0.0-rc.1](#300-rc1--inline-mocking-advanced-settings-and-entityerror-schemas). _(rc.1)_
- **React query identity.** Per-call `headers` and `meta` are no longer part of a query key or of
  dehydrated state. Queries that differed only by a per-call header now share one cache entry: move a
  value such as a locale to `scope` or `keyParts`. Values TanStack would hash as `{}` throw instead of
  silently sharing an entry (see below). `infinite.query` is accepted only where `RequestOptions` is
  the first argument (`getAll`, `findFirst`, `count`, custom reads); `getById`, `getMany` and `getBy`
  use `infinite.args`.
- **Multipart `createMany` field names.** `fileFields` aliases and `multipart.jsonFields` now apply to
  each item, as they already did for `create`: an aliased file is sent as `items[0][profile_image]`
  instead of `items[0][avatar]`, and each `jsonFields` entry is one JSON part per item. Backends that
  matched the old names must be updated.
- **Bulk file-rule paths.** `fileFields[field].min` / `max` count each `createMany` record on its own,
  and a violation names the record (`$[1].docs` instead of `$.docs`).

### Added (backward-compatible)

- **Schemas and validation.** Standard Schema V1 `schema: { body?, query?, response? }` on built-in
  and declarative operations, `SchemaValidationError` (`phase: "body" | "query" | "response"`),
  `emptyResponse` for empty-body operations, and the optional `apixa/validation` subpath (`zod` peer).
  _(rc.0)_
- **Advanced settings.** `settings` on `defineApis`, `defineApi` and resources, resource entity and
  error schemas, `inspectSettings`, and typed same-scope conflict detection
  ([ADR-008](./docs/decisions/008-unified-advanced-settings.md)). `defineApi()` infers entities
  from `createResource<T>()`. _(rc.1)_
- **Requests.** `timeout` as `number | { total?, perAttempt? }`; `retry` `backoff` (`"exponential"` |
  `"linear"`) and `jitter` (`"full"` | `"equal"` | `false`); client-wide `queryArrayFormat`,
  `query: { nulls, emptyArrays, booleans }` and `querySerializer`; `onAttempt` / `onAttemptResponse`
  middleware hooks. _(rc.0)_
- **Responses.** `response: { unwrap, parse, validate }` with per-layer `false` opt-out,
  `ApiResponse.source` with the raw parsed payload, and guarded key transforms (`KeyTransformConfig`,
  `TransformError`). _(rc.0)_
- **Pagination.** Per-operation `pagination` (page, cursor and the new `"offset"` strategy), optional
  page metadata, `pageBase`, `defaultPageSize` / `maxPageSize`, `buildRequest`, `parseList` and the
  navigation helpers `nextPageInput` / `previousPageInput` / `paginationContextKey`, with the same
  contract on live and mocked resources. _(rc.0)_
- **Built-in contracts.** `getMany` verifies ids against `idKey`, keeps input order, supports local
  `sortBy`, and `getMany([])` sends nothing; `count()` normalizes numbers, digit strings and common
  envelopes. _(rc.0)_
- **Mocking.** Inline `mock` on any resource with optional per-operation `mock` handlers; datasets,
  seeding, reset and virtual files work through the same `defineApi()` client. _(rc.1)_
- File handling, advanced transfers and the `apixa/react` TanStack Query integration from `2.0.0` are
  carried into v3 with the v3 call contract; their corrected behavior is listed below.

### Runtime behavior changes

- **Retries.** `PUT` and `DELETE` are retryable by default alongside `GET`, `HEAD` and `OPTIONS`;
  the default jitter is `"equal"`. _(rc.0)_
- **Serialization and validation.** A mocked request is judged by the same encoding rules as a live one
  (`BigInt`, cycles, invalid `Date`, `NaN`, `Map`, class instances, a `File` under `dataFormat: "json"`,
  raw bytes in a file field fail with `SerializationError` before any record changes). Raw bytes inside
  a body get one clear `SerializationError`. `ctx.request({ dataFormat })` with an unknown value is a
  `ConfigError`. `ctx.request()` with a method that contradicts the operation's `kind` rejects instead
  of throwing synchronously.
- **Mocked writes.** A builtin write with a raw body (`Uint8Array`, `Blob`, `FormData`, a stream, …)
  is refused with `MOCK_INVALID_INPUT` instead of storing a meaningless record.
- **Presigned security.** A presigned call no longer returns the caller's abort reason (which could
  contain the signed URL) in `error.cause`, `error.request.signal.reason`, `onTransfer` abort events or
  a streamed download's error. Ordinary requests keep the reason as `error.cause`.
- **Error messages.** Response-limit failures describe the response (`Response validation failed: …`)
  with the same `ValidationError`, code and `violations`.
- **Cache invalidation.** Advanced create, update and delete cache sync also invalidates infinite
  lists.
- **Optimistic updates.** Updaters are all prepared before anything is written: a throwing updater
  leaves cache and registry untouched and no request is sent. Overlapping targets hold one layer per
  cache entry, so rollback is complete.
- **SSR.** `dehydrate` omits a query whose data contains a `Blob`, `ArrayBuffer`, `SharedArrayBuffer`,
  `ReadableStream`, `FormData` or any `ArrayBuffer` view at any depth (up to 16), and skips cycles
  instead of throwing.

### Types and documentation

- Typed inline mock data accepts array fields (records are inferred `readonly`), keeps tuple
  positions and length, and keeps `Map`, `Set`, binary values and class instances, including classes
  with private members. Wrong element types and literals outside a union are still errors.
- `createResource<T>()` checks `mock` and `schema.response` against `T`, and `mock: { idKey }` that
  differs from the resource `idKey` is a type error. This is compile-time only and can surface a
  latent mismatch.
- New and revised guides: [Middleware](./docs/guides/features/middleware.md),
  [production file handling](./docs/guides/features/production-file-handling.md) (exact
  multipart wire names, upload-progress meaning, tested runtimes), and the mock / TanStack reset,
  retry and idempotency contracts. Cross-system integration tests cover Core, Mocking, Files and
  TanStack together.

### Intentional limitations

- A mocked write refuses nested files with `MOCK_INVALID_INPUT`; declare top-level file fields.
- `resetMock()` never touches a `QueryClient`, and `queryClient.clear()` never touches mocks. Reset the
  mock first, then the queries.
- The mock receives `Idempotency-Key` but does not deduplicate, and Core never retries a mocked call. A
  TanStack retry of a mocked write that committed and then failed writes again.
- Typed arrays and `Buffer` in a query key are hashed by content, so a large one costs time
  proportional to its size (INT-004, deferred).
- Verified runtimes are Node.js 22 and 24, Chromium, the Vercel Edge Runtime and workerd, with React
  18 and 19. Firefox, WebKit, Deno, Bun and React Native are not verified.

### Detailed notes: fixes after 3.0.0-rc.1

- **React, cache identity and SSR (#140–#144):** per-call `headers` and `meta` are dropped from query
  keys and dehydrated state; `syncCacheAfterCreate` / `Update` / `Delete` also invalidate
  `keys.infinites()`; `keyParts` get the same binary checks as generated keys, and a normal query
  rejects `keyParts` that contain its own `presigned.url`; `infinite.query` is rejected for
  `getById`, `getMany` and `getBy` (use `infinite.args`); `dehydrate` walks data to depth 16 and omits
  queries with nested binaries or typed-array views; optimistic updates prepare every updater before
  committing one layer per cache entry.

- **Docs, mocking:** the reset contract with TanStack Query (`resetMock()` never touches a
  `QueryClient` and `clear()` never touches mocks; reset the mock first, then the queries) and the
  retry and idempotency behavior of mocked writes (Core never retries a mock; a write that committed
  and then failed is written again by a TanStack retry; `Idempotency-Key` is received but not used to
  deduplicate) are now documented and pinned by cross-system integration tests. No runtime change.
- **Types:** typed inline mock data (`defineApi<State>()`, `createResource<T>()`) now accepts array
  fields. Records are inferred `readonly`, and a readonly array never matched a mutable `T[]`, so any
  array-valued field (`tags: []`, a list file field such as `docs: ["mock-file://…"]`) was a
  "mock data does not match the declared entity type" error and needed a cast. Only `readonly` is
  dropped for the comparison: a wrong element type or a literal outside a union is still an error.
  Tuple fields (`[string, number]`, optional and rest elements, nested tuples) are now accepted too
  and keep their positions and length. Map, Set, binary values and class instances, including ones
  with private members, keep their own type. No runtime change.
- **Types:** a resource built with `createResource<T>()` now has its `mock` data and `schema.response`
  checked against `T`, exactly like an entry of `defineApi<ApiState>()` already was. Before, a
  mismatched mock (`id: 1` for an entity with string ids) compiled silently for `createResource`.
  This is a compile-time tightening only: it can surface a latent mismatch in existing code.
- **Types:** `mock: { idKey }` that names a different field than the resource `idKey` is now a type
  error. Construction already threw `ConfigError` for it.
- **Function operations:** `ctx.request()` with a method that does not match the operation's `kind`
  now rejects (a rejected promise, like `ctx.transfer()`) instead of throwing synchronously, so
  `ctx.request(...).catch(...)` sees the `ConfigError`.
- **Files:** a `createMany` body sent as multipart now applies `fileFields` aliases and
  `multipart.jsonFields` to every item, like `create` does. Before, aliases and `jsonFields` were
  skipped for array bodies: with `fileFields: { avatar: { name: "profile_image" } }`, `create` sent
  `profile_image` but `createMany` sent `items[0][avatar]`. **Observable wire change:** items now use
  `items[0][profile_image]`, and a `jsonFields` entry becomes one JSON part per item. Backends that
  worked around the old names must be updated. Resources without aliases or `jsonFields` are unchanged.
- **Files:** per-field file rules (`fileFields[field].min` / `max`) now count each record of a
  `createMany` on its own. Before, files were counted across the whole request, so
  `docs: { max: 1 }` rejected two records that held one file each. A violation names the record
  (`$[1].docs`) instead of `$.docs`. `fileLimits` (`maxFiles`, `maxTotalSize`, `maxBodySize`) still
  count the whole request, single-record writes are unchanged, and only the builtin `createMany` is
  read as a list of records: custom operations with an array body keep request-wide counting. Live and
  mocked resources behave the same. Code that matched `error.violations[].path === "$.docs"` for a
  bulk write must use the record path.
- **Files, mocking:** a mocked request is now judged by the same encoding rules as a live one. Before,
  `BigInt`, circular values, an invalid `Date`, `NaN` / `Infinity`, a `Map` or class instance, a
  function or symbol, a `File` under `dataFormat: "json"`, a `File` inside a `jsonFields` entry, and raw
  bytes in a file field were accepted by a mocked resource (raw bytes were stored as-is in the record)
  and rejected with `SerializationError` once the real request ran. They now fail the same way on both,
  before any record, id or virtual file changes. A test that passed against a mock with such a body
  now fails and shows the bug the real request would have hit.
- **Files:** raw bytes (`Uint8Array`, `ArrayBuffer`, typed arrays, `DataView`, `Buffer`,
  `SharedArrayBuffer`) inside a body are rejected with one clear `SerializationError` (path, type, "wrap
  the bytes in `new Blob([bytes])`") whether or not the body also holds a `File`; before, the text said
  `as JSON` or `as multipart/form-data` depending on a sibling. A raw `Uint8Array` / `Blob` as the whole
  body is still valid. Message text changed; the class, code and path did not.
- **Files, mocking:** a builtin write on a mocked resource with a raw body (`Uint8Array`, `ArrayBuffer`,
  `Blob`, `FormData`, `URLSearchParams`, a stream) is refused with `MOCK_INVALID_INPUT`. Before it stored
  a meaningless record such as `{ "0": 1, "1": 2 }`. Nested files in a mocked write keep their explicit
  `MOCK_INVALID_INPUT` refusal (documented in `docs/architecture.md`).
- **Files, security:** a presigned call no longer hands the caller's abort reason back. Aborting with a
  reason that contains the signed URL (or a part of it) used to put it in `error.cause`, in
  `error.request.signal.reason`, in the `reason` of the `onTransfer` abort event, and, for a streamed
  download, in the stream's error and the request attached to it. Those are now clean; the error
  class, code, cancellation and event phases are unchanged. A transport error that fails a presigned
  stream while it is read is reported as `Presigned request failed.` Ordinary requests keep the
  caller's reason as `error.cause`.
- **React, cache identity:** a `DataView`, `SharedArrayBuffer`, `URLSearchParams`, `Map`, `Set`,
  `WeakMap`, `WeakSet`, `Headers`, `Request` or `Response` in a query's `args`, `query` shorthand or
  `keyParts` (at any depth) now throws, like a `Blob` or `ArrayBuffer` already did. TanStack hashes
  each of them as `{}`, so two different values silently shared one cache entry and returned each
  other's data. Valid keys are unchanged; typed arrays and `Buffer` are still accepted.
- **React, SSR:** `dehydrate` now leaves out query data that is or contains a `SharedArrayBuffer`, like
  an `ArrayBuffer` (it serialized as `{}`).
- **Mocking:** a presigned call on a mocked resource keeps its explanation (`… cannot send a presigned
request on a mocked resource …`, `MOCK_UNSUPPORTED`) instead of the generic `Presigned request
failed.`. It names only the resource and operation; any other error of a presigned call is still
  redacted.
- **Files:** `ctx.request({ dataFormat })` (and a protocol step) with anything but `"json"` or
  `"multipart"` is now a `ConfigError` on live and mocked resources. Before, it silently fell back to
  the automatic choice. Valid values and generated operations are unchanged.
- **Files:** a response-limit failure (`maxResponseSize`, `responseAccept`) now reads `Response
validation failed: the body is larger than maxResponseSize (10 bytes, at least 12 bytes)` instead of
  `File validation failed (1 violation): RESPONSE_TOO_LARGE at $`. Same `ValidationError`, `VALIDATION`
  code and `violations`; only the message changed.
- **Docs:** the contract for a string in a declared file field (a stored reference: typed out,
  tolerated at runtime, never uploaded or fetched), the violation-path convention (keys as sent), and
  the exact wire-only limitation of the mock (a `Date` with its own throwing `toJSON`; a `Proxy`) are
  now written down. No type or path changed.

### Detailed notes: documentation and tests after 3.0.0-rc.1

- **Files documentation, final pass (no behavior change).** The [production file-handling
  guide](./docs/guides/features/production-file-handling.md) now states, from the current
  wire output: how arrays, single-file arrays, empty arrays, `null` items, arrays of objects, aliases
  (including that `docs[]` is right only for an all-file array), `multipart.arrays` and `jsonFields` are
  sent, and that conventions differ between backends; what upload progress measures (bytes pulled
  from the body, not server receipt; one event for an in-memory body on Node 24; cancellation
  semantics; upload versus download guarantees); that header providers and `onRequest` middleware run
  before file validation; retries and timeouts for uploads; the mock's treatment of undeclared and
  nested files; and which runtimes are exercised (Node 22/24, Chromium, Vercel Edge, workerd) and which
  are not (Firefox, WebKit, Deno, Bun, React Native).
- **Memory figures relabelled.** The v1.8.0 measurements came from `scripts/measure-file-memory.mjs`,
  removed in #124. A fresh-process re-run did not reproduce its raw-`Blob` and `FormData` rows, so
  the guide no longer quotes them or says a raw `Blob`/`FormData` upload is memory-bounded in Node; it
  lists only what tests assert (lazy slices of at most `chunkSize`, one hashed slice, bounded
  concurrency, no read or copy of a `Blob` by Apixa).
- New tests: `multipart-wire-contract` (golden part names, values, file names, types and bytes for
  `create`, `update`, `patch` and `createMany`, including the footgun cases), `upload-progress-meaning`
  and `file-request-order`; `data-format-validation` now inspects the sent body instead of only
  asserting that a call resolved.
- New [Middleware](./docs/guides/features/middleware.md) guide. The handler-result limitation
  in the [Mocking guide](./docs/guides/features/mocking.md#response-contract) now records why
  the compile-time check stays out, and shows the return-annotation workaround.
- `tests/docs` type-checks the README and guide examples; `tests/core/live-mock-conformance.test.ts`
  runs the 13 built-ins against a fake HTTP backend and an inline mock; `pnpm check:api` fails if a
  retired `defineMockApi` symbol is exported again and checks the imports of every human guide.

## [3.0.0-rc.1] — Inline mocking, advanced settings and entity/error schemas

Published prerelease (2026-12-04, npm dist-tag `experimental`). Superseded by `3.0.0`.

- **`defineMockApi()` removed.** `defineApi()` with an inline `mock` (records, a provider, or a named
  dataset) is the single way to define a resource; `@apixa/mocking` now provides dataset
  infrastructure only. Removed: `defineMockApi`, `MockApiError`, `MockApiErrorCode`, `MockingErrors`,
  `InvalidSliceError`, and the adapter types (`MockApi`, `MockApiConfig`, `MockApiConfigInput`,
  `MockApiResourceInput`, `MockResourceConfig`, `MockResource`, `MockOperationContext`,
  `MockOperationFn`, `MockOperationValue`, `MockResourceDefaults`, `MockSlice`, `Page`, `CursorPage`,
  `OffsetPage`, `PaginationConfig`, `PageParams`, `ResourceInput`). Every `apixa/mocking/*` subpath
  is unchanged. Errors are `MockError`; an invalid `slice` is a `ConfigError`. See
  [Migrating from Apixa v2 to v3](./docs/guides/migrations/v2-to-v3.md#definemockapi-removed)
  and [public-api.md](./docs/public-api.md#v300-breaking-removal-definemockapi).
- Adds `settings` on `defineApis`, `defineApi` and resources, resource entity and error schemas,
  `inspectSettings`, and typed same-scope conflict detection. See
  [ADR-008](./docs/decisions/008-unified-advanced-settings.md).
- `defineApi()` infers entities from `createResource<T>()`.

## [3.0.0-rc.0] — Coordinated Core architecture overhaul

See [Migrating from Apixa v2 to v3](./docs/guides/migrations/v2-to-v3.md) for upgrade examples.

### Breaking changes & removals

- **Built-in consolidation (16 → 13):** Removed `getBySlug`, `upsert`, and `search` from generated
  resource clients, presets (`"all"`, `"crud"`, `"read"`), and `MockStore` built-ins.
- **Positional `body` on detail writes (ADR-007):** `update(id, body, options?)` and
  `patch(id, body, options?)` take a positional `body` argument and trailing `options` across Core,
  `apixa/react` mutations/optimistic updaters (`[id, body, options?]`), and `defineMockApi`. Passing
  no `body` throws `ValidationError` at runtime.
- **Unified `middleware` with attempt hooks:** Consolidated `middleware`, `requestMiddleware`,
  `responseMiddleware`, and `errorMiddleware` into `middleware: MiddlewareHooks`
  (`{ onRequest?, onAttempt?, onAttemptResponse?, onResponse?, onError? }`) at root, resource, and
  operation layers, composing hook arrays `root → resource → operation`.
- **Declarative custom operation arguments & `kind` derivation:** Declarative HTTP operations derive
  `kind` from `method` (rejecting mismatched `kind`); reads take `(options?)`, writes default to
  `hasBody: true` unless `hasBody: false` is set.
- **Per-call `RequestOptions` boundaries (ADR-007):** Removed per-call `responseType` and
  `redirectOrigins` (they remain operation-definition and `ctx.request` settings). Per-call
  `maxResponseSize` may only tighten an operation's configured limit.
- **Strict `slice` and `ResponseShapeError`:** `slice` now uses standard `Array.prototype.slice`
  semantics and throws `ConfigError` when combined with `pagination`. Invalid collection shapes
  raise `ResponseShapeError` instead of coercing to `[]`.

### Schemas, `emptyResponse`, and flat `ApiState` (ADR-006 & ADR-007)

- **Breaking:** `ApiState` is a map of resource name to entity (`{ products: Product }`).
  `ResourceState`, `OperationState` and the `entity` / `list` / `query` / `operations` wrapper are removed.
  Custom operation payload types now come from each operation's runtime `schema`.
- Added `schema: { body?, query?, response? }` (Standard Schema V1) on built-in and custom declarative
  operations, `emptyResponse` marker (`import { emptyResponse } from "apixa"` for `Promise<void>`
  empty-body operations), `SchemaValidationError` (`code: "VALIDATION_ERROR"`,
  `phase: "body" | "query" | "response"`), and the optional `apixa/validation` subpath (`defineApi`, `z`;
  optional peer `zod`). `response.parse` and `schema.response` are compatible (`response.parse` runs
  before `onResponse`, and `schema.response` runs after `onResponse` and before final built-in
  structural/pagination checks). See [ADR-006](./docs/decisions/006-operation-schema-and-simplified-api-state.md),
  [ADR-007](./docs/decisions/ADR-007-apixa-v3-unified-api-contract.md), and the
  [schemas guide](./docs/guides/features/schemas.md).

### Added

- **Pagination architecture:** resource `paginationConfig` (resource `pagination` is rejected with
  `ConfigError`; `pagination` is the operation-level key and `options.pagination` / `options.query`
  carry call-time logical inputs), the `"offset"` strategy, optional metadata (`pageCount`, `hasMore`, `nextOffset`,
  `previousOffset`, `previousCursor`), `pageBase`, `defaultPageSize` / `maxPageSize`, logical-input
  validation and collision detection shared by live and mock calls, `buildRequest` (query / body /
  headers), `parseList` with `{ status, headers, request }`, pure navigation helpers `nextPageInput` /
  `previousPageInput` / `paginationContextKey`, `OffsetPage` for `defineMockApi`, and
  `docs/guides/features/pagination.md`. Breaking for TypeScript: `PageResult` is now the page contract
  (the union is `PaginatedResult`); result types carry optional metadata; custom mappings may omit `total`;
  `laravel-paginator` cursor results include `previousCursor`.
- **Built-in `getMany` and `count` contracts (ADR-007):** `getMany([])` fast-paths with zero network
  or mock requests (`skipped: true` on `{ full: true }`), enforces strict ID membership against
  `idKey` with input-order preservation (allowing page subsets when paginated while rejecting unexpected `extraIds` and `duplicateIds`), and supports local `options.sortBy`. `count()` normalizes
  non-negative safe integers, digit strings, and `{ count }`, `{ total }`, `{ data }`, `{ records }`, `{ quantity }`, `{ numberOfUsers }`, or `{ statistics: { count } }` envelopes.
- **Retries and timeouts (ADR-007):** Default retryable methods include `PUT` and `DELETE` alongside
  `GET`, `HEAD`, and `OPTIONS`; `retry` adds `backoff: "exponential" | "linear"` and `jitter: "full" | "equal" | false` (default `"equal"`); `timeout` accepts `number` or `{ total?, perAttempt? }`.

- **Query serialization config:** Client-wide `queryArrayFormat` (`"repeat"` | `"comma"` |
  `"brackets"`), `query` (`{ nulls, emptyArrays, booleans }`), and `querySerializer` with nested
  bracket encoding and `SerializationError` on invalid values or depth > 64.
- **Response pipeline & `source` preservation:** Layered `response: { unwrap, parse, validate }`
  (with `false` opt-out per layer) and `ApiResponse.source` preserving raw parsed payloads.
- **Transform guards & `TransformError`:** `KeyTransformConfig` (`exclude`, `preserve`, `maxDepth`)
  with cycle/collision/depth detection raising `TransformError`.
- **Per-operation pagination:** `pagination` (`true`, `"page"`, `"cursor"`, `"offset"`, preset shorthands, or
  mapping objects) inherited by `getAll` (`pagination: false` opts out) and opt-in on `getMany` and
  declarative custom operations, with complete page/cursor/offset envelope validation.
- **Root & Core exports:** Exported `emptyResponse`, `LayerOptions`, `QueryOptions`, `ResponseOptions`,
  `ResponseHookContext`, `AttemptMiddleware`, `AttemptContext`, `AttemptResponseMiddleware`,
  `AttemptResponseContext`, `TimeoutOption`, `ResolvedTimeout`, `RetryBackoff`, `RetryJitter`,
  `BatchResponse`, `SkippedBatchResponse`, `GetManyOptions`, `GetManySort`, `SchemaPhase`,
  `ApiState`, `ApiStateOf`, `PageResult`, `ResolvedPagination`, `PaginationMode`, `PaginationQueryOf`,
  `KeyTransformConfig`, `TransformKeys`, `ConvertKey`, `MockStorageOptions`, `MockFileFilter`,
  `MockFileFixture`, `MockFileFixtures`, `MockFixtureRef`, `OperationMockHandler`,
  `OperationMockContext`, `MockStoreHandle`, `MockFilesHandle`, `ExtendedBuiltinOpName`,
  `RetryHookContext`.

---

`apixa@1.0.0-rc.0` is the historical baseline for the `1.0.0-rc` notes below; `apixa@2.0.0` was the first published stable release. Later repository milestones
(v1.1.0 files, v1.2.0 downloads, v1.3.0 progress/streaming, v1.4.0 validation, v1.5.0 mock storage,
v1.6.0 framework files, v1.7.0 advanced transfers, v1.8.0 hardening, v1.8.1 Laravel playground) are
documented by their frozen contracts in [`versions/`](./versions/) and the dated log in
[`docs/story.md`](./docs/story.md); they are not duplicated here.

## Historical notes — v0.9.0 to 1.0.0-rc.0

These notes were collected under an "Unreleased" heading before `1.0.0-rc.0` and shipped in that
prerelease and in `2.0.0`.

### Security — errors no longer expose credentials to logs

- `@apixa/core` — `ApiError.request` and `.response` (which carry the outgoing `Authorization` and API-key
  headers and the request body) are now non-enumerable. They stay readable (`error.request.headers`,
  middleware and handlers are unchanged), but `console.log(error)`, `util.inspect`, `JSON.stringify` and
  error reporters that copy enumerable properties no longer print bearer tokens, API keys or request
  payloads.

### Added — release-candidate verification

- `pnpm check:api` compares every public entry's runtime exports, declarations and a committed snapshot
  (`tests/facade/public-exports.snapshot.json`) and checks that documented imports exist.
- `pnpm verify:browser` runs real Chromium against the Next.js SSR example (production and development):
  server HTML, hydration without warnings or refetches, shared cache, mutations and invalidation,
  `ApixaProvider` stability, a native TanStack provider, request isolation.
- `pnpm verify:edge` runs the packed facade in `workerd` (Cloudflare Workers, no `nodejs_compat`) and the
  Vercel Edge Runtime. `pnpm verify:publish` is a read-only npm account/scope check with dry-run publishes.
- The architecture checker now also rejects Node globals and local paths in edge-safe built output and any
  Core class defined outside Core's build, and its failure detection is itself tested.
- All four manifests set `publishConfig` (`access: public`, `tag: next`), `repository`, `homepage`, `bugs`.
- The `full: true` error says "Apixa React hooks" instead of "TanStack hooks" (same condition, same type).

### Added — unified `apixa` facade and `@apixa/react`

- `apixa` is a facade over `@apixa/core`, `@apixa/mocking` and (optional peer) `@apixa/react`: a
  curated framework-independent root plus `apixa/core`, `apixa/mocking`, `apixa/mocking/register`,
  `apixa/mocking/datasets[/<name>]`, `apixa/mocking/node`, `apixa/react` and `apixa/react/advanced`.
  It re-exports (never bundles) the packages, so `apixa/*` and `@apixa/*` share one runtime.
- `@apixa/react` — `ApixaProvider`, an Apixa `QueryClient` (TanStack's, with `staleTime`, `gcTime`,
  `retry`, `networkMode`, `meta` shorthands), `ApixaHydrationBoundary` and `dehydrate`. `QueryClient`
  and `dehydrate` are also exported from the React-free `@apixa/react/advanced`, so a Server Component
  can build a request-scoped client, prefetch and hydrate. TanStack's `QueryClientProvider` still works.

### Changed — packaging

- `@apixa/tanstack-query` is renamed `@apixa/react` (never published under the old name). Its entries
  are one code-split build, and its Core peer is `^1.0.0-rc.0` rather than an exact pin.
- `@apixa/core`, `@apixa/mocking`, `@apixa/react` and `apixa` share version `1.0.0-rc.0` and require
  Node.js 22+. The `apixa/tanstack-query*` aliases are gone.
- A named mock dataset without registration now tells users to import `apixa/mocking/register` (or
  `@apixa/mocking/register`).
- Private `@apixa/internal-shared` holds the framework-neutral resource-key and operation-classification
  helpers. `pnpm check:architecture` enforces the package boundaries.

### Added — mock handlers for custom declarative operations

- `@apixa/core` — a custom declarative operation accepts an optional `mock` handler,
  `({ records, store, params, query, body, signal }) => result` (sync or async), that defines its
  behavior on a **mocked** resource. It lives on the operation (no second registry), is typed from
  the resource's mock records, the operation path, and `defineApi<Meta>()` body/query/response, and
  is ignored on live resources. Without a handler a mocked custom operation still rejects with
  `MOCK_UNSUPPORTED`; it is never guessed from its URL. `store` is a small copy-in/copy-out view of
  the resource's own store (`get`, `exists`, `list`, `create`, `update`, `patch`, `delete`);
  `records` is a lazy snapshot. New types `OperationMockHandler`, `OperationMockContext`,
  `MockStoreHandle`. `mock` on a builtin or a `run` operation is a config error.
- `defineApi<T>()` with metadata operations plus a context-sensitive handler no longer reports the
  metadata operations as missing.
- `defineApis` keeps each backend's mock record and path-parameter types in handlers. Operation
  response metadata describes the raw handler result; Core applies response key transforms to the
  public result, so handlers do not need casts for transformed keys.
- A request aborted while an async mock provider is loading no longer starts its custom handler
  after loading completes.

### Fixed — Mocking stabilization for v1.0.0

- `@apixa/core` — a declarative custom operation on a mocked resource (`{ kind, method, path }`) is
  no longer guessed from its URL. `GET /stats` used to run `getById("stats")` and `DELETE /purge`
  used to delete the record `purge`; both now reject with `MOCK_UNSUPPORTED` naming the operation,
  and the store is untouched. Builtin overrides and function operations (`ctx.request`) are unchanged.
- `@apixa/core` — mock writes reject the keys `__proto__`, `constructor` and `prototype` at any
  depth (`MOCK_INVALID_INPUT`), and filters, `search`, `findFirst` and `getBy` read own properties
  only. `patch` with `{"__proto__": …}` used to change the stored row's prototype.
- `@apixa/mocking` — `@apixa/core` is now a **peer dependency** (`^0.1.0`) instead of a pinned
  dependency, so a second Core copy is no longer installed. `register` also stores its loader in a
  process-wide slot, so a duplicated Core still finds it.
- `@apixa/mocking` — `defineMockApi().getAll` now runs Core's engine (`runBuiltin`): same filters,
  paging and `slice` as a Core mock. See "Changed" for the behavior differences.
- `@apixa/mocking/node` — documented and tested from the packed package: it needs a caller-supplied
  root (`basePath` / `APIXA_DATASETS_DIR`); the not-found error says so.

### Changed — behavior differences to migrate

- `defineMockApi` `getAll(query)` takes **one flat object**: `page`/`pageSize`/`cursor` plus filter keys
  (before: only `{ page, pageSize }`; any other key threw `INVALID_PAGINATION`). Filters match
  flat keys exactly, arrays mean "any of".
- `defineMockApi` pagination envelope is `{ data, total, page, pageSize }`: **`previous` and `next`
  are removed**, and a page past the end is an **empty page** instead of `INVALID_PAGINATION`.
  Passing paging keys without `pagination` is ignored instead of throwing.
- `defineMockApi` `slice` now **caps the `getAll` list result** like a Core mock (`count`, `getById`
  and writes still see every record, and new ids continue after the full dataset). The old
  "start the store with a window" behavior is the new `seed: { limit?, offset? }` option.
- `defineMockApi` `pagination` also accepts `"page"` and `"cursor"` (`true` still means `"page"`).
- `defineMockApi` invalid paging values still use the `INVALID_PAGINATION` code.

### Added — Mocking

- `@apixa/mocking/datasets/<name>` for `users`, `products`, `companies`, `orders`, `posts` and
  `comments`: one dataset per module, so a bundler (and native Node) loads only that dataset. The
  barrel `@apixa/mocking/datasets` is unchanged; `loadDataset` is also exported from the root entry.
- `@apixa/core` exports `runBuiltin`, `applyResourceSliceToListResult` and the `BuiltinIntent`,
  `MockResult`, `PaginationMode` types for the shared mock engine.
- Verification: `pnpm typecheck` includes the tracked example, `pnpm verify:consumers` runs the
  packed-consumer checks, and `.github/workflows/ci.yml` runs build, typecheck, test and consumers.

### Performance — Mocking

- A paginated or filtered read copies only the returned page, not the whole dataset; working rows
  share objects with the seed until a write replaces them. 100,000 inline records: paged `getAll`
  169 ms → 0.04 ms, retained heap 73.3 → 41.3 MB. Named datasets: 0.28 → 0.17 MB per client.
  `search` over 100,000 rows is about 1.6 ms slower (own-property reads).

### Added — TanStack Query DX refinement

- `@apixa/core` — opt-in `idempotency` on write operations (`true` or `{ header, generate }`): one
  `Idempotency-Key` per logical call, reused by Core retries and an error-middleware replay;
  `options.idempotencyKey` supplies your own; reads reject it. New `createIdempotencyKey(resource,
name)`; operation metadata gains `idempotency`.
- `@apixa/tanstack-query` — `prefetch()`, `cache.get/set/remove`, and `cancel()` on query results
  and `useResource` (same keys and functions as the hook, no observers); infinite mode in
  `useResourceQuery` (`infinite: { initialPageParam, getNextPageParam, query | args, maxPages }`)
  on native `useInfiniteQuery`, with its own `"infinite"` key namespace; advanced
  `createResourceInfiniteQueryOptions`, `prefetchResourceQuery`, and
  `prefetchResourceInfiniteQuery` for server rendering.
- `@apixa/tanstack-query` — callable writes expose their native mutation state
  (`users.create.isPending`, `.data`, `.error`, `.variables`, …) as live getters over the same
  lazy observer as `states.create`.
- `@apixa/tanstack-query` — declarative `optimistic: { detail + update | list | targets }` per
  write: concurrency-safe layers (a failure removes only its own change; refetches during pending
  calls keep them), rollback after unmount, native callback order preserved. TanStack mutation
  retries reuse one idempotency key per call.

### Fixed — TanStack Query DX refinement

- `@apixa/tanstack-query` — a fetch sent before a write reached the server could land after the
  write succeeded and replace confirmed data: optimistic entries not covered by the mutation's
  invalidation kept the stale response, and an in-flight fetch of an inactive entry cleared its
  invalid mark with old data. Such fetches are now restarted (native `cancelRefetch`) when the
  write succeeds.

### Changed — TanStack Query DX refinement

- `invalidateLists()` and `invalidate: "lists"` also cover infinite lists. Mutation invalidation
  restarts a fetch already running for an inactive matching entry. Reads named `prefetch`,
  `cache`, `cancel`, or a native infinite-result field are only reachable through `operations`.

### Removed — `@apixa/mocking`

- **Breaking:** the `@apixa/mocking/data` and `@apixa/mocking/data/users-mock` entry points are removed. Import records and entity types (`User`, `Product`, …) from `@apixa/mocking/datasets`. `@apixa/mocking/register` and `@apixa/mocking/node` stay as internal tooling.

### Added — v1.0.0 TanStack integration (Core classification, mutations, facade)

- `@apixa/core` — **breaking:** every custom operation must declare `kind: "read" | "write"`
  (no implicit `"write"` default); function operations use `{ kind, run }` and the bare-function
  shorthand is rejected for custom names. Builtins keep their canonical kind and reject any
  explicit `kind`. Kind and HTTP method must agree (GET/HEAD/OPTIONS → read; POST/PUT/PATCH/DELETE
  → write), validated at construction for declarative operations and per `ctx.request()` for
  function operations, with `ConfigError` at runtime and compile-time checks for literals. Migrate
  `archive: { method: "POST", … }` to `archive: { kind: "write", method: "POST", … }` and
  `stats: async (ctx) => …` to `stats: { kind: "read", run: async (ctx) => … }`.
  Every resource client exposes non-enumerable, typed operation metadata
  (`OPERATION_METADATA`, `getOperationMetadata`, `OperationKindsOf`) with `kind`, `builtin`,
  `implementation`, and the `RequestOptions` argument position. Execution is unchanged.
- `@apixa/tanstack-query` — `useResourceMutation(resource, { queryKey, mutations })` inherits every
  enabled Core operation (custom included) as a directly callable method with Core's exact
  arguments and result, native per-operation `states`, all native `UseMutationOptions` per
  operation, client-only operations via `mutationFn`, and typed invalidation (`"all"` default for
  writes, `"lists"`, details, callback, `false`). Backed by lazily created native
  `MutationObserver`s behind one external store. Writes only: reads are not exposed, and the
  single-operation overload `useResourceMutation(resource, "create", options)` is removed (use
  native `useMutation` with a Core operation for a standalone `UseMutationResult`).
- `@apixa/tanstack-query` — `useResource(resource, { queryKey, scope, query, mutations })`: a thin
  composition of both hooks (`mutations` is now top-level; the nested `mutation: { mutations }`
  form is removed). It is a facade
  over both hooks with flat query state, flat operations, `operations.*` for every operation,
  `states.*` for writes, and read/write routing from Core's classification.
- `useResourceQuery` inherits every enabled read (builtin and `kind: "read"`) as a cached
  imperative call plus `operations.*`, and supports operation-only resources without `getAll`.

### Fixed — v1.0.0 TanStack integration

- `useResourceQuery` no longer spreads TanStack's tracked result: components re-render only for
  fields they read (render-count parity with `useQuery`).
- Signals bind at Core's recorded `RequestOptions` position instead of guessing by property names;
  function operations (custom or overriding a builtin) never get an injected argument.
- Equivalent detail requests share one cache entry, and `invalidateDetail(id)` also invalidates
  keyed detail variants.

### Added — v1.0.0 Query workstream

- `useResourceQuery` now accepts the installed TanStack v5 query options, preserves the complete
  native result surface, and infers `select` and defined `initialData` from Core resource methods.
- Explicit read selectors cover the nine built-in reads and declared custom reads, with typed
  argument tuples, response types, signal binding, and operation-specific cache keys.
- `@apixa/tanstack-query/advanced` exports `createResourceQueryOptions` for native `useQuery`,
  `useQueries`, `useSuspenseQuery`, prefetching, and server hydration. The query controller adds
  list/detail invalidation and QueryClient-backed cache actions.
- The main package build retains `"use client"`; the advanced factory entry remains usable in
  server code. Added a runnable App Router hydration example and a reproducible query baseline.

### Changed — breaking (`@apixa/tanstack-query`, TanStack overhaul step 1)

- `useResourceQuery` is now query-only: it no longer returns `create`, `update`, `delete`, or
  `mutations`, no longer accepts the `mutations` option, and mounts no `useMutation` observers.
  It keeps `data`, list state, `query`, `getById`, `refetch`, `invalidate`, `keys`, and
  `controller` (now the query controller).
- Run writes with `useResourceMutation(resource, { queryKey })` and call the operations directly —
  e.g. `users.create(body)`, `users.update(id, body)`. On success it awaits invalidation of every
  query under the resource key, then runs consumer `onSuccess`. (The intermediate
  single-operation `"create"` form was removed before release; `readOperations` is also removed —
  declare `kind: "read"` in Core.)
- `controller.ts` is split into `createResourceQueryController` and
  `createResourceMutationController` (plus `operationMutationOptions`), exported from
  `@apixa/tanstack-query/advanced`. `createResourceController` remains as a compatibility
  composition of both. `ResourceKeyFactory.mutation` accepts any operation name.

### Fixed (v0.11.0)

- `@apixa/core` — a malformed/truncated body declared `application/json` now throws `ParseError`
  instead of silently resolving as `status: 200, body: null`.
- `@apixa/core` — a failed-attempt retry decision (`shouldRetry`) is computed once per attempt, not
  twice; `HttpError.retryable` matches the actual retry decision.
- (Also present since v0.10.0 land where shared files already included them:) composed builtins
  honor resolved `getById`/`getAll`; mock bridge clones on read and simulates extended routes;
  `defineApi` rejects a missing resource `path`.

### Added (v0.11.0)

- `@apixa/tanstack-query` — `useResourceMutation(resource, opName, options)` for builtins/custom
  ops that `useResourceQuery` does not wire individually (invalidate-on-success default).
- Documented: opt-in `pagination?: "page" | "cursor"` and `readOnly?: boolean` (behavior already in
  Core from the v0.10.0 land via shared files).
- `docs/study-guide.md` — internal analysis notes for the post-v0.10 hardening pass (removed 2026-11-12; recoverable from git history).

### Added (v0.10.0)

- `@apixa/core` — a resource's `operations` accepts a config object, a function, or `false` per
  key:
  - **Function** — `(ctx, ...args) => Promise<T>`, called exactly like a generated operation
    (`api.resource.<name>(...)`). `ctx.request(init)` runs through Core's normal pipeline
    (headers, retry, middleware, error classification).
  - **`false`** — removes a builtin from the generated client. Removing an inactive name is a
    no-op.
  - `operations` suggests the 16 known operation names for autocomplete while still accepting
    arbitrary custom keys.
- 11 new builtins, **always-on** for any resource with a `path` — same default-first treatment
  as the original 5 since v0.2.0, no `operations` entry needed: `getBySlug`, `patch`, `upsert`,
  `count`, `search`, `bulkCreate`, `bulkDelete`, `getMany`, `exists`, `findFirst`, `getBy`.
  `exists` / `findFirst` / `getMany` / `getBy` are composed over `getById` / `getAll` — no new
  backend route assumed. `getBy(fieldOrPath, value)` is a general lookup escape hatch: a
  `:placeholder` interpolates, otherwise the value is appended as a path segment.
- `@apixa/mocking` — the same always-on add / remove / override surface on mock resources (`mock:
"<dataset-id>"` and `defineMockApi`), implemented as in-memory data operations.
  `MockOperationContext` (`ctx.rows()`, `ctx.defaults`) lets a custom mock operation read/write
  the resource's rows or reuse the default CRUD.

### Breaking (v0.9.0)

- `@apixa/core` / `@apixa/mocking` — resource mocking is now `mock: "<dataset-id>"` (string). Removed `mock: true` / `false` and `mockConfig`. Put `pagination` next to `path` / `slice` / `mock`.
- Core `MockDatasetIds` lists known catalog ids so `mock` autocompletes without importing `@apixa/mocking`.
- `defineMockApi` accepts a dataset id string per resource (`users: "users-mock"`) or the existing `{ type, slice?, pagination? }` object.

### Breaking (prior unreleased)

- `@apixa/core` — rename builtin operation `getByID` → `getById` so `defineApi` matches `defineMockApi`. Call sites and `operations` overrides must use `getById` (no alias).
- `@apixa/mocking` — rename resource option `size` → `slice`. `slice` accepts a non-negative integer (first N rows) or `{ start, end }` (half-open). Overshooting the dataset returns all records; negatives and `end < start` throw `InvalidSliceError` (`INVALID_SLICE`) under `MockingErrors`.
- `@apixa/core` — `slice`, `mock`, and `pagination` are first-class on `ResourceExtensions` (no `@apixa/mocking` import required for types/autocomplete). `slice` caps `getAll` array results; with `mock` set the optional mocking peer also uses it as the seed window.
- Removed `users-sample` dataset and `@apixa/mocking/data/users`. Use `users-mock` / `@apixa/mocking/data/users-mock` (`User` entity).

### Fixed

- Core `mock: "users-mock"` now seeds the full 100-row dataset (was a 3-row browser stub).

## 0.8.0

### Added

- **`@apixa/tanstack-query`** — optional TanStack Query integration.
  - Primary API: `useResourceQuery(resource, { queryKey, scope?, query?, … })`.
  - One object: list query state (`data`, `isPending`, `isLoading`, `isFetching`, `error`, …), Promise ops (`create` / `update` / `delete` / `getById`), `invalidate` / `refetch` / `keys`, and `mutations.create|update|delete`.
  - Default cache: invalidate list queries after successful mutations; seed/remove detail keys.
  - Types inferred from the Apixa resource client.
  - Escape hatch: `@apixa/tanstack-query/advanced` (`createResourceController`, keys, cache helpers).
- Next example migrated to `useResourceQuery`.

### Notes

- List loading state never includes mutation pending — use `mutations.*.isPending`.
- `patch-list`, optimistic helpers, and infinite-query helpers are **not** in 0.8.0.
- `@apixa/core` remains free of React / TanStack Query.

## 0.7.0

### Breaking

- **Middleware:** `next()` returns `Promise<ApiResponse<unknown>>` and may be called more than once. Context is `{ request, response?, attempt, meta }`. Hooks must `return next()` (or another `ApiResponse`), not arbitrary data.
- **Mock keys left Core types:** `mock` / `mockConfig` are no longer on Core’s base resource input. Import `@apixa/mocking` (or `/data` / `/register`) so `declare module` adds them via `ResourceExtensions`.
- **`hasBody` default:** derived from HTTP method (`POST` / `PUT` / `PATCH` → true). Convention-name defaults removed; set `hasBody` only to override.
- **Error codes:** stable `ApiErrorCode` values are now `NETWORK` | `HTTP` | `PARSE` | `VALIDATION` | `TIMEOUT` | `ABORT` (was `*_ERROR` strings).

### Added

- Types: tighter `ApiState`, resource+op path-param concat, `list` / `query` on `ResourceState`, `ResourceExtensions` / `OperationExtensions`, `CallResult` / `full` options.
- Root `queryArrayFormat` / `querySerializer`; body passthrough for `FormData` / `Blob` / etc.
- `RequestOptions`: `retry`, `responseType`, `meta`, `full`.
- Retry: `respectRetryAfter`, `shouldRetry`, `onRetry`.
- Errors: `retryable` / `attempt` on `ApiError`, `HttpError<D>`, `isHttpError`, `isTimeoutError`.

### Migration

1. Middleware: `return await next()`; use `res.status` / `res.data` instead of thrown HTTP for soft handling; call `next()` again to retry a transport attempt.
2. Mocking: ensure `@apixa/mocking` is imported (types + runtime) wherever `mock` / `mockConfig` appear.
3. Custom ops that POST without a body: set `hasBody: false`.
4. Replace checks for `error.code === "NETWORK_ERROR"` (etc.) with `"NETWORK"` / `"HTTP"` / …

## 0.6.0

### Added

- First-class cancel / timeout on operation call options (`signal`, `timeout`) with documented `AbortError` / `TimeoutError`.
- Opt-in `retry` on `defineApi` (resource / operation overrides; `false` disables). Safe defaults: `GET` / `HEAD`, network + `408` / `429` / `5xx`, exponential backoff.
- Thin ordered `middleware` hooks (`ctx` + `next`) wrapping the full retry loop; header mutation before transport.
- Public types: `RetryConfig`, `Middleware`, `MiddlewareContext`, `MiddlewareNext`.

### Notes

- No new packages; Fetch remains inside Core. Schema validation, client/server packages, and live pagination conventions remain planned.

## Unreleased (post-0.5.0 mocking follow-ups)

### Added

- `@apixa/mocking` — `defineMockApi()`: standalone, in-memory mock API seeded from local datasets (`type`, `size`, `pagination`); typed `getAll` / `getById` / `create` / `update` / `patch` / `delete`; no `defineApi()`, no network.
- `MockApiError` with stable `code`s (`INVALID_CONFIG`, `UNKNOWN_DATASET`, `NOT_FOUND`, `DUPLICATE_ID`, `INVALID_INPUT`, `INVALID_PAGINATION`).
- `@apixa/mocking/data` — typed, read-only records for the small synthetic datasets, plus entity types for all 16 datasets `defineMockApi()` can load.
- `@apixa/mocking/register` — stable entry for Core’s optional peer lazy-load (processor + built-in presets).
- Core optional peer `@apixa/mocking`: `defineApi` with `mock` / `mockConfig` works without a side-effect `import "@apixa/mocking"`.

### Removed

- `createMockTransport()` and its options type (superseded by `defineMockApi()` / resource-level `mock`).
- `createSelectiveMockTransport` from the public exports (needed an unexported `MockStore`; still used internally by the Core bridge).
- Required side-effect `import "@apixa/mocking"` for resource-level mocks (lazy peer load replaces it).

### Notes

- Not loadable through `defineMockApi()`: `states-csc`, `states-parseapi`, `counties-parseapi` (each >500 KB; the two parseapi sets also have non-unique id fields).

## 0.5.0

### Added

- `@apixa/mocking` — `loadDataset`, `listDatasets`, `createMockTransport` (injectable Core `Transport`).
- Resource-level `mock` / `mockConfig` on Core `defineApi` via `registerDefineApiProcessor` (behavior owned by `@apixa/mocking`).
- Typed presets `@apixa/mocking/data/users` and `data/users-mock`.
- Local version-controlled datasets under `datasets/<domain>/<id>/` (`meta.json` + `data.json`) with `manifest.json` provenance.
- Imported CC0 / ODbL reference geography sets; deterministic synthetic users/products/orders/social (Faker seed).
- Sample `users-sample` dataset for demos and the Next example.
- `pnpm datasets:build` to regenerate the collection from the fixed source URL list.

### Removed

- FastAPI `backend/` and platform `run-backend` / `stop-backend` / `restart-backend` scripts.
- Happy-path dependency on `127.0.0.1:8787` in the Next / basic examples.

### Notes

- Core production Fetch path is unchanged; no Core `mocks` product API.
- A future online dataset catalog is planned only — not implemented.

## 0.4.0

### Breaking

- Removed `type()`, `Type`, and `Infer` from `@apixa/core`.
- Typed payloads use a Zustand-style resource-only state: `defineApi<AppApi>()({ … })`.
- Developer state declares `path` + `entity` only — not `create` / `update` / root `baseURL`.
- `create` / `update` bodies are derived as `Omit<Entity, "id">` / `Partial<Entity>`.
- Runtime `operations` are value-only (`method`, `path`, `headers`, `timeout`, `hasBody`).

### Added

- `BuiltinHeaders` for common header keys plus a custom-header escape hatch (types only).
- `ApiState`, `ApiInput`, `ResourceState`, and `OperationState` for the state-typing model.

## 0.3.0

### Breaking

- Operation `body` and `response` markers must use `type<T>()` from `@apixa/core`.
  `{} as User` (and other non-`Type` values) no longer type-check on those fields.

### Added

- `type<T>()`, `Type<T>`, and `Infer<M>` for branded per-operation markers.
- Inference unwraps markers so `response: type<User[]>()` yields `Promise<User[]>`.

### Notes

- **Superseded by 0.4.0** — `type()` was removed in favor of `defineApi<T>()`.
