# Diagnostics catalog

> **Status: specification implemented by the private package `@apixa/contract`, not released (Apixa v4).** The codes below are the stable `APX0xx` diagnostics of the reader (`PROFILE_RULES` in `packages/contract/src/reader/profile.ts`). A test fails if a code appears here that the reader does not define, or if a reader code is missing from this file. Rules are in [specification-v1.md](./specification-v1.md); evidence is in [traceability.md](./traceability.md). The owner approved decisions O-1 to O-7 and Q-1 to Q-4 on 2026-12-16 and they are written into the entries.

A diagnostic is `{ code, severity, path, pointer, message }`; a loader diagnostic also has `line` and `column`.

- **Severity.** `error` means the contract is rejected and nothing may be generated. `warning` never blocks. `APX084` is an `error` by default and becomes a `warning` only when a generator is run with its explicit, loud `--allow-unbounded` opt-out, which production generation MUST NOT use.
- **Code.** Stable. Never reused. Tools key on the code, not on the message.
- **Path.** A display string: `$`, then `.key` and `[index]` with the key text as written (`$.paths./users/{id}.get.parameters[0]`). It is **not** an RFC 6901 pointer, is ambiguous for keys containing `.`, `[` or `]`, and a tool never parses it. In the entries below `<path>`, `<method>`, `<status>`, `<name>` stand for the keys of the contract.
- **Pointer.** The locator: an RFC 6901 JSON Pointer to the same value, for example `/paths/~1users~1{id}/get/parameters/0` ([file-format.md, **ERR-5**](./file-format.md#6-error-reporting), decision **O-5**). Every entry's _Location_ is given as a path; its pointer follows from it by **ERR-6**.
- **Layer.** What it takes to decide the diagnostic, judged from the source; it is an analysis, not a tested property: **S** structural (one JSON Schema over the document could decide it), **X** semantic (needs reference resolution, uniqueness across the document or a cross-field rule), **C** computational (needs an algorithm that JSON Schema cannot express), **G** generation (depends on Core's convention table or the planner).
- **Raised by.** `validateProfile` unless stated. `APX025` and `APX093` are raised only while **planning** a generation (`planContract`).
- A **location** is the diagnostic `path`. _Schema path_ means any of `$.components.schemas.<Name>…`, `$.paths.<path>.<method>.parameters.<name>.schema…`, `….requestBody.content.<media>.schema…`, `….responses.<status>.content.<media>.schema…`, `$.components.parameters|headers.<name>.schema…`.

Totals: **45** codes. In the **default (secure) profile**: **42 errors** and **3 warnings** (`APX070`, `APX072`, `APX090`). With the explicit `--allow-unbounded` opt-out `APX084` becomes a warning too: **41 errors** and **4 warnings**. (`PROFILE_RULES` lists `APX084` as a `warning`, its opt-out severity, which is why the table alone counts 41 and 4.) The headings below state the **default** severity. Layers: **26 S**, **15 X**, **2 C**, **2 G**.

## Code ranges

Decision **O-4**, approved 2026-12-16. Each layer owns one range; the codes outside `APX0xx` are listed [below](#codes-of-apixacontract-outside-the-profile).

| Range    | Used by                                                                                                                                                                                         |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APX0xx` | The profile reader: this catalog                                                                                                                                                                |
| `APX1xx` | The loader: invalid UTF-8, YAML syntax, a restricted YAML feature (duplicate key, anchor, alias, merge key, tag, non-string key, non-JSON number, lone surrogate), an empty or non-mapping root |
| `APX2xx` | The generator: a missing optional tool, or a schema that one of its tools refuses although the reader accepts it                                                                                |

- A code is defined when an implementation reports it, with the format of this catalog (what, why, location, fix, rules), and is then stable and never reused ([specification-v1.md, **DIA-2**, **DIA-6**](./specification-v1.md#12-diagnostics-model)).
- A tool MUST NOT use a code of a range for a layer other than the one that owns the range.
- Name collisions after mangling use `APX024` and `APX025`, in the reader and in the generator.

## Document

### APX001 — error — S

- **Rejected:** `openapi` that is not `3.1.<patch>`: `3.0.3`, `3.2.0`, `3.1`, `3.1.0-rc1`, a number.
- **Why:** the profile is OpenAPI 3.1.x only. 3.2 constructs are silently dropped by the current toolchain; 3.0 has a different schema language ([compatibility.md](./compatibility.md#2-openapi-versions)).
- **Location:** `$.openapi`.
- **Fix:** write `openapi: 3.1.0` (or another 3.1 patch version), and migrate a 3.0 or 3.2 document to 3.1 first.
- **Rules:** DOC-1, VER-17, VER-18, VER-19.

### APX002 — error — C

- **Rejected:** a contract that is not plain JSON data: a root that is not an object, `NaN`, `Infinity`, a function, `undefined`, a symbol, a big integer, a class instance, a cycle.
- **Why:** a contract is data that any language can read, never code.
- **Location:** `$` or the path of the offending value.
- **Fix:** remove the value; keep only objects, arrays, strings, finite numbers, booleans and `null`. The rule applies inside the opaque value of a vendor extension too.
- **Rules:** DAT-1, FMT-6, FMT-13, EXT-2.

### APX003 — error — S

- **Rejected:** the keys `__proto__`, `constructor` or `prototype` at any depth, even as the name of a schema property.
- **Why:** a consumer that merges or assigns a contract can have its prototypes poisoned.
- **Location:** the path of the key.
- **Fix:** rename the property or field. The rule applies inside the opaque value of a vendor extension too.
- **Rules:** DAT-2, SEC-12, EXT-2.

### APX004 — error — S

- **Rejected:** a key the profile does not know, or an execution-policy key (`retry`, `timeout`, `middleware`, `transport`, `transforms`, `mock`, `headersProvider`, ...): `webhooks`, `callbacks`, `links`, `trace`, `query`, `additionalOperations`, `servers` on a path or operation, a path-item `$ref`, `externalDocs` outside a schema, `$id` and other unsupported schema keywords, the OpenAPI 3.0 `nullable`; a key that begins `x-` at a position that cannot carry an extension; `x-apixa` anywhere but the document and an operation; every key that begins `x-apixa-` (decision **Q-15**); any unknown key inside `x-apixa`, including one that begins `x-`; an execution-policy key anywhere inside a vendor extension's value (decision **Q-13**); a field whose value has the wrong type (`required: "yes"`); a missing required field (`info.title`, `info.version`, `responses`, a response `description`); a field beside the `$ref` of a parameter, response, request body or header; also a missing or non-object `info` or `paths`.
- **Why:** the profile is a **closed world**: an unknown construct is rejected, never ignored, so nothing is silently dropped. Execution policy belongs in application code. A vendor extension at an extension location is **not** unknown: it is opaque metadata and is preserved (decision **Q-1**).
- **Location:** `$.<key>` or `$.paths.<path>.<method>.<key>` or the schema path followed by the keyword.
- **Fix:** remove the construct, or move it to application code (policy) or to documentation. Replace `nullable: true` by `type: [T, "null"]`. Rename an `x-apixa-…` extension.
- **Rules:** DOC-2, DOC-3, DOC-4, DOC-5, DOC-6, DOC-10, DOC-11, OPS-6, PAR (section 4), PAR-6, OPS-11, RSP-5, RSP-6, CMP-1, SCH-3, SCH-11, SCH-16, XA-1, XA-15, XA-20, VER-8, EXT-1, EXT-2, EXT-4, EXT-5.

### APX005 — error — X

- **Rejected:** a dangling, non-local or malformed `$ref`: a pointer that resolves to nothing, an absolute URL, a relative file, a `$ref` that is not a string.
- **Why:** a contract is self-contained; resolution never fetches anything.
- **Location:** the `$ref` (`….$ref` for a schema) or the referencing object.
- **Fix:** point at a component of the same document (`#/components/schemas/User`), and check the name and the `~0`/`~1` escapes.
- **Rules:** SCH-4, CMP-4, CMP-6, PAR-5, BOD-6, RSP-6.

### APX006 — error — S

- **Rejected:** a `$ref` of the wrong kind or outside `components`: a response `$ref` that points into `schemas`, a schema `$ref` to anything but `#/components/schemas/…`, a `$ref` to a path item or to `#/`, a `discriminator.mapping` value that is a URL, a file or anything else but a component name or `#/components/schemas/…`.
- **Why:** each reference must name the kind of object it replaces, so a reader can type it without guessing.
- **Location:** the referencing object or `….$ref`.
- **Fix:** point into the matching section (`parameters`, `responses`, `requestBodies`, `headers`, `schemas`); for a `$defs` entry use the full pointer `#/components/schemas/Name/$defs/Local`.
- **Rules:** SCH-4, SCH-5, CMP-5.

### APX007 — error — X

- **Rejected:** a `$ref` cycle that never reaches a body: `A` is `{ $ref: B }` and `B` is `{ $ref: A }`, for a schema or for a parameter, response or request body.
- **Why:** there is nothing to read. A schema that refers to itself through a property or item is a normal recursive schema and is accepted.
- **Location:** `$.components.schemas.<Name>` or the referencing object.
- **Fix:** give one member of the cycle a real body.
- **Rules:** SCH-6, CMP-7.

## Paths and names

### APX010 — error — S

- **Rejected:** a path that does not start with `/`, contains `?`, `#` or an empty segment (`//`), or a template variable that is not `[A-Za-z0-9_]+`, or unbalanced braces: `{user-id}`.
- **Why:** Core writes `{id}` as `:id`, which cannot carry other characters.
- **Location:** `$.paths.<path>`.
- **Fix:** use `/users/{userId}`; move a query string to parameters.
- **Rules:** OPS-3, OPS-4.

### APX011 — error — X

- **Rejected:** two paths that are the same template: `/a/{x}` and `/a/{y}`.
- **Why:** in OpenAPI they would be ambiguous; in Core they are one route.
- **Location:** `$.paths.<path>` of the second.
- **Fix:** keep one path.
- **Rules:** OPS-5.

### APX012 — error — X

- **Rejected:** a path variable with no path-parameter declaration, a path parameter that is not in the path, or one that is not `required: true`.
- **Why:** every segment must be fully described, and Core needs the variable names.
- **Location:** `$.paths.<path>.<method>.parameters.<name>` or `$.paths.<path>.<method>`.
- **Fix:** declare `{ name, in: path, required: true, schema }` for each `{variable}` and for no other.
- **Rules:** PAR-8.

### APX020 — error — X

- **Rejected:** a missing or duplicated `operationId`; one that is not a valid name (empty, or a character outside `A-Z a-z 0-9 _ . -`); one that is a Core safety word (`__proto__`, `constructor`, `prototype`, `preset`).
- **Why:** `operationId` is the stable language-neutral name of the operation. The TypeScript generator derives its identifier by mangling, so a `-`, a `.`, a digit first, or a word such as `class` is **valid**; the Core safety words are not (decision **Q-2**).
- **Location:** `$.paths.<path>.<method>` or `….operationId`.
- **Fix:** give every operation a unique name made of the allowed characters; rename a Core safety word.
- **Rules:** OPS-8, NAM-1, NAM-2, NAM-3.

### APX023 — error — S

- **Rejected:** a component schema name, resource name or `x-apixa.name` that is not a valid name (empty, or a character outside `A-Z a-z 0-9 _ . -`) or is a Core safety word (`__proto__`, `constructor`, `prototype`, `preset`).
- **Why:** the generator emits these names as identifiers and object keys by mangling them; the Core safety words are never mangled.
- **Location:** `$.components.schemas.<Name>`, `$.x-apixa.resources.<name>`, `$.paths.<path>.<method>.x-apixa.name`.
- **Fix:** use the allowed characters; rename a Core safety word. `User-Id` is valid and becomes `User_Id`.
- **Rules:** CMP-3, XA-6, XA-17, NAM-1, NAM-2, NAM-3.

### APX024 — error — X

- **Rejected:** two operations of a resource with the same generated name (after mangling: `a-b` and `a_b`), or a custom operation named like a builtin without declaring it.
- **Why:** Core operation names are unique within a resource, and a custom `getAll` would shadow the builtin. The message names both original names and the shared TypeScript name.
- **Location:** `$.paths.<path>.<method>`.
- **Fix:** set a distinct `x-apixa.name`, or declare `x-apixa.builtin`.
- **Rules:** OPS-13, NAM-4.

### APX025 — error — G

- **Rejected:** a generated name that collides: two different component, resource or other names that mangle to the same TypeScript name (`User-Id` and `User_Id`), a derived validator name with a component or with another derived name, the contract name with a component, resource or the generated config (`<name>Config`, `<Name>Api`), or a contract name that is not a lower-case-initial identifier. The reader already reports two component, resource or `operationId` names that mangle to one; the rest needs the contract name and is raised while planning.
- **Why:** the generated module would not compile or would silently shadow, and a silent merge of two contract names would drop one. The message names both original names and the shared TypeScript name.
- **Location:** `$`, `$.components.schemas.<Name>`, `$.x-apixa.resources.<name>`, or an operation.
- **Fix:** rename one of the two names, or the file.
- **Rules:** NAM-4, FMT-1.

## Parameters

### APX030 — error — S

- **Rejected:** a parameter location other than `path`, `query` and `header`: `cookie`, `querystring` (OpenAPI 3.2).
- **Why:** Core has no cookie handling, and 3.2 is out of the profile.
- **Location:** `$.paths.<path>.<method>.parameters.<name>`.
- **Fix:** send cookies through application code; use ordinary query parameters.
- **Rules:** PAR-1.

### APX031 — error — S

- **Rejected:** a header parameter other than `Idempotency-Key` (`Accept`, `Content-Type` and `Authorization` are ignored by OpenAPI itself and are not an error).
- **Why:** Core has no per-operation header declaration, so the parameter would be silently dropped.
- **Location:** `$.paths.<path>.<method>.parameters.<name>`.
- **Fix:** set application headers in middleware or `headersProvider`; describe authentication as a security scheme.
- **Rules:** PAR-19, PAR-20, PAR-21.

### APX032 — error — S

- **Rejected:** `style` other than the defaults Core serializes (`form` for a query parameter, `simple` for a path parameter), or `explode: false`.
- **Why:** Core repeats array keys (`a=1&a=2`); a comma list, pipes, spaces or `deepObject` would be approximated wrongly.
- **Location:** `$.paths.<path>.<method>.parameters.<name>`.
- **Fix:** remove `style` and `explode`, or use `explode: true`.
- **Rules:** PAR-12, PAR-15.

### APX033 — error — X

- **Rejected:** a parameter without `schema` (a `content`-encoded one), a path parameter that is not `string`, `integer` or `number`, an object-valued query parameter, or an array query parameter whose items are objects or arrays; a query parameter whose type includes `"null"`; an `Idempotency-Key` that is not a string.
- **Why:** Core serializes scalars and repeated scalars only.
- **Location:** `$.paths.<path>.<method>.parameters.<name>`.
- **Fix:** declare a scalar `schema`; send structured input in a request body.
- **Rules:** PAR-2, PAR-9, PAR-14, PAR-18.

### APX034 — error — X

- **Rejected:** the same `(in, name)` declared twice in one parameter list (after resolving `$ref`).
- **Why:** it is ambiguous which one applies; the profile never merges silently.
- **Location:** `$.paths.<path>.<method>`.
- **Fix:** keep one. To change an inherited path-level parameter, redeclare it **once** at operation level.
- **Rules:** PAR-4.

### APX035 — error — S

- **Rejected:** `Idempotency-Key` on `GET`, `HEAD` or `OPTIONS`.
- **Why:** Core sends the key only for writes.
- **Location:** `$.paths.<path>.<method>.parameters.<name>`.
- **Fix:** remove it from reads.
- **Rules:** PAR-19.

### APX036 — error — X

- **Rejected:** a path-parameter schema with constraints beyond `type` (`minimum`, `format`, `pattern`, `enum`, ...), or an `Idempotency-Key` schema a Core-generated UUID cannot satisfy (`minLength` above 36, `maxLength` below 36, a `format` other than `uuid`, any other constraint).
- **Why:** Core substitutes `:id` without validating it, so a constraint would be a promise nothing keeps.
- **Location:** `$.paths.<path>.<method>.parameters.<name>`.
- **Fix:** keep only `type` (and descriptive keywords), and validate in application code.
- **Rules:** PAR-10, PAR-11, PAR-19.

## Request bodies

### APX040 — error — S

- **Rejected:** a request body on `GET` or `HEAD`.
- **Why:** `fetch` cannot send one.
- **Location:** `$.paths.<path>.<method>.requestBody`.
- **Fix:** use query parameters, or a `POST` operation for a search with a large input.
- **Rules:** BOD-3.

### APX041 — error — S

- **Rejected:** a request body whose `content` is not exactly one `application/json` entry with a `schema`: several media types, `application/xml`, `application/x-www-form-urlencoded`, `application/vnd.api+json`, a missing `schema`, a missing `content`.
- **Why:** Core sends `application/json`.
- **Location:** `$.paths.<path>.<method>.requestBody` or `….requestBody.content`.
- **Fix:** keep one `application/json` entry with a `schema`.
- **Rules:** BOD-1, BOD-2.

### APX042 — error — S

- **Rejected:** a `multipart/form-data` request body.
- **Why:** Core's file handling is configuration (`fileFields`, `multipart`, `dataFormat`) and `File`, `Blob` and `FormData` are not validated by JSON Schema; a generated validator would reject every real upload.
- **Location:** `$.paths.<path>.<method>.requestBody.content`.
- **Fix:** keep the upload operation hand-written and spread `fileFields` over the generated resource.
- **Rules:** BOD-2, SCH-21.

## Responses

### APX050 — error — S

- **Rejected:** a response status that is not `200`–`299`, `2XX`, `400`–`599`, `4XX`, `5XX` or `default`: `1XX`, `3XX`, `600`, a lower-case range (`2xx`).
- **Why:** redirects and informational responses are transport behavior, not part of a contract.
- **Location:** `$.paths.<path>.<method>.responses.<status>`.
- **Fix:** remove the status or replace it by a supported one.
- **Rules:** RSP-1.

### APX051 — error — S

- **Rejected:** an operation with responses but no `2xx`/`2XX`.
- **Why:** a client needs to know what success looks like.
- **Location:** `$.paths.<path>.<method>.responses`.
- **Fix:** declare a success response.
- **Rules:** RSP-2.

### APX052 — error — X

- **Rejected:** several success responses with different shapes.
- **Why:** Core has one `schema.response` per operation.
- **Location:** `$.paths.<path>.<method>.responses`.
- **Fix:** give them one schema, or split the operation.
- **Rules:** RSP-3, RSP-8.

### APX053 — error — S

- **Rejected:** a response with several media types, a non-JSON media type (`text/html`, `application/octet-stream`), or a JSON entry with no `schema`.
- **Why:** Core parses and validates JSON bodies only; a body with no stated shape cannot be validated.
- **Location:** `$.paths.<path>.<method>.responses.<status>.content[.<media>]`.
- **Fix:** keep one `application/json` (or `…+json`) entry with a `schema`, or no `content` for a body-less response.
- **Rules:** RSP-4.

### APX054 — error — S

- **Rejected:** `default` as the only response.
- **Why:** it covers success and failure alike, so the client cannot tell which schema applies.
- **Location:** `$.paths.<path>.<method>.responses`.
- **Fix:** declare an explicit `2xx`.
- **Rules:** RSP-2.

### APX090 — warning — S

- **Reported:** declared response `headers`.
- **Why:** Core exposes no response headers; the declaration is documentation only. It stays in the contract.
- **Location:** `$.paths.<path>.<method>.responses.<status>.headers`.
- **Fix:** none required. Read headers through a transport or middleware if the application needs them.
- **Rules:** RSP-7.

## Security

### APX060 — error — X

- **Rejected:** a security scheme of an unsupported type or without its required fields (`http` without `scheme`, `apiKey` without `name` and a valid `in`, `oauth2` without at least one of the four OpenAPI flows, each with its URLs and `scopes`, `openIdConnect` without `openIdConnectUrl`); a security requirement that names an undeclared scheme; a requirement that is not an object, a `security` that is not an array, scopes that are not an array of strings.
- **Why:** the contract describes authentication, so the description must be complete and consistent.
- **Location:** `$.components.securitySchemes.<name>`, `$.security[i].<name>` or `$.paths.<path>.<method>.security[i].<name>`.
- **Fix:** declare the scheme under `components.securitySchemes` with its fields, and name only declared schemes.
- **Rules:** SEC-1, SEC-3, SEC-4, SEC-9.

### APX061 — error — X

- **Rejected:** an OAuth scope that no flow of the `oauth2` scheme declares.
- **Why:** a misspelled scope silently asks for the wrong permission.
- **Location:** `$.security[i].<scheme>` or `$.paths.<path>.<method>.security[i].<scheme>`.
- **Fix:** add the scope to a flow's `scopes`, or correct the name.
- **Rules:** SEC-10.

## `x-apixa`

### APX070 — warning — S

- **Reported:** a resource declares `envelope` or `pagination`.
- **Why:** they are described contract facts, carried in the generated sidecar and **not** enforced or executed by Core.
- **Location:** `$.x-apixa.resources.<name>.envelope` or `….pagination`.
- **Fix:** none required. Do not rely on them ([specification-v1.md, 9.4–9.5](./specification-v1.md#94-envelope-metadata)).
- **Rules:** XA-21, XA-22, XA-26, XA-27.

### APX071 — error — X

- **Rejected:** an invalid `x-apixa` block: `x-apixa` or `x-apixa.resources` that is not an object (including `null`, an array, a string, a number, a boolean), a resource definition that is not an object, an invalid resource `path` (must start with `/`, no `{…}`, `?`, `#` or trailing slash) or `idKey` (a non-empty string, and not `__proto__`, `constructor` or `prototype`), two resources on the same path, an `envelope` or `pagination` that is not an object; an `envelope.unwrap` that is not a valid dot-path, or a `pagination` value outside its grammar (`strategy` not `page`, `offset` or `cursor`, `pageBase` not `0` or `1`, `maxPageSize` not a positive integer, a `params` or `fields` value that is not a non-empty string). The last two are decision **Q-14**.
- **Why:** a malformed map must never be read as "no resources", and a present-but-malformed fact must never be carried as if understood.
- **Location:** `$.x-apixa`, `$.x-apixa.resources`, `$.x-apixa.resources.<name>[.path|.idKey|.envelope|.pagination]`.
- **Fix:** write each resource as `{ path: /name, idKey: id }`.
- **Rules:** XA-1, XA-5, XA-7, XA-9, XA-10, XA-21, XA-24, XA-26, XA-29.

### APX072 — warning — X

- **Reported:** a resource declared in `x-apixa.resources` that no operation names.
- **Why:** it produces no client code and is usually a typo.
- **Location:** `$.x-apixa.resources.<name>`.
- **Fix:** add an operation with `x-apixa.resource: <name>`, or delete the resource.
- **Rules:** XA-13.

### APX073 — error — S

- **Rejected:** `x-apixa.profile` that is missing, or not a string `1.x.y`; a document with no `x-apixa` block at all.
- **Why:** a future major profile must never be read under today's rules, and a document that does not say which profile it is written for cannot be told apart from one that needs a later reader (decision **O-2**).
- **Location:** `$.x-apixa.profile`, or `$.x-apixa` or `$` when the block is absent.
- **Fix:** write `profile: "1.0.0"` (quoted).
- **Rules:** XA-2, XA-3, VER-6.

### APX021 — error — X

- **Rejected:** an operation without `x-apixa.resource`, naming an undeclared resource, or whose path is outside its resource (not the resource `path` and not a continuation after `/`).
- **Why:** the profile never guesses resources (decision **Q-3**: no inference in profile 1.0); `/users-archive` is not under `/users`.
- **Location:** `$.paths.<path>.<method>.x-apixa.resource` or `$.paths.<path>.<method>`.
- **Fix:** add `x-apixa: { resource: users }`, declare the resource, and keep the path under it.
- **Rules:** OPS-12, XA-11, XA-14, XA-15.

### APX022 — error — G

- **Rejected:** an `x-apixa.builtin` that Core does not know, or whose method and resource-relative path do not match Core's convention (`getById` must be `GET /{id}`, and the variable must be named `id`); `builtin` together with `name`; a body on a builtin that takes none (`delete`), or none on a builtin that needs one (`create`, `update`, `patch`, `createMany`, `deleteMany`).
- **Why:** a builtin is Core's behavior, verified against Core's convention table. The specification invents no builtin.
- **Location:** `$.paths.<path>.<method>.x-apixa.builtin`.
- **Fix:** correct the method or path, or drop `builtin` and set `x-apixa.name` to make a custom operation.
- **Rules:** XA-16, OPS-14, BOD-7, PAR-13, Appendix B.

## JSON Schema

### APX080 — error — S

- **Rejected:** a `$schema` or `jsonSchemaDialect` that is not exactly `https://spec.openapis.org/oas/3.1/dialect/base` or `https://json-schema.org/draft/2020-12/schema` (draft-07, 2019-09, a trailing `#`, another case, a non-string); a `$schema` in a subschema.
- **Why:** the profile accepts two dialect identifiers as aliases and no other, and `$schema` belongs to a root schema (decision **Q-4**).
- **Location:** `<schema path>.$schema` or `$.jsonSchemaDialect`.
- **Fix:** remove it: the default (the OAS base dialect) is the right answer. Or write one of the two identifiers at a root schema.
- **Rules:** SCH-1, SCH-2, SCH-22, DOC-12.

### APX081 — error — S

- **Rejected:** a `readOnly` or `writeOnly` whose request or response view is ambiguous: both keywords on one property; a keyword on a schema that is not a property (`items`, a branch of `anyOf`); a `$ref` that points at such a property; a composition where one part requires the name and another declares it `readOnly` or `writeOnly`; a schema `<name>Request` beside a schema `<name>` that needs that name for its request view.
- **Why:** the generated client has one exact schema per direction. An approximate view would refuse valid data or accept invalid data.
- **Location:** the property, the schema or the component.
- **Fix:** put `required` next to the property, rename the schema, or write separate request and response schemas.
- **Rules:** SCH-20.

### APX082 — error — S

- **Rejected:** a `format` that Appendix A of [schema-reference.md](./schema-reference.md#appendix-a-supported-formats) does not list.
- **Why:** Ajv strict mode would crash, and an unchecked format is a validation gap.
- **Location:** `<schema path>.format`.
- **Fix:** use a listed format, or drop it and use `pattern` with `maxLength`.
- **Rules:** SCH-13.

### APX083 — error — C

- **Rejected:** a `pattern` (or a `patternProperties` key) that is not a valid ECMAScript expression under the `u` flag, is longer than 256 characters, or has a nested quantifier.
- **Why:** catastrophic backtracking (ReDoS). The check is a heuristic, not a proof.
- **Location:** `<schema path>.pattern` or `.patternProperties.<regex>`.
- **Fix:** simplify the expression; prefer `format` or `enum`.
- **Rules:** SCH-8.

### APX084 — error (warning only under the explicit opt-out) — S

- **Rejected:** `format` or `pattern` without `maxLength` (unless `enum` or `const`), `uniqueItems: true` without `maxItems`, `patternProperties` without `propertyNames`.
- **Why:** validation time grows with the input; Ajv's security guidance asks for a bound.
- **Location:** `<schema path>`.
- **Fix:** add `maxLength`, `maxItems` or `propertyNames`.
- **Rules:** SCH-9, VAL-3.

### APX085 — error — S

- **Rejected:** a schema in which a keyword can never apply or is silently ignored: `properties`, `items`, `minLength`, `minimum`, `format` and the like without a `type` they apply to; a `type` its parent excludes; `prefixItems` with _n_ schemas without `minItems: n` and `maxItems: n` (or `items: false`); `if` without `then` or `else`; `minContains` without `contains`.
- **Why:** `{ minLength: 3 }` accepts every number, so the contract says something nobody checks. Ajv's strict mode refuses the same schemas.
- **Location:** the schema path followed by the keyword.
- **Fix:** add `type`, or the bound the message names. A schema with only `enum`, `const` or `$ref` needs no `type`.
- **Rules:** SCH-10.

## Servers

### APX093 — error — S (raised while planning)

- **Rejected:** a missing `servers`, or `servers[0].url` that is not a concrete absolute `http(s)` URL (a relative `/v1`, a template `{region}`).
- **Why:** it becomes the client's `baseURL`; server variables are not supported there.
- **Location:** `$.servers[0].url`.
- **Fix:** put a concrete URL first; further entries may use variables.
- **Rules:** DOC-8.

## Codes of `@apixa/contract` outside the profile

The profile catalog above is the reader's. The private package `@apixa/contract` ([v3.2.0](../../versions/v3.2.0/)) adds three families that the profile reader does not raise. Each diagnostic carries the same `code`, `severity`, `message`, `path` and RFC 6901 `pointer`; the loader's also carry a one-based `line` and `column`.

### Loader (`APX1xx`)

| Code     | Meaning                                                                               |
| -------- | ------------------------------------------------------------------------------------- |
| `APX100` | the input is not valid UTF-8                                                          |
| `APX101` | the YAML or JSON text has a syntax error                                              |
| `APX102` | a mapping has the same key twice                                                      |
| `APX103` | an anchor or an alias is used                                                         |
| `APX104` | the merge key `<<` is used                                                            |
| `APX105` | an explicit tag is used                                                               |
| `APX106` | a mapping key is not a string                                                         |
| `APX107` | a number is not written in JSON number syntax, or is not finite or not a safe integer |
| `APX108` | a string holds a lone surrogate                                                       |
| `APX109` | the file is empty, or its root is not a mapping                                       |
| `APX110` | the file holds more than one YAML document                                            |
| `APX111` | the optional peer `yaml` is not installed                                             |

### Generator (`APX2xx`)

| Code     | Meaning                                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------------------------- |
| `APX200` | generating needs an optional peer (`openapi-typescript`, `ajv`, `ajv-formats` or `esbuild`) that is not installed |
| `APX201` | a schema is rejected by Ajv's secure meta-schema                                                                  |
| `APX202` | the validators or the types cannot be generated from a schema                                                     |
| `APX203` | an optional peer is installed but cannot be loaded (`openapi-typescript` beside TypeScript 7)                     |

Only `generate` raises these, because only `generate` runs the tools: `validate` reports the contract, not the environment.

### Exporter (`APX3xx`)

| Code     | Meaning                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------- |
| `APX300` | a function operation cannot be exported: its requests are built in your code                                        |
| `APX301` | a schema the contract needs is a TypeScript type only, erased at runtime                                            |
| `APX302` | the result of a builtin is not described (no runtime schema), exported without a body                               |
| `APX303` | a wire hazard (unwrap, parse, validate, key transforms or custom query serialization) makes the description inexact |
| `APX304` | a schema cannot be converted to JSON Schema                                                                         |
| `APX305` | readOnly and writeOnly are left out: an exported schema describes one direction                                     |
| `APX306` | a schema converts to an unconstrained JSON Schema (nothing is validated)                                            |
| `APX307` | the query schema is not an object schema with properties                                                            |
| `APX308` | the exported document is rejected by the import profile                                                             |
| `APX309` | two operations share one method and path                                                                            |
| `APX310` | info was not given: placeholders are used                                                                           |
| `APX311` | a builtin does not use its conventional method or path                                                              |
| `APX312` | a status is not validated (false) while a wider entry (a range or default) validates it                             |
| `APX313` | a paginated operation: its wire envelope is not described by a schema, so it is not exported                        |
| `APX314` | a response type other than JSON is not exported                                                                     |
| `APX315` | an operation that sends multipart bodies or files is not exported (Q-8)                                             |
| `APX316` | an array query parameter uses a query array format other than repeat, which a contract cannot state                 |
| `APX317` | a bulk operation: its per-item result is not described by a schema, so it is not exported                           |
| `APX318` | a presigned operation or an advanced transfer: its requests go to URLs that only the call knows                     |
| `APX319` | the client sends authentication or headers that the document does not state                                         |
| `APX320` | a pattern the profile refuses is left out: the format beside it states the rule                                     |
