# Schema reference: JSON Schema in an Apixa contract

> **Status: unimplemented specification (Apixa v4, M1 Phase 2).** Nothing here is implemented in the published package. The evidence is the unpublished [Phase 1 spike](../../tests/contract-spike/README.md) plus Phase 2 probes run on 2026-12-14 against `ajv` 8.20.0, `ajv-formats` 3.0.1 and `openapi-typescript` 7.13.0. Rule tags are explained in [file-format.md](./file-format.md); every rule is in [traceability.md](./traceability.md). The owner approved decisions O-1 to O-7 and Q-1 to Q-4 on 2026-12-16 and they are written into the rules; an evidence tag says only what the Phase 1 spike does.

This document is part of the normative specification of profile `1.0.0` ([specification-v1.md](./specification-v1.md)). It says which JSON Schema a contract may contain, how the schema is interpreted, and where JSON Schema's general capabilities are **not** accepted by the profile. JSON Schema describes **JSON on the wire**; it never describes a JavaScript value ([ADR 009](../decisions/009-universal-api-contracts.md)).

## 1. Dialect

OpenAPI 3.1 and JSON Schema 2020-12 are related but not identical. Three things are easy to confuse:

| Name                                                                                       | What it is                                                                                                                                                               |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `https://json-schema.org/draft/2020-12/schema`                                             | The JSON Schema 2020-12 general-purpose meta-schema: core, applicator, unevaluated, validation, meta-data, format-annotation and content vocabularies                    |
| `https://spec.openapis.org/oas/3.1/dialect/base`                                           | The **OAS dialect**: 2020-12 **plus** the OAS base vocabulary (`discriminator`, `xml`, `externalDocs`, `example`). It is the default for every OpenAPI 3.1 Schema Object |
| A standalone `.json` file with `"$schema": "https://json-schema.org/draft/2020-12/schema"` | A JSON Schema document in 2020-12, with no OAS vocabulary and no OpenAPI context                                                                                         |

OpenAPI 3.1 says a Schema Object is processed with the OAS dialect unless the document sets `jsonSchemaDialect` or the schema sets `$schema`, and that tooling MUST support the OAS dialect id. A schema taken from a contract is therefore **not** automatically a valid standalone 2020-12 document (its OAS keywords are unknown there), and a standalone 2020-12 schema is not automatically an OAS Schema Object.

**Decision Q-4 (approved 2026-12-16):** a contract may name either of the two official identifiers, in the places where a dialect may be named, and no other.

| Identifier                                       | Meaning in the profile                                         |
| ------------------------------------------------ | -------------------------------------------------------------- |
| `https://spec.openapis.org/oas/3.1/dialect/base` | The OAS 3.1 base dialect: the default when nothing is declared |
| `https://json-schema.org/draft/2020-12/schema`   | The JSON Schema 2020-12 dialect                                |

Rules for profile `1.0.0`:

