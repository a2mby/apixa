# Traceability matrix

> **Status: unimplemented specification (Apixa v4, M1 Phase 2).** Every rule of the specification, traced to what proves it. The evidence is the unpublished [Phase 1 spike](../../tests/contract-spike/README.md) and the Phase 2 tests and probes below. A rule tagged `F` is **not** enforced by the spike: it is a requirement that a later implementation must meet, and this matrix is the list of them. A test (`tests/contract-spike/spec-conformance.test.ts`) fails if a rule exists in the specification and not here, if the tags disagree, or if a diagnostic code is undocumented.

**237 rules:** 85 `E` enforced with a diagnostic · 47 `T` pinned by a test · 14 `P` probed once · 62 `D` definitions and decisions · 29 `F` future requirements.

## Legend

| Tag | Meaning                                                                                                     |
| --- | ----------------------------------------------------------------------------------------------------------- |
| `E` | **Enforced**: the Phase 1 profile reports it with an `APX` code, and a test pins that                       |
| `T` | **Tested**: a test pins the behavior; there is no diagnostic                                                |
| `P` | **Probed**: observed with the spike's tools on 2026-12-14, repeatable with the scripts below, **not in CI** |
| `D` | **Definition or decision**: a definition, a policy or a recommendation; nothing executable                  |
| `F` | **Future**: the spike does not enforce it. See [Gaps in the Phase 1 spike](#gaps-in-the-phase-1-spike)      |

| Abbreviation                       | Meaning                                                                                                                                                                                                                                                                                 |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FF, SR, SP, CO, IN                 | The document that defines the rule: [file-format](./file-format.md), [schema-reference](./schema-reference.md), [specification-v1](./specification-v1.md), [compatibility](./compatibility.md), [interoperability](./interoperability.md)                                               |
| CP                                 | [`contract-profile.test.ts`](../../tests/contract-spike/contract-profile.test.ts): every error code has a failing contract                                                                                                                                                              |
| CR                                 | [`contract-representation.test.ts`](../../tests/contract-spike/contract-representation.test.ts) (A1 to A7, RED-1 to RED-7)                                                                                                                                                              |
| PL                                 | [`contract-plan.test.ts`](../../tests/contract-spike/contract-plan.test.ts)                                                                                                                                                                                                             |
| EG                                 | [`edge-generation.test.ts`](../../tests/contract-spike/edge-generation.test.ts)                                                                                                                                                                                                         |
| CV                                 | [`core-validation.test.ts`](../../tests/contract-spike/core-validation.test.ts)                                                                                                                                                                                                         |
| CC                                 | [`core-compat.test.ts`](../../tests/contract-spike/core-compat.test.ts)                                                                                                                                                                                                                 |
| AS                                 | [`ajv-security.test.ts`](../../tests/contract-spike/ajv-security.test.ts)                                                                                                                                                                                                               |
| JV                                 | [`json-schema-validation.test.ts`](../../tests/contract-spike/json-schema-validation.test.ts)                                                                                                                                                                                           |
| AR                                 | [`architecture.test.ts`](../../tests/contract-spike/architecture.test.ts)                                                                                                                                                                                                               |
| SC                                 | [`spec-conformance.test.ts`](../../tests/contract-spike/spec-conformance.test.ts), added in Phase 2: the examples, the document drift checks, and a table of pinned behaviors including every `GAP` except GAP-15 and GAP-16 (they need Ajv or a YAML parser, so the probes cover them) |
| ADR9                               | [ADR 009](../decisions/009-universal-api-contracts.md), with the decision number (§n)                                                                                                                                                                                                   |
| probe:yaml                         | [`tools/probe-yaml-loader.mjs`](../../tests/contract-spike/tools/probe-yaml-loader.mjs): the loader vectors `LV-n` of [file-format.md](./file-format.md#loader-conformance-vectors) run through the spike loader                                                                        |
| probe:ajv, probe:formats, probe:ts | [`tools/probe-vocabulary.mjs`](../../tests/contract-spike/tools/probe-vocabulary.mjs): a battery of schemas through the profile, Ajv with the generator's options, `ajv-formats` and `openapi-typescript`                                                                               |

Probes need `yaml`, `ajv`, `ajv-formats` and `openapi-typescript`, which the repository deliberately does not depend on; run them from a throwaway directory as the [spike README](../../tests/contract-spike/README.md#regenerating-generated) describes for the generator. Versions used: `yaml` 2.9.1, `ajv` 8.20.0, `ajv-formats` 3.0.1, `openapi-typescript` 7.13.0, Node 24.

## Rule matrix

### File format and YAML

| ID     | Tag | In  | Rule                                                                                                        | Evidence                                          |
| ------ | --- | --- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| FMT-1  | D   | FF  | An authoring file SHOULD be named `<name>.apixa.yaml`.                                                      | ADR9 §1                                           |
| FMT-2  | D   | FF  | There is no registered media type.                                                                          | convention                                        |
| FMT-3  | D   | FF  | One file holds exactly one contract.                                                                        | ADR9 §1                                           |
| FMT-4  | P   | FF  | A contract MUST be a single YAML 1.2 document, using the YAML 1.2 core schema.                              | probe:yaml LV-14, LV-15                           |
| FMT-5  | P   | FF  | A file with more than one document (`---` separators) MUST be rejected.                                     | probe:yaml LV-16                                  |
| FMT-6  | F   | FF  | An empty file, or a file whose root is not a mapping, MUST be rejected.                                     | GAP-16 · LV-17 · APX002 only after loading (CP)   |
| FMT-7  | P   | FF  | Duplicate mapping keys MUST be rejected, wherever they occur.                                               | probe:yaml LV-1                                   |
| FMT-8  | P   | FF  | Anchors (`&a`) and aliases (`*a`) MUST be rejected.                                                         | probe:yaml LV-2                                   |
| FMT-9  | F   | FF  | The merge key `<<` MUST be rejected as a mapping key, even without an anchor.                               | GAP-16 · LV-3                                     |
| FMT-10 | F   | FF  | Every explicit tag (`!name`, `!!name`) MUST be rejected.                                                    | GAP-16 · LV-4, LV-5, LV-6                         |
| FMT-11 | F   | FF  | Every mapping key MUST be a string scalar.                                                                  | GAP-16 · LV-7, LV-8                               |
| FMT-12 | F   | FF  | A plain scalar that YAML resolves to a number MUST be written in JSON number syntax (RFC 8259 §6).          | GAP-16 · LV-9, LV-10                              |
| FMT-13 | F   | FF  | Numbers MUST be finite and integers MUST lie within ±(2⁵³−1).                                               | GAP-16 · LV-11, LV-12                             |
| FMT-14 | F   | FF  | Strings MUST be well-formed Unicode: a lone surrogate (an unpaired `\ud800`–`\udfff`) MUST be rejected.     | GAP-16 · LV-13                                    |
| FMT-15 | F   | FF  | Input MUST be valid UTF-8.                                                                                  | GAP-16 · LV-19, LV-20                             |
| FMT-16 | P   | FF  | Comments are allowed and carry no meaning.                                                                  | probe:yaml                                        |
| FMT-17 | D   | FF  | Flow style and block style are equivalent.                                                                  | YAML 1.2 definition                               |
| FMT-18 | P   | FF  | YAML syntax errors MUST be reported with a line and column, and MUST NOT be followed by profile validation. | probe:yaml (yaml 2.9.1 reports line and column)   |
| FMT-19 | F   | FF  | A JSON input MUST be rejected when an object has duplicate member names.                                    | GAP-16 · SC (JSON.parse keeps the last duplicate) |

### Data model

| ID    | Tag | In  | Rule                                                                                                                                        | Evidence                  |
| ----- | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| DAT-1 | E   | FF  | A contract MUST be plain JSON data.                                                                                                         | APX002 · CP, CR A2        |
| DAT-2 | E   | FF  | The keys `__proto__`, `constructor` and `prototype` MUST be rejected at any depth, including as the _name_ of a schema property (`APX003`). | APX003 · CP, CR A7, RED-6 |
| DAT-3 | T   | FF  | The order of members in an object has no meaning.                                                                                           | CR A3, A5                 |
| DAT-4 | D   | FF  | `null` is a value, distinct from an absent member.                                                                                          | definition                |
| DAT-5 | D   | FF  | A reader MUST NOT apply Unicode normalization to keys or strings.                                                                           | definition                |

### Canonical JSON

| ID    | Tag | In  | Rule                                                                                                                                                   | Evidence                                                           |
| ----- | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| CAN-1 | F   | FF  | The canonical form MUST be the RFC 8785 serialization, encoded as UTF-8 without a byte-order mark.                                                     | GAP-14 · SC (RFC 8785 reference vs the spike's canonicalStringify) |
| CAN-2 | F   | FF  | Object members MUST be sorted by the UTF-16 code units of their keys, computed on the key strings themselves and not by relying on the iteration or... | GAP-14 · SC (RFC 8785 reference vs the spike's canonicalStringify) |
| CAN-3 | T   | FF  | The canonical form has no insignificant whitespace and no trailing newline.                                                                            | SC (the committed *.apixa.json is not canonical bytes)             |
| CAN-4 | T   | FF  | Numbers MUST be serialized as ECMAScript `Number` to string, as JCS requires (`1.0` and `1` are both `1`; `-0` is `0`; `1e21` is `1e+21`; `1e-7` is... | SC (JCS reference on number and string vectors)                    |
| CAN-5 | T   | FF  | Strings MUST be escaped as JCS requires: `\b \t \n \f \r \" \\`, every other control character below U+0020 as lower-case `\u00xx`, and every other... | SC (JCS reference on number and string vectors)                    |
| CAN-6 | T   | FF  | The canonical form MUST be independent of how the contract was authored: YAML or JSON, key order, quoting style, block or flow style, line endings,... | CR A3, RED-5 · SC                                                  |
| CAN-7 | T   | FF  | The identity of a contract is the SHA-256 digest of its canonical bytes, written as 64 lower-case hexadecimal characters.                              | SC (SHA-256 vectors of the three examples)                         |
| CAN-8 | D   | FF  | A reader MUST NOT assign meaning to key order, so it MAY emit generated artifacts in any deterministic order.                                          | spike README (two generator runs are byte-identical)               |

### Error reporting

| ID    | Tag | In  | Rule                                                                                                                                                   | Evidence                                                               |
| ----- | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| ERR-1 | P   | FF  | A loader error SHOULD name the file, the line and the column of the offending YAML node and the rule that failed.                                      | probe:yaml                                                             |
| ERR-2 | T   | FF  | A profile diagnostic has a stable `code`, a `severity` (`error` or `warning`), a `path` and a `message` (diagnostics.md).                              | SC · CP (formatDiagnostic)                                             |
| ERR-3 | T   | FF  | Profile diagnostic paths use the Phase 1 form: `$`, then `.key` for object members and `[i]` for array elements, with the key text unescaped (`$.pa... | SC (path form of real diagnostics)                                     |
| ERR-4 | D   | FF  | A reader SHOULD report every diagnostic it finds, errors before warnings, rather than stopping at the first.                                           | SHOULD; validateProfile collects all diagnostics after its early exits |

### JSON Schema

| ID     | Tag | In  | Rule                                                                                                                                                   | Evidence                                                 |
| ------ | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| SCH-1  | E   | SR  | The dialect of every schema in a contract is fixed: the OAS 3.1 base dialect, with the OAS-only keywords treated as annotations (SCH-12).              | APX004 · SC                                              |
| SCH-2  | E   | SR  | `$schema`, when present in a schema, MUST equal `https://json-schema.org/draft/2020-12/schema` (`APX080`).                                             | APX080 · CP, SC (OAS dialect id rejected)                |
| SCH-3  | E   | SR  | Every keyword outside the table in section 3 MUST be rejected, not ignored (`APX004`).                                                                 | APX004 · CP, SC                                          |
| SCH-4  | E   | SR  | A schema `$ref` MUST be a local reference whose target starts with `#/components/schemas/` and resolves in the same document (`APX005` dangling or...  | APX005, APX006 · CP, SC                                  |
| SCH-5  | T   | SR  | `$defs` may be declared inside a component schema, but a reference MUST reach it through the full document pointer (`#/components/schemas/Name/$def... | APX006 · SC (#/$defs rejected; full pointer accepted)    |
| SCH-6  | E   | SR  | A `$ref` cycle MUST pass through a schema body (a real property, item or applicator).                                                                  | APX007 · CP                                              |
| SCH-7  | P   | SR  | `$ref` MAY have sibling keywords (`description`, `type`, ...), as JSON Schema 2020-12 allows.                                                          | probe:ajv ($ref siblings)                                |
| SCH-8  | E   | SR  | `pattern` and every key of `patternProperties` MUST be a valid ECMAScript regular expression under the `u` flag, at most 256 characters, without a...  | APX083 · CP                                              |
| SCH-9  | E   | SR  | The _secure profile_ is the default.                                                                                                                   | APX084 · CP, AS                                          |
| SCH-10 | F   | SR  | A schema MUST be _typed_, so that no keyword is silently inapplicable.                                                                                 | GAP-15 · probe:ajv (strictTypes / strictTuples failures) |
| SCH-11 | E   | SR  | `$id`, `$anchor`, `$dynamicRef`, `$dynamicAnchor` and `$vocabulary` are rejected (`APX004`).                                                           | APX004 · SC                                              |
| SCH-12 | P   | SR  | `title`, `description`, `$comment`, `default`, `examples`, `example`, `deprecated`, `discriminator`, `xml`, `externalDocs`, `contentEncoding`, `con... | probe:ajv · PL (useDefaults refused)                     |
| SCH-13 | E   | SR  | `format` MUST be one of the 24 names in Appendix A (`APX082`).                                                                                         | APX082 · CP                                              |
| SCH-14 | P   | SR  | The generated validators assert the formats in Appendix A (a malformed `email` is invalid) except `password` and `binary`, which are annotations.      | probe:formats (ajv-formats 3.0.1, full)                  |
| SCH-15 | P   | SR  | `int32` is range-checked; `int64` is not (a JSON number cannot represent the range).                                                                   | probe:formats (ajv-formats 3.0.1, full)                  |
| SCH-16 | E   | SR  | A nullable value is `type: [T, "null"]` or `anyOf` with `{ type: "null" }`.                                                                            | APX004 · CP, SC                                          |
| SCH-17 | D   | SR  | _Optional_ and _nullable_ are independent: a property absent from `required` may be missing; a property whose type includes `"null"` may be `null`.    | JSON Schema definition                                   |
| SCH-18 | P   | SR  | `additionalProperties: false` inside a schema that another schema composes with `allOf` rejects the composing schema's own properties (the closed s... | probe:ajv (allOf of a closed component)                  |
| SCH-19 | D   | SR  | An open object (no `additionalProperties`) accepts unknown properties and validates only the declared ones.                                            | JSON Schema definition                                   |
| SCH-20 | E   | SR  | `readOnly` and `writeOnly` MUST NOT be used (`APX081`).                                                                                                | APX081 · CP                                              |
| SCH-21 | D   | SR  | Multipart and file payloads are not JSON Schema in this profile: `type: string, format: binary` cannot validate a `File`.                              | ADR9 §7 · APX042 · CP                                    |

### Validation behavior

| ID    | Tag | In  | Rule                                                                                                                                                   | Evidence                                                  |
| ----- | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| VAL-1 | T   | SR  | Validators are generated at build time as standalone code with no `eval` and no `new Function`, and they run with code generation from strings disa... | JV, AS (self-contained, no eval)                          |
| VAL-2 | T   | SR  | A validator MUST be a pure check.                                                                                                                      | AS, PL (ownProperties; coercion refused)                  |
| VAL-3 | T   | SR  | A validator MUST stop at the first failure (_fail fast_).                                                                                              | AS (allErrors off; 100k-item benchmark)                   |
| VAL-4 | T   | SR  | The Standard Schema adapter reports at most 100 issues (`maxIssues`), de-duplicates identical `(path, message)` pairs, and returns the original val... | AS (maxIssues 100)                                        |
| VAL-5 | T   | SR  | Validation fails closed on hostile nesting: a recursive schema validated against a payload nested thousands of levels deep overflows the stack; the... | AS (8000-level response through Core)                     |
| VAL-6 | D   | SR  | The contract is trusted build input, like source code.                                                                                                 | ADR9 §4                                                   |
| VAL-7 | T   | SR  | Where a schema is checked is fixed by Core and not chosen by the contract: `schema.body` and `schema.query` see the client-shaped data before the r... | CV, wire-vs-client tests                                  |
| VAL-8 | P   | SR  | The committed Store validators were also run once, outside CI (`tools/verify-runtimes.mjs`, 2026-12-13), in Chromium 159 under a Content-Security-P... | spike README, tools/verify-runtimes.mjs (one-off, not CI) |

### Generated types

| ID    | Tag | In  | Rule                                                                                                                                                   | Evidence                             |
| ----- | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| TYP-1 | P   | SR  | Generated types are a best-effort projection of the schema; the runtime validator is authoritative.                                                    | probe:ts (openapi-typescript 7.13.0) |
| TYP-2 | T   | SR  | For the schemas the Store and Edge fixtures use, the type of the generated client is strictly equal (`Equal`, compiled with `tsc`) to the hand-writ... | store-equivalence, edge-types tests  |
| TYP-3 | D   | SR  | `openapi-typescript` is an experimental, isolated build-time choice (ADR 009, decision 3); its output is read only through `components` and `operat... | ADR9 §3                              |

### Document

| ID     | Tag | In  | Rule                                                                                                                                                   | Evidence                     |
| ------ | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| DOC-1  | E   | SP  | `openapi` MUST be a string of the form `3.1.<patch>` (`APX001`).                                                                                       | APX001 · CP, SC              |
| DOC-2  | E   | SP  | The Document object is _closed_: only the fields above are allowed (`APX004`).                                                                         | APX004 · CP, SC              |
| DOC-3  | E   | SP  | `info` and `paths` MUST be present objects (`APX004`).                                                                                                 | APX004 · SC                  |
| DOC-4  | E   | SP  | Execution-policy vocabulary MUST NOT appear as a structural key anywhere: `retry`, `timeout`, `middleware`, `transport`, `transforms`, `mock`, `hea... | APX004 · CP, CR RED-3, RED-7 |
| DOC-5  | F   | SP  | Every field a contract uses MUST have the type OpenAPI 3.1 gives it: booleans are booleans, strings are strings, arrays are arrays.                    | GAP-2 · SC                   |
| DOC-6  | F   | SP  | `info.title` and `info.version` MUST be strings.                                                                                                       | GAP-1 · SC                   |
| DOC-7  | D   | SP  | `info.version` SHOULD follow semantic versioning and MUST change when the described API changes (compatibility.md).                                    | definition                   |
| DOC-8  | E   | SP  | `servers` MUST be an array with at least one entry, and `servers[0].url` MUST be a concrete absolute `http` or `https` URL with no template variabl... | APX093 · PL, SC              |
| DOC-9  | T   | SP  | Further entries MAY use server `variables` and MAY have a `description`.                                                                               | PL, EG (contractServers)     |
| DOC-10 | E   | SP  | Servers on a path item or an operation are rejected (`APX004`); there is one server list per document.                                                 | APX004 · SC                  |
| DOC-11 | E   | SP  | Each tag is `{ name, description? }` (`APX004` for any other key, including `externalDocs`).                                                           | APX004 · SC                  |

### Operations and paths

| ID     | Tag | In  | Rule                                                                                                                                                   | Evidence                               |
| ------ | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| OPS-1  | D   | SP  | Apixa metadata MUST NOT change what an operation means to any other tool.                                                                              | definition                             |
| OPS-2  | D   | SP  | Apixa conventions (resources, builtin names) are a _projection_ onto an existing description.                                                          | definition                             |
| OPS-3  | E   | SP  | A path key MUST start with `/` and MUST NOT contain `?`, `#` or an empty segment (`//`) (`APX010`).                                                    | APX010 · CP                            |
| OPS-4  | E   | SP  | A path template variable MUST match `[A-Za-z0-9_]+` and braces MUST balance (`APX010`), because Core writes `{id}` as `:id`.                           | APX010 · CP                            |
| OPS-5  | E   | SP  | Two paths that differ only in the names of their variables (`/a/{x}` and `/a/{y}`) are the same template and MUST NOT both appear (`APX011`).          | APX011 · CP                            |
| OPS-6  | E   | SP  | A Path Item MAY contain `summary`, `description`, `parameters` and the methods `get`, `put`, `post`, `delete`, `patch`, `head`, `options`.             | APX004 · CP, SC (trace, servers, $ref) |
| OPS-7  | D   | SP  | Path-level `summary` and `description` are documentation only.                                                                                         | definition                             |
| OPS-8  | E   | SP  | `operationId` MUST be present, unique in the document, and a safe identifier (`APX020`).                                                               | APX020 · CP                            |
| OPS-9  | T   | SP  | `summary`, `deprecated` and `tags` are carried in the generated sidecar; `description` is documentation only.                                          | PL (operationMeta)                     |
| OPS-10 | D   | SP  | An operation keeps its universal HTTP meaning: `GET` and `HEAD` read, `POST` creates or acts, `PUT` replaces, `PATCH` changes, `DELETE` removes, `O... | definition                             |
| OPS-11 | F   | SP  | `responses` MUST be present and contain at least one entry.                                                                                            | GAP-3 · SC                             |
| OPS-12 | E   | SP  | Every operation MUST carry `x-apixa.resource` (`APX021`).                                                                                              | APX021 · CP, SC                        |
| OPS-13 | E   | SP  | The Core operation name is `builtin`, else `name`, else `operationId`.                                                                                 | APX024 · CP, PL                        |
| OPS-14 | F   | SP  | An operation MUST NOT set both `builtin` and `name`.                                                                                                   | GAP-5 · SC                             |
| OPS-15 | T   | SP  | HEAD and OPTIONS operations are generated as custom operations; Core has no builtin for them.                                                          | PL, EG (HEAD / OPTIONS)                |
| OPS-16 | T   | SP  | A custom operation cannot be mocked by Core's mocking layer (`MOCK_UNSUPPORTED`); mocks are application code.                                          | CC (MOCK_UNSUPPORTED)                  |

### Parameters

| ID     | Tag | In  | Rule                                                                                                                                                   | Evidence                                    |
| ------ | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| PAR-1  | E   | SP  | `in` MUST be `path`, `query` or `header`.                                                                                                              | APX030 · CP                                 |
| PAR-2  | E   | SP  | A parameter MUST have a `schema` (`APX033`).                                                                                                           | APX033 · CP, SC                             |
| PAR-3  | T   | SP  | A parameter is identified by `(in, name)`; header names compare case-insensitively.                                                                    | EG, PL (override, header case)              |
| PAR-4  | E   | SP  | The same `(in, name)` twice in one list is an error, never merged (`APX034`).                                                                          | APX034 · CP                                 |
| PAR-5  | E   | SP  | A parameter MAY be a `$ref` to `#/components/parameters/<name>` (`APX005`, `APX006`).                                                                  | APX005, APX006 · CP                         |
| PAR-6  | F   | SP  | A `$ref` object MUST NOT carry sibling fields.                                                                                                         | GAP-7 · SC                                  |
| PAR-7  | D   | SP  | `required` defaults to `false` for `query` and `header` parameters.                                                                                    | OpenAPI default                             |
| PAR-8  | E   | SP  | Every `{variable}` of a path MUST have a path parameter declaration, every path parameter MUST appear in the path, and each MUST be `required: true... | APX012 · CP                                 |
| PAR-9  | E   | SP  | The type of a path parameter MUST be `string`, `integer` or `number` (`APX033`).                                                                       | APX033 · CP                                 |
| PAR-10 | E   | SP  | A path-parameter schema MAY carry `type` and descriptive keywords only.                                                                                | APX036 · CP                                 |
| PAR-11 | T   | SP  | Core does not validate path parameters.                                                                                                                | SC (the planner emits no path validator)    |
| PAR-12 | E   | SP  | Only `style: simple` is supported for a path parameter (`APX032`).                                                                                     | APX032 · CP                                 |
| PAR-13 | E   | SP  | For a builtin, the path variable MUST be named `id` (`getById` on `/users/{userId}` is `APX022`).                                                      | APX022 · SC                                 |
| PAR-14 | E   | SP  | The type MUST be a scalar (`string`, `integer`, `number`, `boolean`, or an `enum` of them) or an array of scalars.                                     | APX033 · CP                                 |
| PAR-15 | E   | SP  | Only `style: form` with `explode: true` is supported, which is also the default.                                                                       | APX032 · CP                                 |
| PAR-16 | T   | SP  | An array is sent as a repeated key: `status=paid&status=shipped`.                                                                                      | SC (Core buildQueryString default 'repeat') |
| PAR-17 | T   | SP  | Query parameters are validated: all query parameters of an operation become one JSON Schema `{ type: object, properties: {...}, required: [...] }`...  | PL, EG (required query enforced)            |
| PAR-18 | F   | SP  | A query parameter's type MUST NOT include `"null"`.                                                                                                    | GAP-13 · SC                                 |
| PAR-19 | E   | SP  | The only header parameter the profile accepts is `Idempotency-Key`, on a write method (`POST`, `PUT`, `PATCH`, `DELETE`).                              | APX031, APX035, APX036 · CP, PL             |
| PAR-20 | T   | SP  | A header parameter named `Accept`, `Content-Type` or `Authorization` is accepted and ignored, as OpenAPI says it SHALL be.                             | SC                                          |
| PAR-21 | E   | SP  | Every other header parameter is rejected (`APX031`).                                                                                                   | APX031 · CP                                 |
| PAR-22 | D   | SP  | Authentication headers are described by security schemes (section 8), never by header parameters.                                                      | definition                                  |

### Request bodies

| ID    | Tag | In  | Rule                                                                                                                                                   | Evidence                       |
| ----- | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| BOD-1 | E   | SP  | Only `application/json` is supported.                                                                                                                  | APX041 · CP, SC                |
| BOD-2 | E   | SP  | `multipart/form-data` is rejected (`APX042`).                                                                                                          | APX042 · CP                    |
| BOD-3 | E   | SP  | `GET` and `HEAD` MUST NOT have a request body (`APX040`).                                                                                              | APX040 · CP                    |
| BOD-4 | T   | SP  | A body is required only when `required: true`; otherwise it is optional.                                                                               | EG, edge-types (optional body) |
| BOD-5 | T   | SP  | The body schema is validated at run time by Core's `schema.body`, on the client-shaped value before any request key transform.                         | CV (phase 'body')              |
| BOD-6 | E   | SP  | A request body MAY be a `$ref` to `#/components/requestBodies/<name>` (`APX005`, `APX006`).                                                            | APX005, APX006 · SC            |
| BOD-7 | F   | SP  | A builtin that takes no body (`delete`) MUST NOT declare one, and a builtin that needs one (`create`, `update`, `patch`, `createMany`, `deleteMany`... | GAP-12 · SC                    |

### Responses and errors

| ID     | Tag | In  | Rule                                                                                                                                                   | Evidence                            |
| ------ | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| RSP-1  | E   | SP  | Redirects and informational responses are transport behavior, not part of the contract (`APX050`).                                                     | APX050 · CP, SC                     |
| RSP-2  | E   | SP  | An operation MUST declare at least one success response (`APX051`).                                                                                    | APX051, APX054 · CP                 |
| RSP-3  | E   | SP  | Several success responses are accepted only when they have the same shape: the same schema, or none (`APX052`).                                        | APX052 · CP                         |
| RSP-4  | E   | SP  | A response MAY have no `content` (a body-less response such as `204`) or exactly one JSON entry (`application/json` or a `…+json` type such as `app... | APX053 · CP                         |
| RSP-5  | F   | SP  | Every Response object MUST have a `description` string, as OpenAPI requires.                                                                           | GAP-4 · SC                          |
| RSP-6  | E   | SP  | A response MAY be a `$ref` to `#/components/responses/<name>` (`APX005`, `APX006`).                                                                    | APX004, APX005, APX006 · CP, SC     |
| RSP-7  | E   | SP  | Response `headers` are accepted as documentation only and reported as a warning (`APX090`): Core exposes no response headers to the caller.            | APX090 · CP                         |
| RSP-8  | T   | SP  | One response schema per operation.                                                                                                                     | CV (LIMITATION)                     |
| RSP-9  | T   | SP  | One error schema per resource.                                                                                                                         | CV, EG, PL (error union)            |
| RSP-10 | T   | SP  | A declared error response with no body adds the empty body (`null`) to that union, so the call fails with an `HttpError` (`data: null`), not a vali... | EG (bodiless error)                 |
| RSP-11 | T   | SP  | An error body that the contract does not declare (an HTML 502 page, an unexpected shape) fails validation: Core raises a `SchemaValidationError` (p... | EG, CV (phase 'error')              |
| RSP-12 | T   | SP  | `default` and the `4XX`/`5XX` ranges contribute their bodies to the resource error union exactly like numeric error statuses.                          | EG (default, ranges)                |
| RSP-13 | T   | SP  | Core applies a resource-level entity schema to a builtin per builtin (`getById`, `create`, `update`, `patch` validate the entity; `getAll`, `getMan... | PL (ENTITY_SCHEMA_MODE equals Core) |
| RSP-14 | D   | SP  | Because validation is not status-specific, a contract SHOULD give each error a schema that is distinguishable by content (a `code` or `type` proper... | guidance                            |

### Components and references

| ID    | Tag | In  | Rule                                                                                                                                                   | Evidence                                                |
| ----- | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| CMP-1 | E   | SP  | `components` is closed: `examples`, `links`, `callbacks`, `pathItems` and every other key are rejected (`APX004`).                                     | APX004 · SC                                             |
| CMP-2 | E   | SP  | An unreferenced component is still checked for the keys it may contain (`APX004`), for the schemas it holds (`APX005`–`APX007`, `APX080`–`APX084`)...  | APX004, APX060, APX081 · SC (an unreferenced component) |
| CMP-3 | E   | SP  | Component schema names MUST be safe identifiers (section 11) (`APX023`).                                                                               | APX023 · CP, SC                                         |
| CMP-4 | E   | SP  | A `$ref` MUST be a same-document reference starting with `#/`.                                                                                         | APX005 · CP, CR RED-4                                   |
| CMP-5 | E   | SP  | A `$ref` MUST point into the section that matches what it replaces: a parameter into `parameters`, a response into `responses`, a request body into... | APX006 · CP                                             |
| CMP-6 | T   | SP  | Pointers follow RFC 6901: `~0` is `~`, `~1` is `/`, a fragment is percent-decoded, array indexes are canonical decimal.                                | CR A4, EG (nested pointer)                              |
| CMP-7 | E   | SP  | A chain of references MUST end.                                                                                                                        | APX007 · CP                                             |
| CMP-8 | D   | SP  | References are resolved against the same document only.                                                                                                | definition                                              |
| CMP-9 | F   | SP  | Every component MUST satisfy all the rules of the construct it is, whether or not an operation uses it: an unreferenced parameter with `in: cookie`... | GAP-18 · SC                                             |

### Security

| ID     | Tag | In  | Rule                                                                                                                                                   | Evidence                                                |
| ------ | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| SEC-1  | D   | SP  | A contract MUST NOT contain secrets: no client secret, token, password, key value or example credential.                                               | definition · enforcement is future (no secret scanning) |
| SEC-2  | D   | SP  | How a credential is obtained, refreshed and attached is application code (a token provider, middleware).                                               | definition                                              |
| SEC-3  | E   | SP  | The scheme fields above MUST be present and of the right kind (`APX060`).                                                                              | APX060 · CP                                             |
| SEC-4  | F   | SP  | An `oauth2` scheme's `flows` MUST use only `implicit`, `password`, `clientCredentials` and `authorizationCode`, each with the URLs OpenAPI requires... | GAP-8 · SC                                              |
| SEC-5  | D   | SP  | OAuth scope names are declared by the flows (`scopes: { name: description }`); the contract carries names and descriptions only.                       | definition                                              |
| SEC-6  | T   | SP  | Accepted schemes are carried in the generated sidecar (type, scheme, `bearerFormat`, API-key name and location, OAuth flow URLs and scope names, `o... | PL, EG (securitySchemes)                                |
| SEC-7  | T   | SP  | `security` is a list of requirement objects.                                                                                                           | OpenAPI 3.1 semantics · SC ([{}] accepted)              |
| SEC-8  | T   | SP  | An operation's `security` overrides the document's.                                                                                                    | PL, EG (operationMeta.security)                         |
| SEC-9  | E   | SP  | Every scheme named by a requirement MUST be declared (`APX060`), and its scopes MUST be an array of strings (`APX060`).                                | APX060 · CP                                             |
| SEC-10 | E   | SP  | For an `oauth2` scheme, every scope MUST be declared by at least one of its flows (`APX061`).                                                          | APX061 · CP · SC (OpenID Connect scopes unchecked)      |
| SEC-11 | T   | SP  | The full requirement of every operation, scopes included, is carried in the generated sidecar (`operationMeta`), for application code and documenta... | PL                                                      |
| SEC-12 | E   | SP  | A contract is untrusted input to a build.                                                                                                              | APX002, APX003 · CP, CR                                 |
| SEC-13 | T   | SP  | Expensive validation is bounded by default (SCH-9), `allErrors` is off (VAL-3), patterns are vetted heuristically (SCH-8), validation never mutates... | AS, PL                                                  |
| SEC-14 | D   | SP  | A contract from a party that is not trusted additionally needs a real ReDoS checker at build time.                                                     | ADR9 §4                                                 |
| SEC-15 | D   | SP  | Core prerequisites recorded in ADR 009, decision 10 (`__proto__` resource names, `..` path values) are separate follow-ups and may need Core change... | ADR9 §10                                                |

### The x-apixa extension

| ID    | Tag | In  | Rule                                                                                                                                                   | Evidence                                    |
| ----- | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| XA-1  | E   | SP  | The document-level `x-apixa` MUST be an object whose only fields are `profile` and `resources` (`APX004`, `APX071`).                                   | APX004, APX071 · CP                         |
| XA-2  | F   | SP  | `profile` MUST be present.                                                                                                                             | GAP-10 · SC                                 |
| XA-3  | E   | SP  | `profile` MUST be a string of the form `MAJOR.MINOR.PATCH` (three decimal integers).                                                                   | APX073 · CP                                 |
| XA-4  | D   | SP  | The meaning of MAJOR, MINOR and PATCH, backward compatibility and the behavior on a future version are in compatibility.md.                            | compatibility.md                            |
| XA-5  | E   | SP  | `resources` MUST be an object whose values are objects.                                                                                                | APX071 · CP                                 |
| XA-6  | E   | SP  | A resource name MUST be a safe identifier that is not reserved or generated (`APX023`).                                                                | APX023 · CP                                 |
| XA-7  | E   | SP  | `path` MUST be a string that starts with `/` and has no `{…}` template, `?`, `#` or trailing slash (`APX071`).                                         | APX071 · CP                                 |
| XA-8  | F   | SP  | A resource `path` SHOULD NOT be `/` or contain an empty segment (`//`).                                                                                | GAP-11 · SC                                 |
| XA-9  | E   | SP  | `idKey`, when present, MUST be a non-empty string (`APX071`).                                                                                          | APX071 · CP                                 |
| XA-10 | F   | SP  | `idKey` MUST NOT be `__proto__`, `constructor` or `prototype`, and SHOULD name a property of the resource's entity schema.                             | GAP-6 · SC                                  |
| XA-11 | E   | SP  | An operation belongs to the resource it names, and its path MUST equal the resource `path` or continue it after a `/` (`/users` and `/users/{id}`,...  | APX021 · CP, PL (segment boundary)          |
| XA-12 | T   | SP  | `idKey` is Apixa configuration, not a client option chosen per call, and it is emitted into the generated client configuration.                        | PL (idKey emitted)                          |
| XA-13 | E   | SP  | A resource that no operation names is a warning (`APX072`).                                                                                            | APX072 · CP                                 |
| XA-14 | E   | SP  | The resources map MAY be empty only if there is no operation; in practice every operation names a resource, so a contract needs at least one (`APX0... | APX021 · CP                                 |
| XA-15 | E   | SP  | `x-apixa` on an operation MUST be an object with only `resource`, `builtin` and `name` (`APX004`).                                                     | APX004, APX021 · CP                         |
| XA-16 | E   | SP  | `builtin`, when present, MUST be a builtin name from Core's convention table (Appendix B), and the operation's method and its path relative to the...  | APX022 · CP, AR (architecture)              |
| XA-17 | E   | SP  | `name`, when present, MUST be a safe identifier that is not reserved (`APX023`) and unique in its resource (`APX024`).                                 | APX023, APX024 · CP                         |
| XA-18 | D   | SP  | Custom operations are first-class.                                                                                                                     | definition                                  |
| XA-19 | F   | SP  | The profile checks the method and path of a builtin hint only.                                                                                         | GAP-12 · SC                                 |
| XA-20 | E   | SP  | Execution policy is never expressed under `x-apixa` (`APX004`, execution-policy key): no retry, timeout, transform, mock, middleware, token provide... | APX004 · CR RED-3, RED-7                    |
| XA-21 | E   | SP  | `envelope`, when present, MUST be an object (`APX071`) whose only allowed key is `unwrap` (`APX004`).                                                  | APX004, APX070, APX071 · CP                 |
| XA-22 | D   | SP  | Status: metadata only.                                                                                                                                 | ADR9 §8 · decision O-3                      |
| XA-23 | T   | SP  | The generator carries `envelope` verbatim in the sidecar (`contractResources`) and does not emit Core's `response.unwrap`.                             | SC (the generated config has no unwrap)     |
| XA-24 | F   | SP  | If envelope is ever executed, its value MUST be a non-empty string of `.`-separated segments (an optional leading `$.`), none empty, none `__proto_... | GAP-9 · SC                                  |
| XA-25 | D   | SP  | Why it is not executable yet.                                                                                                                          | ADR9 §8 · decision O-3                      |
| XA-26 | E   | SP  | `pagination`, when present, MUST be an object (`APX071`) with only the keys above (`APX004`, including nested `params` and `fields`).                  | APX004, APX070, APX071 · CP                 |
| XA-27 | D   | SP  | Status: metadata only.                                                                                                                                 | ADR9 §8 · decision O-3                      |
| XA-28 | T   | SP  | The generator carries `pagination` verbatim in the sidecar (`contractResources`) and emits no Core pagination configuration.                           | SC (the generated config has no pagination) |
| XA-29 | F   | SP  | The Phase 1 vocabulary cannot describe Core's pagination fully: Core's `page` strategy requires the response field paths of `page` and `pageSize`,...  | GAP-9 · SC                                  |
| XA-30 | D   | SP  | Page indexing, optionality of each field, and validation of a paginated response against its schema are therefore unspecified in profile 1.0.0.        | ADR9 §8 · decision O-3                      |

### Names

| ID    | Tag | In  | Rule                                                                                                                                                   | Evidence            |
| ----- | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| NAM-1 | E   | SP  | A name MUST match `[A-Za-z_][A-Za-z0-9_]*` (`APX020`, `APX023`).                                                                                       | APX020, APX023 · CP |
| NAM-2 | E   | SP  | A name MUST NOT be a reserved word: `__proto__`, `constructor`, `prototype`, `preset`, and the JavaScript and TypeScript words in Appendix A (`APX0... | APX020, APX023 · CP |
| NAM-3 | E   | SP  | An `operationId` or a component schema name MUST NOT be a name the generated module declares itself (`S`, `V`, `components`, `operations`, `paths`,... | APX020, APX023 · CP |
| NAM-4 | E   | SP  | A generated name MUST NOT collide with another: a derived validator name with a component, a contract name with a component or the generated config... | APX025 · PL         |
| NAM-5 | D   | SP  | Renaming an `operationId` changes the Core operation name unless `x-apixa.name` or `builtin` fixes it, so it is a breaking change for TypeScript ca... | guidance            |

### Diagnostics model

| ID    | Tag | In  | Rule                                                                        | Evidence |
| ----- | --- | --- | --------------------------------------------------------------------------- | -------- |
| DIA-1 | T   | SP  | A reader returns a list of diagnostics `{ code, severity, path, message }`. | CP, PL   |
| DIA-2 | D   | SP  | Codes are stable.                                                           | ADR9     |
| DIA-3 | T   | SP  | The path form is the Phase 1 form of ERR-3 in file-format.md.               | SC       |
| DIA-4 | D   | SP  | Nothing unsupported is silently ignored.                                    | ADR9     |

### Versioning

| ID     | Tag | In  | Rule                                                                                                                                                   | Evidence                                                            |
| ------ | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| VER-1  | D   | CO  | The three fields are independent.                                                                                                                      | ADR9 §9 · definition                                                |
| VER-2  | D   | CO  | A MAJOR change is any change that can make a document that a reader of the previous major accepted be rejected or mean something different: removin... | ADR9 §9 · definition                                                |
| VER-3  | D   | CO  | A MINOR change is additive: a new optional construct, a construct that was rejected becoming supported, a new status or media type, a new diagnosti... | ADR9 §9 · definition                                                |
| VER-4  | D   | CO  | A PATCH change changes no accepted document and no meaning: wording, examples, clarifications, a corrected typo in a diagnostic message.               | ADR9 §9 · definition                                                |
| VER-5  | D   | CO  | Bringing a reader into line with the published text is not a profile change.                                                                           | ADR9 §9 · definition                                                |
| VER-6  | E   | CO  | A reader that implements major version 1 MUST accept `x-apixa.profile` values `1.x.y` and MUST reject every other value with `APX073`: `2.0.0`, `1`... | APX073 · CP                                                         |
| VER-7  | T   | CO  | A reader accepts any `1.x.y`, including a minor version newer than the one it implements (the Phase 1 test accepts `1.4.12`).                          | CP (1.4.12 accepted)                                                |
| VER-8  | E   | CO  | Forward compatibility is fail-closed.                                                                                                                  | APX004 · CP                                                         |
| VER-9  | F   | CO  | When a reader reports `APX004` or another rejection and the document declares a `profile` newer than the reader implements, the diagnostic SHOULD s... | GAP-17                                                              |
| VER-10 | D   | CO  | Backward compatibility is the MINOR rule: a reader that implements `1.n` accepts every document valid under any `1.m`, `m ≤ n`, and gives it the sa... | definition                                                          |
| VER-11 | D   | CO  | A document SHOULD declare the lowest profile version that contains every construct it uses, so that it stays readable by the widest set of readers.    | definition                                                          |
| VER-12 | T   | CO  | `x-apixa.profile` is the Apixa profile only.                                                                                                           | SC (3.1.0 and 3.1.9 read identically)                               |
| VER-13 | D   | CO  | Under a resource, the names `envelope` and `pagination` are reserved as inert metadata for the whole 1.x line (specification-v1.md, 9.4 and 9.5).      | decision O-3                                                        |
| VER-14 | D   | CO  | A construct is deprecated in a MINOR release: it keeps working and a warning is reported.                                                              | policy                                                              |
| VER-15 | D   | CO  | A deprecated construct is documented with the version that deprecated it and its replacement.                                                          | policy                                                              |
| VER-16 | T   | CO  | Diagnostic codes are stable and are never reused for another meaning.                                                                                  | CP (README lists every code) · SC (diagnostics.md lists every code) |
| VER-17 | E   | CO  | The profile accepts OpenAPI 3.1.x, any patch (`3.1.0`, `3.1.1`, `3.1.2`, ...) (`APX001`).                                                              | APX001 · SC                                                         |
| VER-18 | E   | CO  | OpenAPI 3.0.x is rejected (`APX001`): its Schema Object is an older, differently defined JSON Schema subset (`nullable`, a boolean `exclusiveMinimu... | APX001 · CP                                                         |
| VER-19 | E   | CO  | OpenAPI 3.2.x is rejected (`APX001`) and its new constructs are also rejected structurally (`QUERY`, `additionalOperations`, `$self`, `itemSchema`,... | APX001, APX004, APX030 · CP, SC                                     |
| VER-20 | D   | CO  | Why: the Phase 1 experiment fed a 3.2.0 document to `openapi-typescript` 7.13.0, which accepted it and silently omitted a `QUERY` operation, an `ad... | spike README (3.1 versus 3.2)                                       |
| VER-21 | D   | CO  | Admitting `3.2.x` later is a MINOR change if every 3.1 construct keeps its meaning and the new constructs are either supported or still rejected; i... | policy                                                              |
| VER-22 | D   | CO  | The profile is a restricted subset of OpenAPI 3.1, not a claim of full OpenAPI compatibility.                                                          | policy                                                              |
| VER-23 | D   | CO  | The schema dialect is part of the profile (schema-reference.md).                                                                                       | policy                                                              |
| VER-24 | D   | CO  | The canonical form and its digest (file-format.md) identify a contract revision.                                                                       | policy                                                              |
| VER-25 | D   | CO  | Upgrading a contract to a newer profile is an edit of `x-apixa.profile` plus the adoption of new constructs.                                           | policy                                                              |

### Interoperability

| ID     | Tag | In  | Rule                                                                                                                                                   | Evidence                                   |
| ------ | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| INT-1  | D   | IN  | Apixa extensions MUST be isolated under `x-apixa`.                                                                                                     | design · Phase 2 interoperability evidence |
| INT-2  | D   | IN  | JSON Schema in a contract MUST remain standard JSON Schema 2020-12 in the OAS 3.1 dialect: no Apixa-specific schema keyword exists (schema-referenc... | design · Phase 2 interoperability evidence |
| INT-3  | E   | IN  | No JavaScript or TypeScript semantics leak into the contract.                                                                                          | APX002, APX004 · CR                        |
| INT-4  | D   | IN  | The converse does not hold: a valid OpenAPI 3.1 document is not necessarily a valid Apixa contract, because the profile is restricted (compatibilit... | design · Phase 2 interoperability evidence |
| INT-5  | D   | IN  | Give every operation a descriptive, stable `operationId` that says what it does (`listOrders`, `cancelOrder`), never one derived from the path or f... | guidance (followed by the three examples)  |
| INT-6  | D   | IN  | Give every operation a `summary` (one line) and a `description` where behavior is not obvious, every parameter a `description`, and every schema an... | guidance (followed by the three examples)  |
| INT-7  | D   | IN  | Prefer named, reusable components (`#/components/schemas/Order`) to inline schemas, and one error shape per class of error.                            | guidance (followed by the three examples)  |
| INT-8  | D   | IN  | Group operations with `tags` and describe each tag.                                                                                                    | guidance (followed by the three examples)  |
| INT-9  | D   | IN  | State limits in the schema (`maxLength`, `maxItems`, `minimum`) so a reader knows the bounds; the secure profile requires them for formats and patt... | guidance (followed by the three examples)  |
| INT-10 | D   | IN  | Make errors machine-distinguishable by content (a `code` or `type` property), because validation is not status-specific (RSP-14).                      | guidance (followed by the three examples)  |
| INT-11 | D   | IN  | Keep unsupported things out of the contract rather than carrying them as comments: the profile tells an agent exactly what it may use, and every re... | guidance (followed by the three examples)  |

## Gaps in the Phase 1 spike

The spike is evidence that the architecture works, not a conforming reader. Where it is looser than this specification, `SC` contains a test named `GAP-n` that **pins the lenient behavior**, for every gap except GAP-15 and GAP-16: they need Ajv or a YAML parser, which the repository does not depend on, so they are covered only by the probes, which are not in CI. When a later implementation closes a gap that has a test, that test fails, which is the signal to move the rule from `F` to `E` here and delete the test. Closing a gap is a conformance fix, not a profile change ([compatibility.md, VER-5](./compatibility.md#11-what-a-major-minor-and-patch-change-is)).

| Gap    | What Phase 1 does                                                                                                                                                                                                         | Rule(s)                        |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| GAP-1  | accepts a missing or non-string `info.title` and `info.version`                                                                                                                                                           | DOC-6                          |
| GAP-2  | checks no value types: `required: "yes"` makes a query parameter silently optional; `deprecated: "yes"` passes                                                                                                            | DOC-5                          |
| GAP-3  | accepts `responses: {}`; a missing `responses` passes the profile and **throws a `TypeError` in the planner**                                                                                                             | OPS-11                         |
| GAP-4  | accepts a response with no `description` or a numeric one                                                                                                                                                                 | RSP-5                          |
| GAP-5  | accepts `builtin` together with `name` and silently drops `name`                                                                                                                                                          | OPS-14                         |
| GAP-6  | accepts `idKey: "__proto__"`                                                                                                                                                                                              | XA-10                          |
| GAP-7  | silently drops sibling fields next to an object `$ref` (`{ $ref, required: true }`)                                                                                                                                       | PAR-6                          |
| GAP-8  | accepts any OAuth flow name, an empty `flows`, a flow with no URLs, and any `http` `scheme`                                                                                                                               | SEC-4                          |
| GAP-9  | validates no value of `envelope` or `pagination` (`strategy: "banana"`, `unwrap: 5`, `pageBase: 2`)                                                                                                                       | XA-24, XA-29                   |
| GAP-10 | accepts a missing `x-apixa.profile`                                                                                                                                                                                       | XA-2                           |
| GAP-11 | accepts a resource `path` of `/` or with `//`                                                                                                                                                                             | XA-8                           |
| GAP-12 | verifies method and path of a builtin hint only: a `delete` builtin with a body, a `getAll` that returns an object                                                                                                        | XA-19, BOD-7                   |
| GAP-13 | accepts `type: [string, "null"]` on a query parameter                                                                                                                                                                     | PAR-18                         |
| GAP-14 | `canonicalStringify` and `yaml-to-json.mjs` order integer-like keys first, so they differ from RFC 8785 for `edge.apixa.json`                                                                                             | CAN-1, CAN-2                   |
| GAP-15 | a schema that violates the typing and tuple rules (`properties` without `type: object`, a `prefixItems` tuple without `minItems`, ...) passes the profile and fails later in the generator, with no `APX` code            | SCH-10                         |
| GAP-16 | the loader accepts `<<`, `!!binary`, `!!set`, non-string keys, `014`/`0x1F`, `.inf`/`1e400` (as `null`), integers above 2⁵³, lone surrogates, invalid UTF-8, an empty or scalar root, and duplicate JSON members          | FMT-6, FMT-9 to FMT-15, FMT-19 |
| GAP-17 | no diagnostic mentions a newer declared profile                                                                                                                                                                           | VER-9                          |
| GAP-18 | applies the location, style, header, media-type and status rules only to components that an operation references: an unreferenced `cookie` parameter, a two-media-type response and a `multipart/form-data` body all pass | CMP-9                          |

Other observations from the same probes that are **not** rule violations but affect users:

- The **spike README** lists `externalDocs` as "documentation only" for the whole document; the profile accepts it **only inside a schema** (`APX004` elsewhere). This specification follows the profile.
- The **spike `contract.ts`** comments that `x-apixa.resource` defaults to the first tag, then the first path segment ("strict mode refuses to guess"). The profile has no such mode: the resource is **required** (`APX021`). This specification follows the profile.
- `Accept`, `Content-Type` and `Authorization` header parameters are accepted and ignored, which is the single sanctioned exception to "nothing is silently ignored" (**PAR-20**).
- `$schema` equal to the OpenAPI dialect id is rejected (`APX080`) even though OpenAPI says tooling MUST support that id (**SCH-2**, open question **Q-4**).
- Every other `x-*` extension is rejected (`APX004`), including ones common in OpenAPI tooling (**DOC-2**, open question **Q-1**).
- `PROFILE_RULES` lists `APX084` as a `warning`; it is an **error** by default and a warning only under the explicit `--allow-unbounded` opt-out.

## Owner decisions

These decisions are **not** made by this specification. Each has a recommendation, and each changes a rule above or the Phase 3 plan. The architecture of [ADR 009](../decisions/009-universal-api-contracts.md) is not reopened by any of them.

| ID  | Decision                                                                | Recommendation                                                                                                                                                                                                                                                                                                         | Rules                                                                                           |
| --- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| O-1 | Canonical form: RFC 8785, or the spike's "key-sorted JavaScript object" | **Adopt RFC 8785 exactly.** The spike differs only for objects that mix integer-like keys with others (response status maps). Another language cannot reproduce the spike's bytes. Nothing published depends on them                                                                                                   | CAN-1, CAN-2, [file-format.md](./file-format.md#compatibility-with-the-phase-1-key-sorted-json) |
| O-2 | Is `x-apixa.profile` required?                                          | **Required.** Without it a document written for a later major profile is read under this one. Cost: one line per contract                                                                                                                                                                                              | XA-2                                                                                            |
| O-3 | `envelope` and `pagination`                                             | **Keep them accepted as inert metadata (the ADR as written), reserve the names for the whole 1.x line, and do not execute them in Phase 3.** The alternative is to reject them in 1.0.0 (an ADR amendment) so a MINOR can introduce executable forms later. Executing them under today's names would be a MAJOR change | XA-21 to XA-30, VER-13                                                                          |
| O-4 | Reserve diagnostic ranges for the loader and generator                  | **Reserve `APX1xx` (loader) and `APX2xx` (generator)**; no code is defined yet                                                                                                                                                                                                                                         | [diagnostics.md](./diagnostics.md#reserved-ranges-proposed)                                     |
| O-5 | Diagnostic path format                                                  | **Keep the Phase 1 `$.a.b[0]` form for display and add an RFC 6901 `pointer` field**; the current form is ambiguous for keys containing `.`                                                                                                                                                                            | ERR-3                                                                                           |
| O-6 | Ship a machine-readable schema of the profile?                          | **Not now.** Phase 3 may add a **structural-only** schema generated from the rule table ([README](./README.md#machine-readable-validation))                                                                                                                                                                            | -                                                                                               |
| O-7 | Is the specification allowed to be stricter than Phase 1?               | **Yes.** The 29 `F` rules are requirements for the Phase 3 reader; closing them is a conformance fix, not a profile MAJOR change. Contracts that relied on the spike's leniency must be fixed                                                                                                                          | VER-5, all `F` rules                                                                            |

Open questions that this specification surfaces but does not decide (vendor extensions, name mangling, resource inference, the dialect URI, status-specific errors, `readOnly`/`writeOnly` views, `allErrors` for requests, file-field extension, Core security prerequisites, OpenAPI 3.2, the `openapi-typescript` replacement) are `Q-1` to `Q-12` in the open-questions list of [ADR 009](../decisions/009-universal-api-contracts.md#open-questions-genuinely-unresolved).
