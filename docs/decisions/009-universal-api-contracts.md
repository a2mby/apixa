# 009 — Universal API contracts (proposed, from the Phase 1 spike)

Status: **proposed**. Nothing in this record is implemented in the published package. The evidence is a spike under
[`tests/contract-spike/`](../../tests/contract-spike/README.md); every decision below still needs the owner's approval
before it becomes scope. There is no v4 version folder yet and none is created by this record.

## Context

Apixa 3.0.0 defines an API through `defineApi()`. That definition is TypeScript only: the built client keeps no
serializable description of the API, schemas are opaque Standard Schema validators, and typing comes from literal
inference of a config object in source. A backend team, a Python or Go client, a documentation site or an AI coding
agent cannot read it.

The goal of v4 M1 is a **language-independent contract** that describes the API (not Apixa's TypeScript API), and from
which static types **and** runtime validation can be produced, while `defineApi()` and Core stay as they are.

## Findings from the spike (experimentally verified)

- **A contract can drive the existing `defineApi()` with no Core change.** A generated module emits a literal config and
  calls `defineApi<Entities>()(config)`. The resulting client type is identical (strict `Equal`, compiled with `tsc`) to the
  hand-written Zod client for 13 checks: resources, operations, inputs, outputs, path and query parameters, bodies,
  responses, optional and nullable fields, a recursive schema, disabled operations, and builtin versus custom operations.
  Four deliberately broken variants (no `as const`, lost nullability, no `preset`, a disabled operation) are rejected.
- **Types come from code generation, not from loading the file.** A JSON `import` widens literals and a runtime read is
  untyped, so a typed client needs emitted TypeScript. No type-level contract parser is needed or used.
- **JSON Schema 2020-12 plus Ajv works for validation, with a build step.** Standalone generated validators are
  self-contained once bundled (no imports, no `new Function`, deterministic output) and run with code generation from
  strings disabled. The committed 12-validator module is about 39 KB minified, 6.4 KB gzip (with the hardened options below).
  Ajv at runtime is about 135 to 149 KB minified and needs `unsafe-eval`.
- **Standard Schema V1 integration needs only an adapter.** Valid data keeps its reference, invalid data yields issues with
  correct paths, nothing is mutated when Ajv's mutating options stay off, and types attach through the validator's
  declaration. Core consumes it unchanged.
- **The contract describes the wire; Core validates at fixed stages.** `schema.body` and `schema.query` see client-shaped
  data before the request key transform, `schema.response` sees it after the response transform, and `schema.error` sees the
  raw wire body. With no `transforms` the shapes coincide. This needs no Core change, but the generator must not emit
  `transforms`, and an app that adds them owns the consequence.
- **Mocking, file handling and TanStack Query are unaffected at runtime**, because they read only Core configuration and
  operation metadata. Limits found: a mocked `create` cannot invent server-computed required fields; Core's compile-time check
  rejects inline `mock` data for an entity with both an enum and a nullable field (the same for a hand-written Zod client, so
  it is existing Core behavior, and the mock overlay must be applied untyped); and Core has one `schema.response` and one
  `schema.error` per operation or resource, so status-specific responses collapse into a union.

## Decision (proposed)

1. **Option C: the contract is a restricted OpenAPI 3.1 document.** It is valid OpenAPI, validated by the official 3.1
   schema and linted by Redocly, with schemas in JSON Schema 2020-12 and optional `x-apixa` hints that every other tool
   ignores. A fully native format was converted to OpenAPI by a 35-line script, so it would only be OpenAPI with different
   spelling, while losing every existing tool.
2. **The model is path-oriented.** Operations are method, path and `operationId`. Resources and builtin names (`getAll`,
   `getById`) are an optional Apixa projection in `x-apixa` and are never the universal vocabulary. A builtin is emitted
   only for an explicit hint verified against Core's convention table. An operation without a `builtin` hint becomes a custom
   declarative operation (the committed `archive` operation; a variant with every `builtin` hint removed was also run once
   and behaved the same). The cost: ids go through `options.params` instead of a positional argument, no entity type is
   inferred from `getById`, and every operation on a mocked resource then fails with `MOCK_UNSUPPORTED`. The spike generator
   still requires `x-apixa.resource` and never guesses one.
3. **Schemas are JSON Schema 2020-12.** No new schema language.
4. **Validation is Ajv-generated standalone validators behind a Standard Schema V1 adapter**, produced at build time.
   Runtime Ajv remains an opt-in path for schemas that are not known at build time. The generated validators are
   **fail-fast** (`allErrors` off: Ajv's own security guidance), count only **own** properties (`ownProperties`), and the
   adapter caps issues and fails closed on a recursion overflow. See the README section "Ajv security" for the evidence.
5. **TypeScript is generated** with an existing tool (`openapi-typescript`, which reads the contract unchanged) plus a small
   custom emitter for the `defineApi` glue. `openapi-typescript` is an **experimental choice** (maintenance and
   TypeScript 7 risks, exit criteria in the README); nothing else depends on it.
6. **The profile is code, and a contract that leaves it is rejected, never partly honored.** `validateProfile()` returns
   stable `APX0xx` diagnostics; every OpenAPI construct is mapped to Core, carried in the generated sidecar, or rejected.
   The generator stops before emitting anything on an error. Accepted-but-unenforced facts are warnings recorded in
   `contractWarnings`. The full table is in the spike README.
7. **Composition stays plain object spread.** Policy (token provider, middleware, retry, transport, mocks, transforms) lives
   in application TypeScript and is spread over the generated config. Security schemes, descriptions and deprecation travel
   in a generated sidecar, because Core rejects unknown config keys.
8. **Packaging follows ADR 005:** a subpath and a `bin` inside the single `apixa` package, no new public package, and the
   generator's tools (YAML parser, Ajv, esbuild, openapi-typescript) as build-time dependencies, never Core dependencies.

## Consequences

- The contract becomes a source of truth that non-TypeScript consumers can read with standard tools.
- A build step is required for typed clients and for validators. A contract file read at runtime cannot be typed.
- OpenAPI 3.1 is the interchange floor. Apixa-only facts (pagination envelope, multipart rules, `idKey`) need `x-apixa`
  hints, and contracts using callbacks, webhooks, cookies or external references are rejected by the profile check
  (`validateProfile`, shown in the spike).
- Known lossy points: per-status response schemas collapse into one union per resource, and an error body the contract does not
  declare surfaces as a `SchemaValidationError` (a declared body-less error stays an `HttpError`). Header parameter declarations, multiple content types, multipart bodies,
  non-JSON responses, `readOnly`/`writeOnly`, non-default parameter styles and 3.2-only constructs have no Core
  equivalent today, and are **rejected by the profile** rather than dropped.
  Multipart uploads stay hand-written (`fileFields` overlay); see the README sections on Core limitations and multipart.
- Dependency risks to watch: `openapi-typescript` is in maintenance mode, its peer range excludes TypeScript 7 and it
  failed on TypeScript 7 in the spike (the evidence and exit criteria are in the spike README); it also accepts OpenAPI 3.2
  documents while silently omitting 3.2-only constructs, so the profile pins 3.1 and rejects them itself; Ajv's
  generated standalone code needs a bundling step; Ajv cannot validate an OpenAPI document against the official OAS schema
  unmodified (`$dynamicRef`), so document validation needs another engine or a patched schema.

## Open decisions for the owner

Format and extension (`*.apixa.yaml` versus bare `.apixa`), **OpenAPI 3.1 versus 3.2 (still open: evidence in the README,
the profile accepts 3.1.x only)**, whether `openapi-typescript` is kept or replaced, whether `allErrors` should ever be
the default for request-side validators (it is off for all today), whether `--secure` should be the default, whether
`explode: false` should map to Core's `queryArrayFormat`, how an error response without a body should behave, whether
`readOnly`/`writeOnly` should become separate request and response views, a file-field hint for multipart,
canonical interchange form (JSON versus strict YAML), where Apixa hints live (`x-apixa` versus a sidecar), whether pagination and `idKey` facts enter the contract,
path-parameter syntax in the file, contract versioning, how much OpenAPI interoperability ships and when, and whether the
`__proto__` guard for resource and operation names belongs in Core.
