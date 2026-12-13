# 009 — Universal API contracts (M1 profile decisions, from the Phase 1 spike)

Status: **accepted for the initial M1 profile; spike only.** The decisions below are the architecture direction approved
by the owner. Nothing here is implemented in the published package, no v4 version folder exists, and the evidence is
the experimental, unpublished spike under [`tests/contract-spike/`](../../tests/contract-spike/README.md), which is not a
production contract compiler. Questions that are genuinely unresolved are listed at the end.

## Context

Apixa 3.0.0 defines an API through `defineApi()`. That definition is TypeScript only: the built client keeps no
serializable description of the API, schemas are opaque Standard Schema validators, and typing comes from literal
inference of a config object in source. A backend team, a Python or Go client, a documentation site or an AI coding
agent cannot read it.

The goal of v4 M1 is a **language-independent contract** that describes the API (not Apixa's TypeScript API), and from
which static types **and** runtime validation can be produced, while `defineApi()` and Core stay as they are.

The format these decisions describe is specified, as an unimplemented specification, in [`docs/contracts/`](../contracts/README.md)
(M1 Phase 2). That specification builds on this record and does not reopen it; where it clarifies a decision it is listed
under "Clarifications from the Phase 2 specification" below.

## Findings from the spike (experimentally verified)

- **A contract can drive the existing `defineApi()` with no Core change.** A generated module emits a literal config and
  calls `defineApi<Entities>()(config)`. The resulting client type is identical (strict `Equal`, compiled with `tsc`) to the
  hand-written Zod client for 13 checks. Deliberately broken variants (no `as const`, lost nullability, no `preset`, a
  disabled operation) are rejected.
- **Types come from code generation, not from loading the file.** A JSON `import` widens literals and a runtime read is
  untyped, so a typed client needs emitted TypeScript.
- **JSON Schema 2020-12 plus Ajv works for validation, with a build step.** Standalone generated validators are
  self-contained once bundled (no imports, no `new Function`, deterministic output) and run with code generation from
  strings disabled, in a real browser under a CSP without `unsafe-eval` and in an edge runtime.
- **Standard Schema V1 integration needs only an adapter.** Valid data keeps its reference, invalid data yields issues with
  correct paths, nothing is mutated, and types attach through the validator's declaration. Core consumes it unchanged.
- **The contract describes the wire; Core validates at fixed stages.** `schema.body`/`schema.query` see client-shaped data
  before the request key transform, `schema.response` after the response transform, and `schema.error` the raw wire body.
  The generator must not emit `transforms`.
- **Core has one `schema.response` per operation and one `schema.error` per resource**, so status-specific responses
  collapse into a union, and the resource-level entity schema validates builtin results only per item. The generator
  accounts for both.
- **Mocking, file handling and TanStack Query are unaffected at runtime**, because they read only Core configuration.

## Decisions

### Architecture (unchanged from the proposal)

- **The contract is a restricted OpenAPI 3.1 document** (Option C): valid OpenAPI, schemas in JSON Schema 2020-12, plus
  optional `x-apixa` hints that every other tool ignores. No new contract syntax.
- **The model is path-oriented.** Operations are method, path and `operationId`. Resources and builtin names are an optional
  Apixa projection in `x-apixa`, emitted only for an explicit hint verified against Core's convention table.
- **Validation is Ajv-generated standalone validators behind a Standard Schema V1 adapter**, produced at build time. Ajv is
  never a production runtime dependency.
- **The profile is code.** `validateProfile()` returns stable `APX0xx` diagnostics. Every OpenAPI construct is mapped to
  Core, carried in the generated sidecar, or rejected; **an unsupported construct is never silently dropped**. The generator
  stops before emitting anything on an error.
- **Composition stays plain object spread.** Policy (token provider, middleware, retry, transport, mocks, transforms) lives
  in application TypeScript; descriptions, deprecation and security requirements travel in a generated sidecar.
- **Packaging follows ADR 005:** a subpath and a `bin` inside the single `apixa` package, no new public package, and the
  generator's tools as build-time dependencies, never Core dependencies.

### 1. File format

`.apixa.yaml` is the recommended authoring extension (`contracts/users.apixa.yaml`, `products.apixa.yaml`, ...).

- Strict YAML 1.2: no anchors, aliases, merge keys or custom tags; duplicate keys are errors.
- The loader normalizes to **deterministic, key-sorted JSON** internally.
- JSON is a supported canonical interchange representation of the same document.
- No new contract syntax is invented: the file is OpenAPI 3.1 plus `x-apixa`.

### 2. OpenAPI version

The initial M1 profile is restricted OpenAPI **3.1.x**. Unsupported 3.2 constructs (`QUERY`, `additionalOperations`,
`in: querystring`, ...) are rejected. This is a restricted profile, **not** a claim of full OpenAPI compatibility. 3.2 is
revisited when the tooling ecosystem supports it reliably; the generator's current type tool accepts 3.2 documents but
silently omits 3.2-only constructs, which is exactly what the profile forbids.

### 3. TypeScript generator

`openapi-typescript` stays **experimental**. It is used in one place of the generator and read only through `components`
and `operations` type paths, so it can be replaced without redesigning the contract model, the profile or the plan.
TypeScript 7 compatibility (or replacement) is the exit criterion. It is a build-time dependency of the generator only,
never a production dependency.

### 4. Ajv security defaults

- `allErrors: false` by default. `--all-errors` is an explicit, **development-only** opt-in, refused for production builds.
- **Secure generation is the default**: unbounded `format`/`pattern` strings, `uniqueItems` and `patternProperties` are
  errors, cross-checked against Ajv's own `json-schema-secure` meta-schema. An explicit, loud opt-out exists for
  experiments; production generation must not bypass it.
- The adapter's issue cap, `ownProperties`, mutation refusal and fail-closed recursion handling stay.
- The `pattern` ReDoS check is a **heuristic, not a formal guarantee.** A contract from a party that is not trusted needs a
  real ReDoS checker at build time.
- Build-time standalone generation continues; runtime Ajv is not added.

### 5. Parameter serialization

`explode: false` and every style other than Core's defaults (`form` + explode for query, `simple` for path) are rejected.
Unsupported behavior is never approximated. This is revisited when Core configuration can represent the semantics per
parameter.

### 6. Error handling

- A declared body-less error response accepts the empty body (`null`) and stays an `HttpError`.
- Declared error bodies are validated against the generated resource error union.
- An undeclared error body fails validation as a `SchemaValidationError` (phase `error`) with the original HTTP status and
  error information preserved.

### 7. Multipart and files

Multipart generation is **outside the initial profile** (rejected, `APX042`). `File`, `Blob` and `FormData` are not
validated with ordinary JSON Schema, and Core's manual `fileFields` configuration stays hand-written. A future `x-apixa`
file-field extension is a possible capability, not designed or built.

### 8. Apixa-specific extensions

Apixa metadata lives under `x-apixa`. Four things stay separate: the **universal API description** (OpenAPI), **Apixa
configuration** (`x-apixa`), **generated metadata** (the sidecar) and **runtime execution policy** (application
TypeScript). `idKey` is Apixa resource configuration and is emitted into the config. Pagination and envelope may be
described as contract facts: they are carried in the sidecar and reported as warnings, and **must not be presented as
enforced Core behavior** until an implementation exists. Unsupported metadata is never silently discarded.

### 9. Versioning

| Field             | Meaning                                                                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `openapi`         | OpenAPI specification version                                                                                                           |
| `info.version`    | API / contract version                                                                                                                  |
| `x-apixa.profile` | Apixa contract-profile version, semantic: MAJOR = accepted contracts may be rejected or change meaning, MINOR = additive, PATCH = fixes |

No redundant version fields are introduced.

### 10. Core security prerequisites (separate follow-ups, no Core change in this work)

Investigated against Core as it is, and recorded as follow-ups that may need dedicated Core changes **before a production
release of contract-generated clients**:

- **`__proto__` resource and operation names:** a resource named `__proto__` built from JSON swaps the client's prototype.
  The generator rejects such names, but Core accepts them from hand-written or generated config.
- **`..` path-parameter values:** a value of exactly `..` (or `.`) becomes a dot segment in the URL; values with `/` are
  percent-encoded.
- **Literal substitution:** `{id}` or encoded dot values are encoded, not interpreted; the behavior is correct but should
  be pinned by Core tests.

## Clarifications from the Phase 2 specification

These clarify decisions above without changing them. Items marked _owner_ need the owner's approval before they bind.

- **Canonical JSON (decision 1).** "Deterministic, key-sorted JSON" is defined precisely as RFC 8785 (JCS) in
  [file-format.md](../contracts/file-format.md#5-canonical-json). The spike's key-sorted output equals it except for objects
  that mix integer-like keys with others (response status maps): a probe found `edge.apixa.json` ordered `404, 2XX` where RFC
  8785 gives `2XX, 404`. _Owner:_ adopt RFC 8785 exactly (nothing published depends on the spike's bytes).
- **Profile version (decision 9).** The specification requires `x-apixa.profile` to be present; the spike accepts its absence.
  _Owner._
- **Envelope and pagination (decision 8).** They stay accepted, inert metadata, and the names are reserved as inert for the
  whole 1.x line: executing them under the same names would change the meaning of existing contracts, so it needs new field
  names or a new MAJOR profile. The Phase 1 vocabulary also cannot describe Core's pagination fully (no `page` or `pageSize`
  field paths). _Owner:_ keep them as inert metadata, or reject them in 1.0.0.
- **Diagnostics.** The loader and the generator have no `APX` codes yet; the specification proposes reserving `APX1xx` and
  `APX2xx` and defines none. Diagnostic paths are not RFC 6901 pointers; a pointer field is proposed. _Owner._
- **Strictness of the spike.** The specification is stricter than the spike in 29 listed places (a missing `info.title`,
  wrong value types, `builtin` together with `name`, unsafe YAML, ...). Closing them is a conformance fix, not a profile
  change. They are listed in [traceability.md](../contracts/traceability.md#gaps-in-the-phase-1-spike). _Owner._
- **Two inconsistencies in the spike's own documentation are resolved in favor of the profile code:** `externalDocs` is valid
  only inside a schema, and `x-apixa.resource` is required on every operation (the profile never infers it).

## Consequences

- The contract becomes a source of truth that non-TypeScript consumers can read with standard tools.
- A build step is required for typed clients and validators. A contract file read at runtime cannot be typed.
- Header parameter declarations, multiple content types, multipart bodies, non-JSON responses, `readOnly`/`writeOnly`,
  non-default parameter styles and 3.2-only constructs have no Core equivalent today and are **rejected by the profile**
  rather than dropped. Multipart uploads stay hand-written.
- Dependency risks: `openapi-typescript` is in maintenance mode and its peer range excludes TypeScript 7; Ajv's generated
  standalone code needs a bundling step; Ajv cannot validate an OpenAPI document against the official OAS schema
  unmodified (`$dynamicRef`), so document validation needs another engine or a patched schema.

## Open questions (genuinely unresolved)

The numbers are the ones the specification in `docs/contracts/` refers to.

- **Q-1.** Whether vendor extensions other than `x-apixa` should be tolerated and ignored instead of rejected (`APX004`).
- **Q-2.** Whether the identifier restrictions that leak TypeScript into the contract (reserved words, the character set) should
  become name mangling at generation time.
- **Q-3.** Whether an opt-in inference mode may assign resources to a plain OpenAPI document (today `x-apixa.resource` is required).
- **Q-4.** Whether `jsonSchemaDialect` and the OpenAPI dialect id in `$schema` should be accepted when they name the default dialect.
- **Q-5.** How to reconcile Core's `schema.error` application to every non-2xx status with per-status response schemas.
- **Q-6.** Whether `readOnly`/`writeOnly` should become separate request and response views instead of being rejected.
- **Q-7.** Whether request-side validators should ever use `allErrors` (it is off everywhere today).
- **Q-8.** The shape of a possible `x-apixa` file-field extension for multipart.
- **Q-9.** Whether the Core prerequisites in decision 10 become Core changes, and in which milestone.
- **Q-10.** When to revisit OpenAPI 3.2 and which of its constructs Apixa wants.
- **Q-11.** The replacement for `openapi-typescript` if the exit criterion is not met.
- **Q-12.** How much OpenAPI interoperability ships, and when.
