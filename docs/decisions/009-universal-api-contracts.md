# 009 — Universal API contracts (M1 profile decisions, from the Phase 1 spike)

Status: **accepted for the initial M1 profile; spike only.** The decisions below are the architecture direction approved
by the owner. Nothing here is implemented in the published package, no v4 version folder exists, and the evidence is
the experimental, unpublished spike under [`tests/contract-spike/`](../../tests/contract-spike/README.md), which is not a
production contract compiler. The owner approved further decisions on 2026-12-16, after the Phase 2 specification was
written: they are recorded in "Decisions approved after the Phase 2 specification" below and bind the specification, not the
spike. Questions that are genuinely unresolved are listed at the end.

> **Amended by [ADR 010](./010-two-way-openapi-contracts.md) (2026-12-16).** The direction is now two-way: `defineApi()` exports
> OpenAPI first, and a contract imports as a typed client. ADR 010 answers Q-5, Q-6, Q-7, Q-11 and Q-12, amends decision 4
> (`allErrors`) and makes decisions 5 and 7 staged instead of permanent. The profile decisions of this record stay.

## Context

Apixa 3.0.0 defines an API through `defineApi()`. That definition is TypeScript only: the built client keeps no
serializable description of the API, schemas are opaque Standard Schema validators, and typing comes from literal
inference of a config object in source. A backend team, a Python or Go client, a documentation site or an AI coding
agent cannot read it.

