# Contract spike (Apixa v4 M1, Phase 1)

**Status: experimental spike. Nothing here is published, exported or part of the public API.** It exists to
prove, with running code, that a language-independent API contract can drive the existing `defineApi()` and Core
without changing either. See [ADR 009](../../docs/decisions/009-universal-api-contracts.md) for the findings and
the decisions (finalized for the initial profile) and the questions that remain open.

**Phase 2** specifies the contract format in [`docs/contracts/`](../../docs/contracts/README.md) (an unimplemented
specification). `spec-conformance.test.ts` checks that specification against this spike: its three examples, its rules, its
diagnostic catalog, and the places where the spike is looser than the text (`GAP-n`; two of them need Ajv or a YAML
parser and are covered by the probes in `tools/` instead).

The one rule of this spike: **every OpenAPI construct is mapped to Core, carried in a generated sidecar, or
rejected with a stable diagnostic code. Nothing is silently dropped.**

## What is in here

| Path                                 | What it is                                                                                                                                                                                                                    |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fixtures/store.apixa.yaml`          | The authored Store contract: a restricted OpenAPI 3.1 document plus optional `x-apixa` hints.                                                                                                                                 |
| `fixtures/edge.apixa.yaml`           | A second, small contract that exercises everything Store does not (overrides, required query, optional body, `2XX`, HEAD, ...).                                                                                               |
| `fixtures/*.apixa.json`              | The canonical, key-sorted JSON form of each (strict `yaml` 1.2 parse). The tests read these.                                                                                                                                  |
| `contract.ts`                        | The proposed Contract model as TypeScript types only. JSON-serializable, no functions.                                                                                                                                        |
| `support/contract-profile.ts`        | **The profile as code**: `validateProfile(doc)` returns diagnostics (`APX0xx`). Pure, dependency-free.                                                                                                                        |
| `support/contract-plan.ts`           | **The mapping as code**: contract -> plan -> `defineApi` module text, schema set, validator types. Pure, dependency-free.                                                                                                     |
| `support/contract-checks.ts`         | Structural helpers shared by the above and by the Test A suite (JSON-only, `$ref` resolution, closed-world keys, parameter merge).                                                                                            |
| `support/standard-schema-adapter.ts` | Ajv-shaped validate function to Standard Schema V1. Types come from `@apixa/core`; no other imports.                                                                                                                          |
| `generated/`, `generated/edge/`      | **Generated** from the fixtures by `tools/generate.mjs`: types, standalone validators, `defineApi` glue.                                                                                                                      |
| `handwritten/`                       | The same Store written by hand the way users write it today (Zod, and entity-map only).                                                                                                                                       |
| `tools/`                             | Build-time spike generator, YAML loader, benchmarks, mutation check, runtime verification script, the Phase 2 probes (`probe-yaml-loader.mjs`, `probe-vocabulary.mjs`) and dependency list. Never run by CI, never published. |
| `*.test.ts(x)`                       | The acceptance tests (A: representation, B: validation, C: types, D: Core/mocking/files/React, E: architecture) and the review regressions (`contract-profile`, `contract-plan`, `edge-generation`, `ajv-security`).          |

`tools/generate.mjs` only does I/O and drives the three existing tools (openapi-typescript, Ajv, esbuild). Every
decision lives in the two pure `support/` modules, so the repository tests run them without installing anything.
`generate.mjs` imports them by path (Node strips the erasable TypeScript) and **stops before generating anything** when
the profile reports an error.

## Regenerating `generated/`

The generator needs build-time dependencies that are deliberately **not** in the repository's `package.json`. Install
them in a throwaway directory and run it from the repository root:

```bash
TOOLS="$(mktemp -d)" && cp tests/contract-spike/tools/{generate.mjs,yaml-to-json.mjs,package.json} "$TOOLS"
(cd "$TOOLS" && npm install --no-package-lock)
for name in store edge; do
  node "$TOOLS/yaml-to-json.mjs" tests/contract-spike/fixtures/$name.apixa.yaml tests/contract-spike/fixtures/$name.apixa.json
done
node "$TOOLS/generate.mjs" --contract tests/contract-spike/fixtures/store.apixa.json --out tests/contract-spike/generated
node "$TOOLS/generate.mjs" --contract tests/contract-spike/fixtures/edge.apixa.json  --out tests/contract-spike/generated/edge
npx prettier --write tests/contract-spike
```

Options: `--name <identifier>` (default: the file name before `.apixa`), `--all-errors` (**development only**, refused when
`NODE_ENV=production`; see "Ajv security") and `--allow-unbounded` (an explicit, loud opt-out of the secure default; never
for production generation). **Secure generation is the default**: unbounded `format`/`pattern`/`uniqueItems` are errors and
every schema must also pass Ajv's own `json-schema-secure` meta-schema.

Generation is deterministic: two runs produce byte-identical output. The committed files were produced with
`ajv 8.20.0`, `ajv-formats 3.0.1`, `esbuild 0.25.12`, `openapi-typescript 7.13.0` and `yaml 2.9.1` on Node 24.

## Running

```bash
corepack pnpm exec vitest run tests/contract-spike   # runtime tests
corepack pnpm typecheck                              # includes the type-equivalence assertions in this folder
```

The type-equivalence tests are compile-time assertions: Vitest does not typecheck, so `pnpm typecheck` is what makes
them bite.

## The profile: what happens to each OpenAPI construct

| Treatment                        | Constructs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mapped to Core**               | method + path (`{id}` becomes `:id`); path parameters (type only: Core does not validate them) and query parameters (merged by `in` + `name`, the operation winning over the path item); an `application/json` request body, optional unless `required: true`; JSON responses (`2xx`/`2XX` = success, `4xx`/`5xx`/ranges/`default` = one error union per resource; a declared body-less error adds the empty body to that union); an `Idempotency-Key` header on a write (its schema may only promise what a Core-generated UUID satisfies); `servers[0].url` as `baseURL`; `x-apixa` resource `path` and `idKey`; `x-apixa.builtin` (verified against Core's convention table). |
| **Carried in the sidecar**       | `operationId`, method, path template, `summary`, `deprecated`, `tags`; the **full security requirement of every operation, scopes included** (`[]` = public); the security schemes (type, scheme, API-key name/location, OAuth flow URLs and scope names, `openIdConnectUrl`); every `servers` entry with its `variables`; the warnings below (`contractWarnings`).                                                                                                                                                                                                                                                                                                              |
| **Documentation only**           | `info`, `description`s, examples, `externalDocs` (inside a schema only; elsewhere it is `APX004`), tag definitions: they stay in the contract (the source of truth) and are not reproduced in generated code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Accepted, reported (warning)** | `APX090` response headers (Core exposes none), `APX072` an unused resource, `APX070` `x-apixa` `envelope`/`pagination` (described contract facts: carried verbatim in the sidecar as `contractResources` for every declared resource, **not** enforced by Core; a non-object value is an error, `APX071`). `APX084` (an unbounded expensive keyword) is an **error** by default and only a warning under the explicit `--allow-unbounded`.                                                                                                                                                                                                                                       |
| **Rejected (error)**             | Everything else. The table below is the complete list; `contract-profile.test.ts` has at least one failing contract per code, and fails if a code loses its case.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

| Code     | Rejected because                                                                                                                                                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APX001` | `openapi` is not 3.1.x (3.2 is revisited later, see below)                                                                                                                                                                            |
| `APX002` | the contract is not plain JSON data                                                                                                                                                                                                   |
| `APX003` | an unsafe key (`__proto__`, `constructor`, `prototype`) anywhere                                                                                                                                                                      |
| `APX004` | an unknown key or an execution-policy key (closed world): `webhooks`, `callbacks`, `links`, `trace`, `query`, `additionalOperations`, path-item `$ref`, OpenAPI 3.0 `nullable`, `retry`, `timeout`, ...                               |
| `APX005` | a dangling, non-local or malformed `$ref`                                                                                                                                                                                             |
| `APX006` | a `$ref` of the wrong kind or outside `components` (including a schema `$ref` to anything but `#/components/schemas/...`)                                                                                                             |
| `APX007` | a `$ref` cycle that never reaches a body                                                                                                                                                                                              |
| `APX010` | a path Core cannot write (`{user-id}` is not `[A-Za-z0-9_]+`), a query string or empty segment                                                                                                                                        |
| `APX011` | two paths that are the same template (`/a/{x}` and `/a/{y}`)                                                                                                                                                                          |
| `APX012` | a path parameter that is undeclared, not `required`, or not in the path                                                                                                                                                               |
| `APX020` | `operationId` missing, duplicated or not an identifier                                                                                                                                                                                |
| `APX021` | `x-apixa.resource` missing/unknown, or the path is not the resource path or a continuation after `/`                                                                                                                                  |
| `APX022` | `x-apixa.builtin` unknown or not matching method + path                                                                                                                                                                               |
| `APX023` | a component, resource or operation name that is not a safe identifier, is reserved (`default`, `class`, `__proto__`, ...) or generated (`V`, `S`, `components`, ...)                                                                  |
| `APX024` | two operations with one generated name, or a custom operation named like a builtin                                                                                                                                                    |
| `APX025` | a generated name collides (derived validator vs component, contract name vs component/config/entity map)                                                                                                                              |
| `APX030` | a parameter location other than path/query/header (`cookie`, `querystring`)                                                                                                                                                           |
| `APX031` | a header parameter Core cannot declare or send (anything but `Idempotency-Key`; `Accept`/`Content-Type`/`Authorization` are ignored by OpenAPI itself)                                                                                |
| `APX032` | `style`/`explode` other than the defaults Core serializes (`form`+explode for query, `simple` for path)                                                                                                                               |
| `APX033` | a parameter without `schema`, an object-valued query parameter, a non-scalar path parameter                                                                                                                                           |
| `APX034` | the same parameter declared twice in one list                                                                                                                                                                                         |
| `APX035` | `Idempotency-Key` on GET/HEAD/OPTIONS                                                                                                                                                                                                 |
| `APX036` | a path-parameter schema with constraints beyond `type` (`minimum`, `format`, `pattern`, ... are not enforced by Core), or an `Idempotency-Key` schema a Core-generated UUID may not satisfy                                           |
| `APX040` | a request body on GET/HEAD                                                                                                                                                                                                            |
| `APX041` | a request body that is not exactly one `application/json` entry with a schema                                                                                                                                                         |
| `APX042` | `multipart/form-data` (see "Multipart and files")                                                                                                                                                                                     |
| `APX050` | a response status that is not `2xx`/`2XX`/`4xx`/`5xx`/`4XX`/`5XX`/`default` (`1XX`, `3XX`, lower-case ranges)                                                                                                                         |
| `APX051` | an operation with no `2xx` response                                                                                                                                                                                                   |
| `APX052` | several success responses with **different** shapes (Core has one `schema.response`); several statuses sharing one shape are fine                                                                                                     |
| `APX053` | a response body that is not exactly one JSON (`application/json` or `+json`) entry with a schema                                                                                                                                      |
| `APX054` | `default` as the only response (success cannot be told from failure)                                                                                                                                                                  |
| `APX060` | a security requirement naming an undeclared scheme, or an invalid scheme                                                                                                                                                              |
| `APX061` | an OAuth scope no flow of the scheme declares                                                                                                                                                                                         |
| `APX071` | an invalid `x-apixa` block: `x-apixa` or `x-apixa.resources` that is not an object, a resource definition that is `null`, an array, a string, a number or a boolean, an invalid resource `path`/`idKey`, or two resources on one path |
| `APX073` | an `x-apixa.profile` that is not a semantic version `1.x.y`                                                                                                                                                                           |
| `APX080` | a `$schema` other than JSON Schema 2020-12                                                                                                                                                                                            |
| `APX081` | `readOnly` / `writeOnly` (one schema serves request and response here, so the modifier would silently mis-validate)                                                                                                                   |
| `APX082` | a `format` ajv-formats does not know (Ajv strict mode would crash)                                                                                                                                                                    |
| `APX083` | a `pattern` that is invalid, over 256 characters, or has the nested-quantifier shape of catastrophic backtracking                                                                                                                     |
| `APX093` | `servers[0].url` that is not a concrete absolute `http(s)` URL (it becomes `baseURL`)                                                                                                                                                 |

## Core integration: the actual limitations

These are properties of Core as it is today (the spike changes none of it). Each is either enforced by the profile above
or pinned by a test.

- **One response schema per operation, one error schema per resource.** Status-specific response bodies are merged: the
  generator emits one `anyOf` of every JSON error body of the resource (component references **and inline schemas**),
  and Core applies it to every non-2xx body. A `422` body shaped like the `404` body is accepted
  (`core-validation.test.ts`, "LIMITATION"). Several success statuses are accepted only when they share one shape.
- **Error bodies.** A declared error response with **no** JSON body keeps working: Core hands `null` to `schema.error` for
  an empty body, so the generated union includes `{ type: "null" }` and the call fails with an `HttpError` (`data: null`).
  A body the contract does **not** declare (an HTML 502 page, an undeclared shape) still fails validation: Core raises a
  `SchemaValidationError` (phase `error`) with the HTTP `status` attached, instead of an `HttpError`. Pinned in
  `edge-generation.test.ts`.
- **The resource entity schema covers builtins only partly.** Core applies `schema.response` of a resource per builtin
  (`getById`/`create`/`update`/`patch` validate the entity; `getAll`/`getMany`/`createMany` validate each item; `getBy`/`findFirst`
  allow null; the rest are not covered) and never validates array-level constraints such as `maxItems`. The generator therefore
  skips a builtin's own response validator only when the contract is exactly the entity or a bare array of it; anything else
  keeps its own validator. The mode table is a copy of Core's, and a test compares it with Core's source.
- **A required query parameter is enforced** because Core validates a missing query as `undefined` and the generated
  validator is then not marked `optional`. A query with only optional parameters is marked `optional`.
- **An optional request body** must still be passed positionally: the method's type is `T | undefined`, so
  `create(undefined)` is valid, but the argument cannot be omitted. This is Core's call signature, not the contract's.
- **Header parameters cannot be declared.** Core has no per-operation header declaration, so every header parameter but
  `Idempotency-Key` is rejected (`APX031`) instead of being dropped. Auth headers belong to application middleware; the
  contract's security requirements (with scopes) are in `operationMeta` for it to read, and nothing authenticates from a contract.
- **Query arrays repeat the key** (`a=1&a=2`, OpenAPI `form` + `explode: true`). Core can also emit `comma`/`brackets`
  (`queryArrayFormat`), but that is a per-resource setting and cannot express one parameter being different, so the
  profile rejects `explode: false` and the other styles (`APX032`).
- **Builtins versus custom operations.** A builtin is emitted only for an explicit `x-apixa.builtin`; anything else is a
  custom operation, whose id goes through `options.params`, and which cannot be mocked (`MOCK_UNSUPPORTED`).
- **HEAD and OPTIONS** are generated as custom operations (Core supports both methods, no builtin exists for them).
- **The contract describes the wire; Core validates at fixed stages** (`schema.body`/`query` before the request key
  transform, `schema.response` after the response transform, `schema.error` on the raw body). With no `transforms` the
  shapes coincide; the generator never emits `transforms`.
- **Typed mocks.** Core's compile-time check rejects an inline `mock` for an entity with an enum and a nullable field (the
  same for a hand-written Zod client), so a mock overlay must be applied untyped. Pinned in `store-mock-types.test.ts`.
- **Core security prerequisites (not changed here; see ADR 009, decision 10).** Probed against Core as it is: a resource
  named `__proto__` (created from JSON) swaps the client's prototype and disappears from its keys; a path-parameter value of
  exactly `..` is sent as `/users/..` (values containing `/` are percent-encoded, so only `.`/`..` segments escape); and a
  literal `{id}` or `%2e%2e` value is encoded, not interpreted. The generator already rejects `__proto__`, `constructor`,
  `prototype` and `preset` as names (`APX003`, `APX023`), but a contract-generated client would still receive `..` from
  application data, so these need a Core decision before a production release.

## Multipart and files: the actual limitations

The generator **rejects** `multipart/form-data` request bodies (`APX042`) and every non-JSON response, including binary
downloads (`APX053`). That is a deliberate boundary, not a missing feature flag:

- Core's file handling is **configuration**, not schema: `fileFields` (declared on the **resource**, with `accept` and
  `maxSize`), the `multipart` options, an operation's `dataFormat: "multipart"`, and `File`/`Blob`/`FormData` bodies.
  The upload rules are checked by Core's file validation (`File validation failed`), which no JSON Schema replaces.
- A JSON Schema validator describes **JSON**. The contract's `type: string, format: binary` cannot validate a `File`
  instance, and `schema.body` sees the client-shaped object (with `File`s), so a generated body validator would reject
  every real upload.
- `multipart` also has per-part encoding (`encoding`), arrays of files and nested parts that no Core option expresses.

What works today is the app-side overlay: keep the multipart operation hand-written and spread `fileFields` over the
generated resource (`core-compat.test.ts`, "file handling over contract-style operations"). The contract may still
describe the upload for other tools; the Apixa profile just refuses to generate from it. A future decision could add an
`x-apixa` file-field hint that maps to `fileFields`; that is **not** built.

## Ajv security

Sources: Ajv's [security guidance](https://github.com/ajv-validator/ajv/blob/v8.20.0/docs/security.md) (read through Context7),
plus the measurements below (`tools/bench-allerrors.mjs`, Node 24, Apple silicon, 2026-12-13).

**What Ajv says.** Schemas are as trusted as application code. `pattern`/`format` on large strings, `patternProperties` on
large property names and `uniqueItems` on large non-scalar arrays can be very slow; mitigate with `maxLength`,
`propertyNames` and `maxItems`. "Do NOT use `allErrors` in production", because the mitigations only work if validation
stops at the first error. ajv-formats' regexes should all be assumed ReDoS-prone.

**What was measured** (a hostile response, valid or invalid):

| payload                                            | `allErrors: true`             | `allErrors: false` |
| -------------------------------------------------- | ----------------------------- | ------------------ |
| 100k invalid array items                           | 25.7 ms, 300000 errors, 55 MB | 0.2 ms, 1 error    |
| 300k invalid emails in a map                       | 107 ms, 300000 errors, 47 MB  | 33 ms, 1 error     |
| `uniqueItems` over 4k objects, root already failed | **229 ms** (quadratic)        | 0 ms               |
| valid 100k items                                   | 7.6 ms                        | 4.6 ms             |

`ajv-formats` `fast` mode was **not** adopted: it accepted a malformed address (`a.a.a...@x`) that `full` rejects.

**Decisions in the spike (all in `tools/generate.mjs`, `support/`, pinned by `ajv-security.test.ts`):**

1. **`allErrors` is OFF by default** (Ajv's own default). A response then reports its first failure, not every one;
   `--all-errors` is an explicit, documented opt-in (nicer diagnostics for request bodies in development; not for
   untrusted responses). The adapter additionally caps issues at `maxIssues: 100`.
2. **`ownProperties: true`**: inherited properties never satisfy `required`/`properties`, so the validated value is
   what `JSON.stringify` would send. Measured with `tools/bench-own.mjs` on a small object: 5.7 M validations/s against
   10.3 M without the option (that micro-benchmark only; the Phase 1 throughput comparison with Zod predates fail-fast
   and this option and was not repeated).
3. **Secure profile (the default; `--allow-unbounded` opts out loudly):** `format`/`pattern` need `maxLength`, `uniqueItems` needs
   `maxItems`, `patternProperties` needs `propertyNames` (`APX084`). The same rules are cross-checked against Ajv's own
   `json-schema-secure` meta-schema at generation time. The committed fixtures pass both.
4. **`pattern` is vetted** (`APX083`): valid with the `u` flag, at most 256 characters, no nested quantifier. This is a
   **heuristic, not a proof** (`^(a|a)*$` passes; there is a test that says so). A contract from a party you do not trust
   needs a real ReDoS checker at build time; none is added here because it would be a new dependency.
5. **No mutation, no code generation at run time**: `coerceTypes`, `useDefaults`, `removeAdditional` are refused at
   generation time; the committed validators have no `new Function`, `eval` or imports and run with
   `--disallow-code-generation-from-strings`; `$data` is never enabled.
6. **Recursion bombs fail closed.** A recursive schema validated against a payload nested thousands deep overflows the
   stack (the generated `Category` validator throws `RangeError` at about 5000 levels). The adapter turns that into a normal
   validation issue; verified **through Core** with a parsed 8000-level response, which becomes a `SchemaValidationError`
   (phase `response`), while 2000 levels still validate. Core's own depth limits (64 for key transforms) are not what answers here.
7. **Untrusted schemas are out of scope.** The generator treats the contract as build input (like source code): it is
   reviewed, compiled at build time and the output is committed. Nothing compiles a schema from the network at run time.

The store validators grew from 5.5 KB to 6.4 KB gzip (38.8 KB minified). That combines `ownProperties`, the new
`maxLength` bounds in the fixture and the generator changes; it was not attributed to one option.

## openapi-typescript: experimental

The generator uses `openapi-typescript` 7.13.0 only to produce `components`/`operations` types from the contract. It stays
**an experimental choice** until two risks are resolved:

- **Maintenance:** 7.13.0 is still the latest release as of 2026-12-13, published 2026-02-11 (ten months without a
  release); its `peerDependencies` are `typescript: ^5.x`.
- **TypeScript 7:** TypeScript 7.0.2 is now `latest`. It is outside the peer range, and the tool crashed on 7.0.2 in
  the Phase 1 spike, so the build pins TypeScript 5.8.3 in `tools/package.json`.
- It also bundles an old `@redocly/openapi-core` (1.34.25, which treats 3.2 as 3.1 "temporarily").

Isolation: the tool is invoked in exactly one place (step 1 of `tools/generate.mjs`) and its output is read only through `components[...]` and `operations[...]` type paths, so replacing it does not touch the contract model, the profile or the plan.

Exit criteria: a release that declares TypeScript 7 support and passes this spike's generation on it, **or** replacing it
(the generated config needs only `components` and `operations` types; `json-schema-to-typescript` was the alternative
compared in Phase 1). Consumers are unaffected either way: they read the emitted plain `.ts` declarations, never the tool.

## OpenAPI 3.1 versus 3.2: 3.1.x now, 3.2 revisited later

Decided for the initial profile (ADR 009, decision 2): restricted OpenAPI **3.1.x** only (`APX001`). This is a restricted
profile, **not** full OpenAPI compatibility. Evidence:

- 3.2.0 (spec text fetched from spec.openapis.org on 2026-12-13) adds the `QUERY` method and `additionalOperations`,
  `in: querystring`, `$self`, `itemSchema` (streaming), `oauth2MetadataUrl`, the device-authorization flow and tag
  hierarchy. JSON Schema stays 2020-12. The spec reserves the right to make low-impact backwards-incompatible changes in minors.
- **Tool experiment:** `openapi-typescript` 7.13.0 accepted `openapi: 3.2.0` without an error, generated identical output,
  and **silently omitted** a `QUERY` operation, an `additionalOperations` entry and an `in: querystring` parameter. A
  silently lossy toolchain is exactly what this profile exists to prevent, so 3.2 constructs are also rejected
  structurally (`APX004`, `APX030`) and Core has no `QUERY` method.
- Moving a 3.1 profile document to 3.2 only changes the version string, so waiting is cheap.
- To investigate before revisiting 3.2: official 3.2 document validation, Redocly and other-language generators' 3.2
  support, and whether Apixa wants any 3.2-only feature.

## Runtimes: what was actually executed

`tools/verify-runtimes.mjs` (a script, not a CI test: it needs a browser and a network install of `edge-runtime`; no
production code is involved) ran the committed **Store validators**, on 2026-12-13:

| Runtime                                                                                                                 | Result                                                                   |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Vercel Edge Runtime (`edge-runtime` package; code generation from strings disabled)                                     | `new Function` blocked; valid payload accepted; invalid payload rejected |
| Chromium 159 via `playwright-core`, `Content-Security-Policy: default-src 'none'; script-src 'self'` (no `unsafe-eval`) | `new Function` blocked; valid payload accepted; invalid payload rejected |

**Not executed:** Cloudflare `workerd`; the full generated **client** (Core + config) in a browser or edge runtime (the
repository's `pnpm verify:browser` and `pnpm verify:edge` exercise the packed `apixa` package, not the generated config,
and need a build); Firefox and WebKit.

## Contract vocabulary and versions

| Field             | Meaning                                                                                                                                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `openapi`         | The OpenAPI specification version (`3.1.x`).                                                                                                                                                                                                      |
| `info.version`    | The version of the API described by this contract.                                                                                                                                                                                                |
| `x-apixa.profile` | The Apixa **contract-profile** version, semantic (`1.0.0`): MAJOR = a contract that was accepted may now be rejected or mean something else; MINOR = additive constructs; PATCH = diagnostic or documentation fixes. This reader accepts `1.x.y`. |

Authoring files are `*.apixa.yaml` (strict YAML 1.2: no anchors, aliases, merge keys or custom tags), normalized by
`tools/yaml-to-json.mjs` to deterministic key-sorted JSON (`*.apixa.json`), which is also a supported interchange form.
There is no new contract syntax: the file is OpenAPI 3.1 plus `x-apixa`.

## Mutation check of the regression tests

For each reviewed finding the corrected behavior was reverted in the source and the `contract-plan`, `contract-profile` and
`edge-generation` suites re-run (`tools/mutation-check.py`; a one-off check, not CI). Every revert is caught.

| Reverted behavior                                       | Failing tests |
| ------------------------------------------------------- | ------------- |
| required query treated as optional                      | 2             |
| optional request body ignored                           | 3             |
| path and operation parameters concatenated              | 6             |
| inline error schemas dropped                            | 3             |
| constant-name collisions ignored                        | 4             |
| resource prefix not on a segment boundary               | 2             |
| range (`2XX`) success ignored                           | 2             |
| HEAD / OPTIONS skipped                                  | 34            |
| nested `$ref` pointer dropped                           | 1             |
| declared body-less error not added to the union         | 3             |
| path-parameter constraints not checked                  | 2             |
| list builtin treated as covered despite `maxItems`      | 1             |
| constant names fold a digit after `_`                   | 1             |
| a nullable builtin (`getBy`) treated as list-covered    | 2             |
| contract name not checked against generated identifiers | 8             |
| secure is no longer the default                         | 1             |
| profile accepted without a semantic version             | 3             |
| profile version accepts non-strings (an array)          | 1             |
| sidecar facts only for resources with operations        | 1             |
| malformed `x-apixa.resources` map treated as empty      | 17            |
| non-object resource entry skipped silently              | 17            |
| `contractServers` not reserved                          | 4             |
| OAuth scopes reduced to scheme names                    | 1             |