- **SCH-1** `F` The dialect of a schema is the first of: the `$schema` of its root Schema Object, the `jsonSchemaDialect` of the document, the OAS 3.1 base dialect. A schema's identifier MUST be exactly one of the two above. Both mean the same thing to a conforming reader: **SCH-22**. (Phase 1 fixes the dialect to 2020-12 and rejects `jsonSchemaDialect` and the OAS identifier.)
- **SCH-2** `F` `$schema` and `jsonSchemaDialect` are compared as **exact, case-sensitive strings**. Any other value is rejected (`APX080`): draft-04, draft-06, draft-07, 2019-09, the OpenAPI 3.0 schema, a custom meta-schema, a relative reference, an `http:` spelling, a trailing `#` (`https://json-schema.org/draft/2020-12/schema#`), a different case, a non-string. `$schema` MAY appear only in a **root Schema Object**: a component schema, or the `schema` of a parameter, a header or a media type. In a subschema it is rejected (`APX080`), as JSON Schema 2020-12 requires when there is no `$id` (**SCH-11** rejects `$id`). Authors SHOULD omit both: the default is the right answer. (Phase 1 accepts `$schema` equal to the 2020-12 identifier at any depth, and rejects the OAS identifier.)
- **SCH-3** `E` Every keyword outside the table in section 3 MUST be rejected, not ignored (`APX004`), except `x-` extensions, which are annotations ([specification-v1.md, **EXT-1**](./specification-v1.md#25-specification-extensions)). Plain JSON Schema 2020-12 is a _superset_ of what a contract may use.
- **SCH-22** `F` **Exact semantics of the two identifiers.** (a) They are aliases for validation: the vocabulary of section 3, the assertions and the annotations are the same under both, and the OAS-only keywords `discriminator`, `xml`, `externalDocs` and `example` are annotations under both (under the 2020-12 identifier they are unknown keywords, which JSON Schema 2020-12 collects as annotations; the profile accepts them either way and never asserts them). (b) The identifier selects no meta-schema: a reader checks a schema against the table of section 3, not against the dialect's meta-schema. (c) `format` is asserted under both (**SCH-14**), although both dialects treat it as an annotation by default. (d) A document may mix them: `jsonSchemaDialect` of one and a root `$schema` of the other is valid, and the root `$schema` wins for that schema. (e) Declaring either identifier never changes a schema's meaning, so adding or removing it is not a breaking change to the API ([compatibility.md](./compatibility.md#2-openapi-versions)).
- **SCH-23** `F` A generator MUST NOT pass the OpenAPI identifier to a validator that does not know it. Probe, Ajv 8.20.0 (`ajv/dist/2020`): `$schema` equal to the OAS identifier fails the compilation with `no schema with key or ref`, while the 2020-12 identifier compiles; `openapi-typescript` 7.13.0 accepts both and `jsonSchemaDialect`. The generator MUST therefore remove `$schema` from every schema before compiling it. It carries the declared dialect in the sidecar.

## 2. Where schemas occur

A schema may appear as `components.schemas.<Name>`, as the `schema` of a parameter or header, and as the `schema` of a media-type entry of a request body or response. Component schemas are the unit of reuse. Boolean schemas (`true`, `false`) are valid anywhere a subschema is valid.

## 3. The supported vocabulary

_Supported_ below means: accepted by the profile (no diagnostic), compiled by the Phase 1 generator under the options of section 8, and exercised by a probe or test. _Annotation_ means accepted and kept in the contract, but it never changes validation. The _Generated TypeScript_ column is the output of `openapi-typescript` 7.13.0 and is best effort (section 9).

| Keyword group                                                               | Status                | Validation behavior                                                                | Generated TypeScript                                   |
| --------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `type`: `string`, `number`, `integer`, `boolean`, `null`, `object`, `array` | Supported             | exact; `integer` rejects `1.5`                                                     | `string`, `number`, `boolean`, `null`, object, array   |
| `type` as an array (`[string, "null"]`, `[string, integer]`)                | Supported             | any listed type                                                                    | a union                                                |
| `enum`, `const`                                                             | Supported             | exact JSON equality                                                                | literal union / literal                                |
| `properties`, `required`                                                    | Supported             | needs `type: object` (**SCH-10**)                                                  | `{ a: T; b?: U }`                                      |
| `additionalProperties` (boolean or schema)                                  | Supported             | needs `type: object`                                                               | `{ [key: string]: T }` for a schema; otherwise ignored |
| `propertyNames`, `minProperties`, `maxProperties`                           | Supported             | applied                                                                            | `minProperties`/`maxProperties` not reflected          |
| `patternProperties`                                                         | Supported             | needs `propertyNames` (**SCH-9**)                                                  | index signature                                        |
| `dependentRequired`, `dependentSchemas`                                     | Supported             | applied                                                                            | **not reflected**                                      |
| `unevaluatedProperties`                                                     | Supported             | applied (use it to close an `allOf` composition)                                   | **not reflected**                                      |
| `items`, `minItems`, `maxItems`                                             | Supported             | applied                                                                            | `T[]`                                                  |
| `prefixItems` with `items: false`                                           | Supported             | fixed-length tuple needs `minItems` = `maxItems` = length (**SCH-10**)             | tuple `[A, B]`                                         |
| `contains`, `minContains`, `maxContains`, `unevaluatedItems`                | Supported             | applied (`unevaluatedItems` has strict tuple rules)                                | **not reflected**                                      |
| `uniqueItems`                                                               | Supported             | quadratic; needs `maxItems` (**SCH-9**)                                            | `T[]`                                                  |
| `minLength`, `maxLength`                                                    | Supported             | counted in Unicode code points                                                     | `string`                                               |
| `pattern`                                                                   | Supported             | ECMAScript, `u` flag; bounded and vetted (**SCH-8**, **SCH-9**)                    | `string`                                               |
| `format`                                                                    | Supported             | **asserted** for the formats of section 5                                          | `string` / `number`                                    |
| `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`  | Supported             | `multipleOf` uses a precision of 8 decimal places                                  | `number`                                               |
| `allOf`, `anyOf`, `oneOf`                                                   | Supported             | `oneOf` requires exactly one match                                                 | intersection / union                                   |
| `not`, `if`, `then`, `else`                                                 | Supported             | applied; `type` needed beside type-specific keywords (**SCH-10**)                  | `unknown` (**not reflected**)                          |
| `$ref`                                                                      | Supported             | local to `components/schemas` only (**SCH-4**); siblings allowed                   | reference                                              |
| `$defs`                                                                     | Supported with caveat | reachable only by a full pointer (**SCH-5**)                                       | **unreliable**: emitted as a required `$defs` property |
| `title`, `description`, `$comment`, `default`, `examples`, `deprecated`     | Annotation            | never affects validation; `default` is **never applied**                           | doc comments                                           |
| `example` (OAS)                                                             | Annotation            | never affects validation                                                           | doc comment                                            |
| `discriminator`, `xml`, `externalDocs` (OAS)                                | Annotation            | **never enforced**: `oneOf` alone decides validity                                 | ignored                                                |
| `contentEncoding`, `contentMediaType`, `contentSchema`                      | Annotation            | the content is **not** decoded or validated                                        | `string`                                               |
| `$schema`                                                                   | Restricted            | the two identifiers of section 1, at a root schema only (**SCH-2**)                | n/a                                                    |
| `readOnly`, `writeOnly`                                                     | Rejected              | `APX081`                                                                           | n/a                                                    |
| `nullable` (OpenAPI 3.0)                                                    | Rejected              | `APX004`; use `type: [T, "null"]`                                                  | n/a                                                    |
| `$id`, `$anchor`, `$dynamicRef`, `$dynamicAnchor`, `$vocabulary`            | Rejected              | `APX004` (**SCH-11**)                                                              | n/a                                                    |
| `x-*` (a vendor extension)                                                  | Annotation            | opaque; never affects validation (**EXT-2**); removed before compiling (**EXT-6**) | ignored                                                |
| `items` as an array (draft 4–7 tuples), any other keyword                   | Rejected              | `APX004`                                                                           | n/a                                                    |

## 4. Rules

### References

- **SCH-4** `E` A schema `$ref` MUST be a local reference whose target starts with `#/components/schemas/` and resolves in the same document (`APX005` dangling or non-local, `APX006` wrong kind). A pointer may continue into a component (`#/components/schemas/Item/properties/role`) as long as it resolves. An external reference (a URL or a relative file) is rejected.
- **SCH-5** `T` `$defs` may be declared inside a component schema, but a reference MUST reach it through the full document pointer (`#/components/schemas/Name/$defs/Local`). A document-relative `#/$defs/Local` is rejected (`APX006`). Authors SHOULD use `components/schemas` instead of `$defs`: the generated types for a schema with `$defs` are unreliable (section 9).
- **SCH-6** `E` A `$ref` cycle MUST pass through a schema body (a real property, item or applicator). A schema that is only an alias of another that aliases it back is rejected (`APX007`). Recursive schemas (a `Category` whose `children` are `Category`) are supported.
- **SCH-7** `P` `$ref` MAY have sibling keywords (`description`, `type`, ...), as JSON Schema 2020-12 allows.

### Format, pattern and cost

- **SCH-8** `E` `pattern` and every key of `patternProperties` MUST be a valid ECMAScript regular expression under the `u` flag, at most 256 characters, without a nested quantifier (`(a+)+`, `(a*){2,}`) (`APX083`). The check is a **heuristic, not a proof**: `^(a|a)*$` passes. A contract that does not come from a trusted party needs a real ReDoS checker at build time. A `pattern` is not anchored implicitly; authors SHOULD write `^…$`.
- **SCH-9** `E` The _secure profile_ is the default. A `format` that describes text, or a `pattern`, MUST be accompanied by `maxLength` (or `enum`/`const`); `uniqueItems: true` MUST be accompanied by `maxItems`; `patternProperties` MUST be accompanied by `propertyNames` (`APX084`, an **error** unless the generator is run with the explicit `--allow-unbounded` opt-out, which production generation MUST NOT use). `int32`, `int64`, `float`, `double`, `byte` and `binary` need no `maxLength`.
- **SCH-10** `F` A schema MUST be _typed_, so that no keyword is silently inapplicable. (a) A keyword that only applies to one JSON type (`properties`, `required`, `additionalProperties`, `minProperties`, `items`, `minItems`, `uniqueItems`, `minLength`, `maxLength`, `pattern`, `format`, `minimum`, `multipleOf`, ...) MUST be accompanied by a `type` that includes that type, in the same schema or in the schema that applies it (an `allOf` member inherits its parent's `type`; `enum` and `const` need none). (b) `prefixItems` with _n_ schemas MUST be accompanied by `minItems: n` and by either `maxItems: n` or `items: false`. This is a language-neutral rule; Phase 1 evidence is that Ajv strict mode (`strictTypes`, `strictTuples`) enforces it. The Phase 1 profile does **not** report a violation as an `APX` diagnostic: it surfaces as an error thrown by the generator **after** the profile gate. Phase 3 MUST report it as a diagnostic (reserved range `APX2xx`, [diagnostics.md](./diagnostics.md#reserved-ranges)).
- **SCH-11** `E` `$id`, `$anchor`, `$dynamicRef`, `$dynamicAnchor` and `$vocabulary` are rejected (`APX004`). Identity is the component name, and every contract is one resource, so none is needed.

### Meaning of annotations and formats

- **SCH-12** `P` `title`, `description`, `$comment`, `default`, `examples`, `example`, `deprecated`, `discriminator`, `xml`, `externalDocs`, `contentEncoding`, `contentMediaType` and `contentSchema` are annotations. An `x-` extension is opaque metadata that is also never part of a validation (**EXT-2**, **EXT-6**). A validator generated from the contract MUST NOT change its result because of them. In particular `default` is never filled in (the generator refuses Ajv's `useDefaults`) and `discriminator` does not choose a `oneOf` branch.
- **SCH-13** `E` `format` MUST be one of the 24 names in Appendix A (`APX082`). An unknown format is rejected rather than ignored, because Ajv strict mode would otherwise crash and because a silently unchecked format is a validation gap.
- **SCH-14** `P` The generated validators **assert** the formats in Appendix A (a malformed `email` is invalid) except `password` and `binary`, which are annotations. JSON Schema 2020-12 treats `format` as an annotation by default, so another tool reading the same contract MAY accept values that an Apixa validator rejects. A contract SHOULD NOT depend on `format` alone for a security decision.
- **SCH-15** `P` `int32` is range-checked; `int64` is not (a JSON number cannot represent the range). `url`, `json-pointer-uri-fragment`, `byte` and `binary` are not standard JSON Schema formats; `url` in particular uses a strict hostname rule (`https://a.b` is invalid) and SHOULD be replaced by `uri`.

### Nullable, optional and closed objects

- **SCH-16** `E` A nullable value is `type: [T, "null"]` or `anyOf` with `{ type: "null" }`. The OpenAPI 3.0 keyword `nullable: true` is rejected (`APX004`).
- **SCH-17** `D` _Optional_ and _nullable_ are independent: a property absent from `required` may be missing; a property whose type includes `"null"` may be `null`. A property can be both ([Example C](./examples/advanced.apixa.yaml): `trackingCode`).
- **SCH-18** `P` `additionalProperties: false` inside a schema that another schema composes with `allOf` rejects the composing schema's own properties (the closed schema does not "see" its siblings). To compose, keep the shared part open and close the **composing** schema with `unevaluatedProperties: false` ([Example C](./examples/advanced.apixa.yaml): `Order` composes `Timestamps`). `openapi-typescript` emits an intersection that **allows** the sibling properties, so the generated type and the validator disagree for a closed component under `allOf`.
- **SCH-19** `D` An open object (no `additionalProperties`) accepts unknown properties and validates only the declared ones.

### Not supported

- **SCH-20** `E` `readOnly` and `writeOnly` MUST NOT be used (`APX081`). OpenAPI uses them to make one schema serve both a request (where a `readOnly` property is not sent) and a response (where it is). Core has one schema per role and the generated validator would ignore the modifier, so a `readOnly` `id` would silently be required in a create body. Model a separate request schema and response schema instead (`CreateUser`, `User`). Whether to split one schema into request and response views automatically is open (**Q-6**).
- **SCH-21** `D` Multipart and file payloads are not JSON Schema in this profile: `type: string, format: binary` cannot validate a `File`. See [specification-v1.md](./specification-v1.md#5-request-bodies).

## 5. Validation behavior

- **VAL-1** `T` Validators are generated at build time as standalone code with no `eval` and no `new Function`, and they run with code generation from strings disabled (the Phase 1 tests run them so). Ajv is never a production runtime dependency.
- **VAL-2** `T` A validator MUST be a pure check. It MUST NOT coerce types, apply `default`, remove additional properties or change the value it validates, and an inherited (prototype) property MUST NOT satisfy `required` or `properties`, so that the validated value is exactly what `JSON.stringify` would send. `multipleOf` MUST tolerate binary floating-point error: _v_ is a multiple of _m_ when |round(q) − q| < 10⁻⁸ for q = _v_ / _m_ (so `0.3` is a multiple of `0.1`). Phase 1 gets this from Ajv: `ownProperties: true`, no `coerceTypes`, `useDefaults`, `removeAdditional` or `$data`, and `multipleOfPrecision: 8`; the generator refuses the mutating options.
- **VAL-3** `T` A validator MUST stop at the first failure (_fail fast_). Reporting every failure is a development-only mode that production builds MUST NOT use. Phase 1 keeps Ajv's `allErrors` **off**. Measured with a hostile response on Node 24: 100 000 invalid array items took 25.7 ms, produced 300 000 errors and about 55 MB with `allErrors: true`, against 0.2 ms and one error with it off; `uniqueItems` over 4 000 objects took 229 ms. The bounds of **SCH-9** only work if validation stops at the first error, which is why Ajv says never to enable `allErrors` for untrusted data. A development-only `--all-errors` opt-in exists and is refused for production builds; whether request-side validators may ever use it is open (**Q-7**).
- **VAL-4** `T` The Standard Schema adapter reports at most **100** issues (`maxIssues`), de-duplicates identical `(path, message)` pairs, and returns the original value unchanged (same reference) when it is valid.
- **VAL-5** `T` Validation fails closed on hostile nesting: a recursive schema validated against a payload nested thousands of levels deep overflows the stack; the adapter turns the `RangeError` into an ordinary validation issue, verified through Core with an 8 000-level response (a `SchemaValidationError`, phase `response`). A 2 000-level response still validates.
- **VAL-6** `D` The contract is trusted build input, like source code. Nothing compiles a schema received at run time, and untrusted schemas are out of scope ([ADR 009](../decisions/009-universal-api-contracts.md)).
- **VAL-8** `P` The committed Store validators were also run once, outside CI (`tools/verify-runtimes.mjs`, 2026-12-13), in Chromium 159 under a Content-Security-Policy without `unsafe-eval` and in the Vercel Edge Runtime with code generation from strings disabled: `new Function` was blocked, a valid payload was accepted and an invalid one rejected. Cloudflare `workerd`, Firefox, WebKit and the whole generated client in a browser or edge runtime were **not** run ([spike README](../../tests/contract-spike/README.md#runtimes-what-was-actually-executed)).
- **VAL-7** `T` Where a schema is checked is fixed by Core and not chosen by the contract: `schema.body` and `schema.query` see the client-shaped data **before** the request key transform; `schema.response` sees the data **after** the response transform; `schema.error` sees the raw wire body. The generator never emits `transforms`, so the contract describes the wire and the shapes coincide. Path parameters are **not** validated at all.

## 6. Generated TypeScript

- **TYP-1** `P` Generated types are a **best-effort projection** of the schema; the runtime validator is authoritative. Probe, `openapi-typescript` 7.13.0: `not`, `if/then/else`, `dependentRequired`, `dependentSchemas`, `contains`, `unevaluatedProperties`, `unevaluatedItems`, `minProperties` and `maxProperties` are not reflected in the type (the type is `unknown`, wider, or the keyword is ignored); a closed component under `allOf` is typed as an intersection that the validator rejects (**SCH-18**); `$defs` appears as a required `$defs` property; a schema whose `properties` lack `type: object` is typed `unknown`.
- **TYP-2** `T` For the schemas the Store and Edge fixtures use, the type of the generated client is strictly equal (`Equal`, compiled with `tsc`) to the hand-written Zod client for 13 checks. That is the guarantee of the spike; it is not a guarantee for every schema in the table of section 3.
- **TYP-3** `D` `openapi-typescript` is an experimental, isolated build-time choice ([ADR 009, decision 3](../decisions/009-universal-api-contracts.md)); its output is read only through `components` and `operations` paths.

## Appendix A. Supported formats

Generated from `KNOWN_FORMATS` in `tests/contract-spike/support/contract-profile.ts`; a test fails if this list and the source differ.

<!-- formats:start -->

`date`, `time`, `date-time`, `duration`, `uri`, `uri-reference`, `uri-template`, `url`, `email`, `hostname`, `ipv4`, `ipv6`, `regex`, `uuid`, `json-pointer`, `json-pointer-uri-fragment`, `relative-json-pointer`, `byte`, `int32`, `int64`, `float`, `double`, `password`, `binary`
<!-- formats:end -->

| Origin                              | Formats                                                                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| JSON Schema 2020-12                 | `date-time`, `date`, `time`, `duration`, `email`, `hostname`, `ipv4`, `ipv6`, `uri`, `uri-reference`, `uri-template`, `uuid`, `json-pointer`, `relative-json-pointer`, `regex` |
| OpenAPI data-type formats           | `int32`, `int64`, `float`, `double`, `password`                                                                                                                                |
| Carried from OpenAPI 3.0 / Ajv      | `byte`, `binary` (OpenAPI 3.1 prefers `contentEncoding` / `contentMediaType`), `url`, `json-pointer-uri-fragment` (Ajv only)                                                   |
| Standard but **not** supported here | `idn-email`, `idn-hostname`, `iri`, `iri-reference` (rejected: `APX082`)                                                                                                       |

Asserted by the generated validators: every format above except `password` and `binary`, which always pass.