The goal of v4 M1 is a **language-independent contract** that describes the API (not Apixa's TypeScript API), and from
which static types **and** runtime validation can be produced, while `defineApi()` and Core stay as they are.

The format these decisions describe is specified, as an unimplemented specification, in [`docs/contracts/`](../contracts/README.md)
(M1 Phase 2). That specification builds on this record and does not reopen it; where it clarifies a decision it is listed
under "Decisions approved after the Phase 2 specification" below.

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
- The loader normalizes to **deterministic, key-sorted JSON** internally, defined as **RFC 8785 exactly** (O-1, approved 2026-12-16).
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
enforced Core behavior**. They stay inert metadata for the whole 1.x profile line (O-3, approved 2026-12-16). Unsupported metadata is never silently discarded.

### 9. Versioning

| Field             | Meaning                                                                                                                                                        |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `openapi`         | OpenAPI specification version                                                                                                                                  |
| `info.version`    | API / contract version                                                                                                                                         |
| `x-apixa.profile` | Apixa contract-profile version, semantic and **required** (O-2): MAJOR = accepted contracts may be rejected or change meaning, MINOR = additive, PATCH = fixes |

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

They are tracked as three separate follow-ups, PRE-1 to PRE-3 (issues #171, #172 and #173), in [`docs/contracts/phase-3-plan.md`](../contracts/phase-3-plan.md#core-security-prerequisites-tracked-separately). None is part of the contract work and
none is resolved by it.

## Decisions approved after the Phase 2 specification

Approved by the owner on **2026-12-16**. They clarify the decisions above or settle a question of the first draft of this
record, and they are written into the specification in [`docs/contracts/`](../contracts/README.md), where
[traceability.md](../contracts/traceability.md#approved-decisions) lists each against the rules it binds and against what the
spike does. The spike implements none of them beyond what it already did, and no production loader, parser, generator or CLI
exists.

| ID  | Decision                                                                                                                                                                                                                                                                                                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O-1 | **Canonical JSON** (decision 1) is [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785) exactly. The spike's key-sorted output equals it except for objects that mix integer-like keys with others (response status maps): `edge.apixa.json` is ordered `404, 2XX`, RFC 8785 gives `2XX, 404`. Nothing published depends on the spike's bytes. |
| O-2 | **`x-apixa.profile` is required** (decision 9). A document that omits it is rejected, so that a document written for a later major profile is never read under this one.                                                                                                                                                                     |
| O-3 | **Envelope and pagination** (decision 8) stay inert metadata throughout profile 1.x: preserved in the sidecar, reported as warnings, never executed and never described as enforced. Executing them under the same names would change existing contracts, so it needs new field names or a MAJOR profile.                                    |
| O-4 | **`APX1xx` is reserved for loader diagnostics and `APX2xx` for generator diagnostics.** No code is defined in either yet.                                                                                                                                                                                                                    |
| O-5 | **Diagnostics carry an RFC 6901 JSON Pointer.** The Phase 1 `$.a.b[0]` path stays as a display string.                                                                                                                                                                                                                                       |
| O-6 | **The machine-readable structural schema is deferred to Phase 3.** It would be structural only and could never define a valid contract.                                                                                                                                                                                                      |
| O-7 | **The specification may be stricter than the unpublished spike without a MAJOR bump.** After profile 1.0.0 is released, a breaking validation change requires a MAJOR bump.                                                                                                                                                                  |

The specification is stricter than the spike in the places tagged `F` in
[traceability.md](../contracts/traceability.md#gaps-in-the-phase-1-spike) (a missing `info.title`, wrong value types,
`builtin` together with `name`, unsafe YAML, ...), and, because of the answers below, **less** strict in three others (vendor extensions, dialect identifiers, and names). Closing
these gaps is a conformance fix before release, not a profile change. Two inconsistencies in the spike's own documentation
are resolved in favor of the profile code: `externalDocs` is valid only inside a schema, and `x-apixa.resource` is required on
every operation (the profile never infers it).

### Answers to the questions of the first draft, and the choices that applying them required

| Q    | Decision                                                                                                                                                                                                                                                                                                                                                                     |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q-1  | **Vendor extensions** other than `x-apixa` are accepted and preserved as opaque metadata at the locations where OpenAPI 3.1 allows them. Unknown keys **inside** `x-apixa` are rejected, `x-apixa` is accepted at the document and an operation only, and the prefix `x-apixa-` is reserved. Every JSON-data and security restriction still applies to an extension's value. |
| Q-2  | **Identifier restrictions** are replaced by deterministic TypeScript **name mangling** at generation. The original contract names and every wire name are preserved, a collision between two mangled names is an explicit diagnostic, and the Core safety restrictions (`__proto__`, `constructor`, `prototype`, `preset`) are not weakened.                                 |
| Q-3  | **Resource inference** is rejected for profile 1.0: `x-apixa.resource` is required.                                                                                                                                                                                                                                                                                          |
| Q-4  | **Dialects.** The OpenAPI 3.1 base dialect and the JSON Schema 2020-12 dialect identifiers are accepted in `$schema` and `jsonSchemaDialect` as aliases, with exact semantics; every other dialect is rejected.                                                                                                                                                              |
| Q-13 | **Execution-policy words** (decision 8's rule that a contract never describes execution) also apply inside the value of a vendor extension. Loosening it later is a MINOR change, tightening it a MAJOR one.                                                                                                                                                                 |
| Q-14 | **The values of the inert `envelope` and `pagination`** are validated in 1.0.0, because tightening them after release would be a MAJOR change.                                                                                                                                                                                                                               |
| Q-15 | **The prefix `x-apixa-` is reserved** and rejected, so that a later MINOR can define such a field.                                                                                                                                                                                                                                                                           |
| Q-16 | **"Released"** (O-7) means: the owner publishes the first `apixa` version whose reader and generator claim conformance to profile 1.0.0.                                                                                                                                                                                                                                     |
| Q-17 | **Names** use `A-Z a-z 0-9 _ . -`, the OpenAPI component-name set, which narrows `operationId`. Widening it later is a MINOR change.                                                                                                                                                                                                                                         |
| Q-18 | **The names that mangling avoids** are frozen with the algorithm, and a generator declares no other module-level name.                                                                                                                                                                                                                                                       |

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

The numbers are the ones the specification in `docs/contracts/` refers to. **Q-1 to Q-4 of the first draft were answered on
2026-12-16**, and Q-13 to Q-18, raised while applying them, were decided the same day (see above); they are not repeated and their numbers are not reused. **Q-5 to Q-12 are still open and nothing in the
specification resolves or approximates them.**

- **Q-5.** How to reconcile Core's `schema.error` application to every non-2xx status with per-status response schemas.
- **Q-6.** Whether `readOnly`/`writeOnly` should become separate request and response views instead of being rejected.
- **Q-7.** Whether request-side validators should ever use `allErrors` (it is off everywhere today).
- **Q-8.** The shape of a possible `x-apixa` file-field extension for multipart.
- **Q-9.** Whether the Core prerequisites in decision 10 become Core changes, and in which milestone.
- **Q-10.** When to revisit OpenAPI 3.2 and which of its constructs Apixa wants. **Answered by the owner (#235, 2026-12-27):** v4 stays on
  OpenAPI 3.1, without support for both.
- **Q-11.** The replacement for `openapi-typescript` if the exit criterion is not met.
- **Q-12.** How much OpenAPI interoperability ships, and when.
