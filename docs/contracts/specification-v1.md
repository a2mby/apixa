# Apixa contract specification, profile 1.0.0

> **Status: unimplemented specification (Apixa v4, M1 Phase 2).** This document defines the `.apixa.yaml` format. No parser, compiler, generator or CLI implements it, and `apixa@3.0.0` (the stable package) does not read contracts. The only evidence is the unpublished [Phase 1 spike](../../tests/contract-spike/README.md) and the probes listed in [traceability.md](./traceability.md). The architecture it builds on is [ADR 009](../decisions/009-universal-api-contracts.md). The owner approved decisions O-1 to O-7 and Q-1 to Q-4 on 2026-12-16 ([traceability.md](./traceability.md#approved-decisions)); they are written into the rules below. An evidence tag says only what the Phase 1 spike does. It never says whether a rule is approved.

An Apixa contract is a **restricted OpenAPI 3.1 document** with JSON Schema 2020-12 schemas and one optional-for-others, required-for-Apixa extension, `x-apixa`. It describes an HTTP API. It never describes how an application executes requests.

The key words **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT** and **MAY** are used as in [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) and [RFC 8174](https://www.rfc-editor.org/rfc/rfc8174). Rule tags: `E` enforced by the Phase 1 profile with a diagnostic and a test · `T` pinned by a test, no diagnostic · `P` observed by a Phase 2 probe, not in CI · `D` a definition or decision with no executable check · `F` future: the spike does **not** meet it, either because it does not enforce it or because it rejects what the rule accepts.

| Document                                     | Contents                                                  |
| -------------------------------------------- | --------------------------------------------------------- |
| this document                                | Structure of the contract and of `x-apixa`                |
| [file-format.md](./file-format.md)           | YAML 1.2 rules, the data model, canonical JSON            |
| [schema-reference.md](./schema-reference.md) | The JSON Schema vocabulary, formats, validation limits    |
| [compatibility.md](./compatibility.md)       | Versioning and evolution                                  |
| [diagnostics.md](./diagnostics.md)           | Every `APX` code: what, why, where, how to fix            |
| [feature-matrix.md](./feature-matrix.md)     | Supported, metadata, documentation only, rejected, future |
| [traceability.md](./traceability.md)         | Every rule → implementation, test or future requirement   |
| [phase-3-plan.md](./phase-3-plan.md)         | The plan for the implementation phase (not started)       |

## 1. Introduction

### 1.1 Goals and non-goals

Goals: a language-independent description of an API that an HTTP client generator, a validator, a documentation site, a mock server or an AI coding agent can read with standard OpenAPI tooling; strict enough that a reader never silently ignores something it does not understand.

Non-goals: a new API description language; full OpenAPI compatibility; describing retries, timeouts, middleware, transports, mocks, token providers, transforms, JavaScript functions, TypeScript generics or Zod instances. Those belong in application code, **never** in a contract. The contract describes the API; it does not describe how an application executes requests.

### 1.2 Conformance

- **A contract document** conforms when a conforming reader accepts it with no `error`.
- **A reader** conforms when, for every input, it produces the diagnostics this specification requires and no others, in particular when it rejects every construct this specification says to reject and never silently drops an accepted one. Warnings do not block.
- **A generator** conforms when it runs only on a document its reader accepted, and when it reports (never discards) every accepted construct it does not map to its target.

Phase 1 is _evidence_, not a conforming reader: it differs from this text in the places tagged `F`. It is looser in some (a missing `info.title` is accepted) and stricter in others (it rejects vendor extensions, the OpenAPI dialect id and names that are not TypeScript identifiers, all of which this text accepts) ([traceability.md](./traceability.md#gaps-in-the-phase-1-spike)).

### 1.3 Standards

| Concern            | Decision                                                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| API description    | [OpenAPI Specification 3.1.x](https://spec.openapis.org/oas/v3.1.1.html), restricted. Not a claim of full compatibility |
| Schema language    | JSON Schema 2020-12 as the OAS 3.1 dialect, restricted ([schema-reference.md](./schema-reference.md))                   |
| Authoring syntax   | Strict YAML 1.2 ([file-format.md](./file-format.md))                                                                    |
| Canonical form     | RFC 8785 JSON Canonicalization Scheme                                                                                   |
| References         | JSON Pointer ([RFC 6901](https://www.rfc-editor.org/rfc/rfc6901)) inside the document only                              |
| Validation adapter | Standard Schema V1                                                                                                      |
| Execution          | Existing Apixa Core; `defineApi()` is unchanged                                                                         |
| Apixa metadata     | `x-apixa` only                                                                                                          |

### 1.4 Three versions

| Field             | Responsibility                                                         |
| ----------------- | ---------------------------------------------------------------------- |
| `openapi`         | The OpenAPI specification version the document is written in (`3.1.x`) |
| `info.version`    | The version of the **API** that the contract describes                 |
| `x-apixa.profile` | The version of this **profile** the document is written against        |

They are independent. See [compatibility.md](./compatibility.md).

### 1.5 Universal meaning

- **OPS-1** `D` Apixa metadata MUST NOT change what an operation means to any other tool. Removing every `x-apixa` member from a contract MUST leave a valid OpenAPI 3.1 description of the same API.
- **OPS-2** `D` Apixa conventions (resources, builtin names) are a _projection_ onto an existing description. An operation is first of all a method, a path and an `operationId`.

## 2. Document structure

### 2.1 The Document object

| Field               | Requirement | Notes                                                                                                    |
| ------------------- | ----------- | -------------------------------------------------------------------------------------------------------- |
| `openapi`           | REQUIRED    | A string matching `^3\.1\.\d+$`                                                                          |
| `info`              | REQUIRED    | Section 2.2                                                                                              |
| `servers`           | REQUIRED    | OpenAPI makes it optional; the profile needs `servers[0].url` as the base URL. Section 2.3               |
| `tags`              | Optional    | Documentation only. Section 2.4                                                                          |
| `security`          | Optional    | The default security requirements. Section 8                                                             |
| `paths`             | REQUIRED    | An object; section 3                                                                                     |
| `components`        | Optional    | Section 7                                                                                                |
| `jsonSchemaDialect` | Optional    | One of two dialect identifiers; **DOC-12**, [schema-reference.md](./schema-reference.md#1-dialect)       |
| `x-apixa`           | REQUIRED    | Section 9, with `profile` (**XA-2**). A document with no `x-apixa` is rejected (**XA-14**)               |
| `x-*`               | Optional    | Any other key that begins with `x-` is a vendor extension, preserved and never interpreted (section 2.5) |
| anything else       | Rejected    | `webhooks`, `externalDocs`, `$self`, any key beginning `x-apixa-`, and every unknown key (`APX004`)      |

- **DOC-1** `E` `openapi` MUST be a string of the form `3.1.<patch>` (`APX001`). Any 3.1 patch version is accepted and read identically. `3.0.x`, `3.2.x`, `3.1` (no patch) and `3.1.0-rc1` are rejected. OpenAPI 3.2 is **not** accepted silently ([compatibility.md](./compatibility.md#2-openapi-versions)).
- **DOC-2** `E` The Document object is _closed_: apart from vendor extensions (**EXT-1**), only the fields above are allowed (`APX004`). The profile never ignores an unknown key that is not an extension.
- **DOC-3** `E` `info` and `paths` MUST be present objects (`APX004`).
- **DOC-4** `E` Execution-policy vocabulary MUST NOT appear as a structural key anywhere: `retry`, `timeout`, `middleware`, `transport`, `transforms`, `mock`, `headersProvider`, `onTransfer`, `querySerializer`, `generate`, `parseList`, `buildRequest`, `presigned`, `redirectOrigins`, `maxResponseSize`, `fileLimits`, `slice`, `settings` and the other words in `EXECUTION_VOCABULARY` (`APX004`, reported as an execution-policy key). Property _names_ inside a schema are data and are exempt: a schema may describe a field called `timeout`. The value of a vendor extension is **not** exempt (**EXT-2**, decision **Q-13**).
- **DOC-5** `F` Every field a contract uses MUST have the type OpenAPI 3.1 gives it: booleans are booleans, strings are strings, arrays are arrays. A reader MUST NOT coerce. (Phase 1 checks key names and a few specific values, not value types: a query parameter with `required: "yes"` is silently read as optional, and `deprecated: "yes"` is accepted.)
- **DOC-12** `F` `jsonSchemaDialect`, when present, MUST be a string equal to one of the two dialect identifiers of **SCH-1**, compared exactly (`APX080`, at `$.jsonSchemaDialect`). When absent the dialect is the OpenAPI 3.1 base dialect. (Phase 1 rejects the field as an unknown key, `APX004`.)

### 2.2 The Info object

| Field                                                            | Requirement | Meaning                                                   |
| ---------------------------------------------------------------- | ----------- | --------------------------------------------------------- |
| `title`                                                          | REQUIRED    | The name of the API                                       |
| `version`                                                        | REQUIRED    | The version of the API (**not** of the profile). A string |
| `summary`, `description`, `license`, `contact`, `termsOfService` | Optional    | Documentation only; Apixa does not consume them           |
| `x-*`                                                            | Optional    | A vendor extension (**EXT-1**)                            |
| anything else                                                    | Rejected    | `APX004`                                                  |

- **DOC-6** `F` `info.title` and `info.version` MUST be strings. `2.3.0` is a string in YAML 1.2, but a two-part `1.0` is the number `1` and MUST be quoted (`"1.0"`). (Phase 1 accepts a missing or numeric `title` and `version`.)
- **DOC-7** `D` `info.version` SHOULD follow semantic versioning and MUST change when the described API changes ([compatibility.md](./compatibility.md#4-evolving-the-api)). It MUST NOT be used to carry the profile version.

### 2.3 Servers

- **DOC-8** `E` `servers` MUST be an array with at least one entry, and `servers[0].url` MUST be a concrete absolute `http` or `https` URL with no template variable (`APX093`). It becomes the client's base URL. This diagnostic is raised while planning a generation, not by the profile alone.
- **DOC-9** `T` Further entries MAY use server `variables` and MAY have a `description`. Every entry is kept verbatim in the generated sidecar. Selecting a server at run time is application code.
- **DOC-10** `E` Servers on a path item or an operation are rejected (`APX004`); there is one server list per document.

### 2.4 Tags

- **DOC-11** `E` Each tag is `{ name, description? }` (`APX004` for any other key, including `externalDocs`; a vendor extension is allowed, **EXT-1**). Tags are documentation only; an operation MAY name a tag that is not declared (`T`, probe).

### 2.5 Specification extensions

OpenAPI lets any tool add its own fields, named with the prefix `x-` (a _specification extension_), to most of its objects. API gateways, documentation generators and linters do. **Decision Q-1 (approved 2026-12-16):** a contract accepts and preserves unknown vendor extensions as opaque metadata, and the profile stays closed everywhere else. The one exception is `x-apixa`, which belongs to this profile and is never opaque.

- **EXT-1** `F` A key that begins with `x-` (lower-case `x`, then a hyphen) and is not `x-apixa` or `x-apixa-…` is a vendor extension. A vendor extension MAY appear at every _extension location_ of the table below, and nowhere else: at any other position the key is an unknown key (`APX004`). (Phase 1 rejects a vendor extension at every location: `APX004`.)
- **EXT-2** `F` The value of a vendor extension is **opaque**: any JSON value. A reader MUST NOT interpret it, execute it, validate its shape, or let it change what the contract means, the generated validators, the generated types or the Core configuration. Every restriction that protects the build still applies at any depth inside it: it MUST be plain JSON data (`APX002`, **DAT-1**), no key at any depth may be `__proto__`, `constructor` or `prototype` (`APX003`, **DAT-2**), and the lexical rules of [file-format.md](./file-format.md) (numbers, strings, duplicate keys) apply. **Decision Q-13 (approved 2026-12-16):** the execution-policy rule **DOC-4** applies there too: a key such as `retry`, `timeout` or `middleware` at any depth inside an extension value is rejected (`APX004`), because a contract never describes how requests run. (Phase 1 rejects every extension before it can look inside one.)
- **EXT-3** `F` A vendor extension MUST be **preserved**, never silently dropped (**DIA-4**): it stays in the parsed document and in the canonical form, so changing one changes the digest ([file-format.md](./file-format.md#5-canonical-json)); and a generator that writes a sidecar MUST carry every extension in it, verbatim, addressed by the JSON Pointer of the object that holds it, without making any generated behavior depend on it. A vendor extension is not a warning: OpenAPI defines extensions as ignorable by design (**OPS-1**).
- **EXT-4** `E` `x-apixa` is reserved for this profile. It is accepted at the document and at an operation (**XA-1**, **XA-15**) and at no other location (`APX004`); and the whole prefix `x-apixa-` is reserved, so that a later profile MINOR can add a field named `x-apixa-<something>` without changing the meaning of a contract that already used the name as an opaque extension ([compatibility.md, **VER-27**](./compatibility.md#13-reserved-names)). A key that begins `x-apixa-` is rejected (`APX004`). This is decision **Q-15** (approved 2026-12-16): Q-1 accepts unknown vendor extensions, and this is the one family of names it does not.
- **EXT-5** `E` There are no extension locations **inside** `x-apixa`: an unknown key there, including one that begins with `x-`, is rejected (`APX004`), on the document block, on a resource, on `envelope`, on `pagination` and on an operation block. Apixa metadata is closed so that nothing is silently ignored.
- **EXT-6** `F` A generator MUST NOT pass an extension to a validator compiler or a type generator that does not know it. Probe, Ajv 8.20.0 in the generator's strict mode: an `x-vendor` keyword, at the root of a schema or in a subschema, is `strict mode: unknown keyword` and fails the compilation. The generator MUST remove extensions from every schema before compiling it (or register them as annotation keywords). `openapi-typescript` 7.13.0 accepts an `x-vendor` keyword and ignores it.

An extension location is an object of the profile on which OpenAPI 3.1 permits `x-` fields. OpenAPI 3.1.1 allows them on every object it defines **except** the Reference Object and the Security Requirement Object, so the table is every object that the profile reads or carries, minus those two. The first column is the name used in the tests.

<!-- ext-locations:start -->

| Location               | Object                                                                          |
| ---------------------- | ------------------------------------------------------------------------------- |
| `document`             | the Document object                                                             |
| `info`                 | `info`                                                                          |
| `server`               | each entry of `servers`                                                         |
| `tag`                  | each entry of `tags`                                                            |
| `paths`                | the `paths` object, for keys that begin `x-` (other keys are paths)             |
| `path-item`            | a Path Item                                                                     |
| `operation`            | an Operation                                                                    |
| `parameter`            | a Parameter that is not a reference                                             |
| `request-body`         | a Request Body that is not a reference                                          |
| `media-type`           | each entry of a `content` map                                                   |
| `responses`            | the `responses` object, for keys that begin `x-` (other keys are status codes)  |
| `response`             | a Response that is not a reference                                              |
| `header`               | a Header, inline in a response or under `components.headers`                    |
| `components`           | the Components object, for keys that begin `x-` (other keys are sections)       |
| `security-scheme`      | a Security Scheme                                                               |
| `oauth-flows`          | the `flows` object of an `oauth2` scheme                                        |
| `oauth-flow`           | each flow of an `oauth2` scheme                                                 |
| `schema`               | every Schema Object, a root or a subschema, including the target of a `$ref`    |
| `contact`              | `info.contact`; carried verbatim, not otherwise inspected                       |
| `license`              | `info.license`; carried verbatim, not otherwise inspected                       |
| `server-variable`      | each entry of a server's `variables`; carried verbatim, not otherwise inspected |
| `schema-external-docs` | the `externalDocs` annotation of a schema; kept as an annotation                |
| `schema-xml`           | the `xml` annotation of a schema; kept as an annotation                         |
| `schema-discriminator` | the `discriminator` annotation of a schema; kept as an annotation               |

<!-- ext-locations:end -->

Not extension locations: a Reference Object (a `$ref` object: OpenAPI 3.1 does not allow siblings there, **PAR-6**), a Security Requirement object, every map whose keys are chosen by the author (`components.schemas`, `components.parameters`, `properties`, `content`, `scopes`, `variables`, `x-apixa.resources`, ...), an array element, and anything inside `x-apixa` or inside another extension's value.

## 3. Paths and operations

### 3.1 Paths

- **OPS-3** `E` A path key MUST start with `/` and MUST NOT contain `?`, `#` or an empty segment (`//`) (`APX010`).
- **OPS-4** `E` A path template variable MUST match `[A-Za-z0-9_]+` and braces MUST balance (`APX010`), because Core writes `{id}` as `:id`.
- **OPS-5** `E` Two paths that differ only in the names of their variables (`/a/{x}` and `/a/{y}`) are the same template and MUST NOT both appear (`APX011`).
- **OPS-6** `E` A Path Item MAY contain `summary`, `description`, `parameters` and the methods `get`, `put`, `post`, `delete`, `patch`, `head`, `options`. `trace`, `servers`, `$ref` and every other key are rejected (`APX004`), except vendor extensions (**EXT-1**).
- **OPS-7** `D` Path-level `summary` and `description` are documentation only.

### 3.2 Operations

An Operation object has these fields.

| Field                                          | Requirement | Notes                                                           |
| ---------------------------------------------- | ----------- | --------------------------------------------------------------- |
| `operationId`                                  | REQUIRED    | Unique; a valid name (section 11)                               |
| `responses`                                    | REQUIRED    | A non-empty object; section 6                                   |
| `x-apixa`                                      | REQUIRED    | `{ resource, builtin?, name? }`; section 9.3                    |
| `tags`, `summary`, `description`, `deprecated` | Optional    | Documentation; also carried in the generated sidecar            |
| `parameters`                                   | Optional    | Section 4                                                       |
| `requestBody`                                  | Optional    | Section 5                                                       |
| `security`                                     | Optional    | Overrides the document default. `[]` means public. Section 8    |
| `x-*`                                          | Optional    | A vendor extension, preserved and never interpreted (**EXT-1**) |
| anything else                                  | Rejected    | `externalDocs`, `callbacks`, `servers`, `x-apixa-*` (`APX004`)  |

- **OPS-8** `E` `operationId` MUST be present and unique in the document (`APX020`). Its characters are governed by **NAM-1** and **NAM-2**.
- **OPS-9** `T` `summary`, `deprecated` and `tags` are carried in the generated sidecar; `description` is documentation only.
- **OPS-10** `D` An operation keeps its universal HTTP meaning: `GET` and `HEAD` read, `POST` creates or acts, `PUT` replaces, `PATCH` changes, `DELETE` removes, `OPTIONS` describes. Apixa never overrides it. A custom operation is just another operation of the resource.
- **OPS-11** `F` `responses` MUST be present and contain at least one entry. (Phase 1 accepts `responses: {}` without a diagnostic and throws a `TypeError` in the planner when `responses` is missing.)
- **OPS-12** `E` Every operation MUST carry `x-apixa.resource` (`APX021`). A plain OpenAPI document is therefore **not** an Apixa contract until each operation is assigned a resource; Apixa never guesses. **Decision Q-3 (approved 2026-12-16):** profile 1.0 does not infer resources, by tag, by path or by any other rule, and offers no inference mode. A tool outside the profile MAY write `x-apixa` into a plain OpenAPI document; the result is then read like any other contract.

### 3.3 From an operation to an Apixa operation (informative)

| Contract                               | Core                                                                               |
| -------------------------------------- | ---------------------------------------------------------------------------------- |
| `x-apixa.resource: users`              | the resource `users`, with the `path` and `idKey` of `x-apixa.resources.users`     |
| method and path                        | `method` and a path relative to the resource, `{id}` written as `:id`              |
| `x-apixa.builtin: getById`             | Core's builtin of that name, only if method and relative path match its convention |
| `x-apixa.name: archive` (no `builtin`) | a custom operation named `archive` with its own `method` and `path`                |
| neither `builtin` nor `name`           | a custom operation named after the `operationId`                                   |

- **OPS-13** `E` The Core operation name is `builtin`, else the mangled `name`, else the mangled `operationId` (**NAM-6**; mangling is the identity for an ordinary identifier). Names MUST be unique within a resource, and a custom operation MUST NOT take the name of a builtin (`APX024`).
- **OPS-14** `F` An operation MUST NOT set both `builtin` and `name`. The Core name is `builtin` and `name` would be ignored. (Phase 1 accepts both and silently drops `name`.)
- **OPS-15** `T` HEAD and OPTIONS operations are generated as custom operations; Core has no builtin for them.
- **OPS-16** `T` A custom operation cannot be mocked by Core's mocking layer (`MOCK_UNSUPPORTED`); mocks are application code.

## 4. Parameters

A Parameter object has these fields: `name`, `in`, `description`, `required`, `deprecated`, `schema`, `style`, `explode`, `example`, `examples`, or a `$ref`. Other fields (`content`, `allowReserved`, `allowEmptyValue`) are rejected (`APX004`); a vendor extension is allowed (**EXT-1**).

### 4.1 Common rules

- **PAR-1** `E` `in` MUST be `path`, `query` or `header`. `cookie` and the OpenAPI 3.2 `querystring` are rejected (`APX030`).
- **PAR-2** `E` A parameter MUST have a `schema` (`APX033`). Content-encoded parameters are not supported.
- **PAR-3** `T` A parameter is identified by `(in, name)`; header names compare case-insensitively. Parameters of the Path Item apply to every operation under it. An operation parameter with the same identity **overrides** the path-level one entirely, not field by field. A path-level parameter that the operation does not override is inherited.
- **PAR-4** `E` The same `(in, name)` twice in one list is an error, never merged (`APX034`).
- **PAR-5** `E` A parameter MAY be a `$ref` to `#/components/parameters/<name>` (`APX005`, `APX006`).
- **PAR-6** `F` A `$ref` object MUST NOT carry sibling fields. (OpenAPI 3.1 allows only `summary` and `description` beside a Reference Object; Phase 1 silently ignores every sibling: `{ $ref, required: true }` is read as the referenced parameter's `required`.)
- **PAR-7** `D` `required` defaults to `false` for `query` and `header` parameters. A path parameter MUST say `required: true`.

### 4.2 Path parameters

- **PAR-8** `E` Every `{variable}` of a path MUST have a path parameter declaration, every path parameter MUST appear in the path, and each MUST be `required: true` (`APX012`).
- **PAR-9** `E` The type of a path parameter MUST be `string`, `integer` or `number` (`APX033`).
- **PAR-10** `E` A path-parameter schema MAY carry `type` and descriptive keywords only. Any constraint (`minimum`, `format`, `pattern`, `enum`, ...) is rejected (`APX036`).
- **PAR-11** `T` **Core does not validate path parameters.** It substitutes the value into the URL, percent-encoding it, and types the parameter names (inferred from the path) as `string | number`. A path-parameter schema is therefore documentation and a type hint; no validator is generated from it. Validate path values in application code.
- **PAR-12** `E` Only `style: simple` is supported for a path parameter (`APX032`).
- **PAR-13** `E` For a builtin, the path variable MUST be named `id` (`getById` on `/users/{userId}` is `APX022`).

### 4.3 Query parameters

- **PAR-14** `E` The type MUST be a scalar (`string`, `integer`, `number`, `boolean`, or an `enum` of them) or an **array of scalars**. Object-valued parameters (`deepObject`) and arrays of arrays or objects are rejected (`APX033`).
- **PAR-15** `E` Only `style: form` with `explode: true` is supported, which is also the default. Writing `style: form` or `explode: true` is allowed. `explode: false` (comma-separated) and every other style (`spaceDelimited`, `pipeDelimited`, `deepObject`) are rejected (`APX032`). Unsupported behavior is never approximated.
- **PAR-16** `T` An array is sent as a **repeated key**: `status=paid&status=shipped`.
- **PAR-17** `T` Query parameters are validated: all query parameters of an operation become one JSON Schema `{ type: object, properties: {...}, required: [...] }` that Core applies to the client-shaped query before the request is built. A `required: true` query parameter is enforced (a missing one is a `SchemaValidationError` with phase `query`, and nothing is sent). When no parameter is required the query itself may be absent. Unknown query keys are **not** rejected (the schema has no `additionalProperties: false`).
- **PAR-18** `F` A query parameter's type MUST NOT include `"null"`. Core serializes `null` according to a client setting (by default it omits the parameter), which a contract cannot express. (Phase 1 accepts `type: [string, "null"]`.)

### 4.4 Header parameters

Core has no per-operation header declaration, so the profile cannot map a header parameter. It never drops one silently, with **one sanctioned exception** required by OpenAPI itself.

- **PAR-19** `E` The only header parameter the profile accepts is **`Idempotency-Key`**, on a write method (`POST`, `PUT`, `PATCH`, `DELETE`). It maps to Core's opt-in `idempotency: true`: Core sends a generated UUID unless the caller supplies a key. On `GET`, `HEAD` or `OPTIONS` it is rejected (`APX035`). Its schema MUST be a string that a 36-character UUID satisfies (`type`, `minLength` ≤ 36, `maxLength` ≥ 36 and `format: uuid` only) (`APX036`, `APX033`). Its `required` value is not distinguished.
- **PAR-20** `T` A header parameter named `Accept`, `Content-Type` or `Authorization` is accepted **and ignored**, as OpenAPI says it SHALL be. Nothing is sent or validated from it. This is the only construct the profile accepts without mapping or reporting it.
- **PAR-21** `E` Every other header parameter is rejected (`APX031`). Application headers (a tenant, a version, a trace id) belong to application middleware.
- **PAR-22** `D` Authentication headers are described by security schemes (section 8), never by header parameters.

## 5. Request bodies

- **BOD-1** `E` Only `application/json` is supported. The `content` object MUST have **exactly one** entry whose media type is `application/json` (case-insensitive; a `charset=utf-8` parameter is allowed, any other parameter is not), and that entry MUST have a `schema` (`APX041`). Other JSON types such as `application/vnd.api+json` are rejected for requests.
- **BOD-2** `E` `multipart/form-data` is rejected (`APX042`). Core's file handling is configuration (`fileFields`, `multipart`, `dataFormat`), not schema, and a JSON Schema validator cannot check a `File`, `Blob` or `FormData`. A multipart operation stays hand-written in application code; the contract MAY still describe it for other tools in a document that the profile does not read. `application/x-www-form-urlencoded`, `text/*`, `application/octet-stream` and all other types are also rejected (`APX041`).
- **BOD-3** `E` `GET` and `HEAD` MUST NOT have a request body (`APX040`). `POST`, `PUT`, `PATCH`, `DELETE` and `OPTIONS` MAY.
- **BOD-4** `T` A body is **required** only when `required: true`; otherwise it is optional. Core's call signature still takes the argument positionally: the type is `T | undefined`, so `create(undefined)` is valid but the argument cannot be omitted.
- **BOD-5** `T` The body schema is validated at run time by Core's `schema.body`, on the client-shaped value before any request key transform. An invalid body is a `SchemaValidationError` with phase `body`, and nothing is sent.
- **BOD-6** `E` A request body MAY be a `$ref` to `#/components/requestBodies/<name>` (`APX005`, `APX006`).
- **BOD-7** `F` A builtin that takes no body (`delete`) MUST NOT declare one, and a builtin that needs one (`create`, `update`, `patch`, `createMany`, `deleteMany`) MUST declare one. (Phase 1 accepts a `delete` builtin with a request body.)

## 6. Responses and errors

### 6.1 Status codes

| Key                                                                 | Meaning                    | Supported           |
| ------------------------------------------------------------------- | -------------------------- | ------------------- |
| `200`–`299`                                                         | Success                    | yes                 |
| `2XX`                                                               | Any success                | yes                 |
| `400`–`599`                                                         | Error                      | yes                 |
| `4XX`, `5XX`                                                        | Error range                | yes                 |
| `default`                                                           | Error (every other status) | yes                 |
| `x-…`                                                               | Vendor extension           | yes (**EXT-1**)     |
| `1XX`, `3XX`, `300`–`399`, lower-case ranges (`2xx`), anything else | —                          | rejected (`APX050`) |

Status keys are strings; in YAML they MUST be quoted when they are digits (`"200":`), see **FMT-11**. `2XX`, `4XX`, `5XX` and `default` need no quotes.

- **RSP-1** `E` Redirects and informational responses are transport behavior, not part of the contract (`APX050`).
- **RSP-2** `E` An operation MUST declare at least one success response (`APX051`). `default` alone is rejected because it covers success and failure alike, so a client cannot tell which schema applies (`APX054`).
- **RSP-3** `E` Several success responses are accepted only when they have the **same shape**: the same schema, or none (`APX052`). Shape is compared as the JSON of the schema as written; a `$ref` and an inline copy of the same schema are different shapes. A body-less success (`204`) and a success with a body are different shapes.
- **RSP-4** `E` A response MAY have **no `content`** (a body-less response such as `204`) or **exactly one** JSON entry (`application/json` or a `…+json` type such as `application/problem+json`) with a `schema` (`APX053`). Several media types, a non-JSON type, and a JSON entry with no `schema` are rejected.
- **RSP-5** `F` Every Response object MUST have a `description` string, as OpenAPI requires. (Phase 1 accepts a missing or numeric description.)
- **RSP-6** `E` A response MAY be a `$ref` to `#/components/responses/<name>` (`APX005`, `APX006`). `links` and other fields are rejected (`APX004`), except vendor extensions (**EXT-1**).
- **RSP-7** `E` Response `headers` are accepted as **documentation only** and reported as a warning (`APX090`): Core exposes no response headers to the caller.

### 6.2 What Core does with them

Core has **one `schema.response` per operation** and, since [ADR 011](../decisions/011-per-status-error-schemas.md), a **`schema.error` status map** (one validator per exact status, range or `default`) on a resource or an operation. The success side is still one validator per operation, so the contract is richer than what Core validates there; the error side is exact per status.

- **RSP-8** `T` **One response schema per operation.** All success statuses of an operation share one validator (this is why **RSP-3** requires one shape). A body-less success produces no response validator.
- **RSP-9** `F` **One error validator per declared status.** The generated operation carries a `schema.error` status map with **one entry per error status the operation declares**: an exact status (`404`) is an exact key, a range (`4XX`, `5XX`) is a range key, and `default` is the `default` key. Each entry validates the JSON body of that response only. For a failed response Core uses the **first** match (the exact status, then its range, then `default`) and never combines entries, so a `422` body shaped like the `404` body is **not** accepted by the `422` entry. The map is emitted on the operation; no resource-level union is generated. (Replaces the one-union-per-resource rule of the Phase 1 spike, per [ADR 010](../decisions/010-two-way-openapi-contracts.md) Q-5 and [ADR 011](../decisions/011-per-status-error-schemas.md); GAP-23 in [traceability.md](./traceability.md#gaps-in-the-phase-1-spike).)
- **RSP-10** `F` A declared error response with **no body** gets an entry that accepts only the empty body (`null`), so the call fails with an `HttpError` (`data: null`), not a validation error. An operation that declares no JSON error body at all has no `schema.error` map.
- **RSP-11** `F` A status the contract does **not** declare, with no `default`, is **not validated**: the call fails with a plain `HttpError` that carries the raw body (an HTML 502 page stays an `HttpError`). This is the owner's decision of 2026-12-16 for the generated client; it relaxes the Phase 1 behavior, where an undeclared body became a `SchemaValidationError`. A body that does not match the entry of its own **declared** status fails with a `SchemaValidationError` (phase `error`) with the HTTP status attached. A contract that wants every other status validated declares `default`; the generator never adds one.
- **RSP-12** `F` `default` and the `4XX`/`5XX` ranges are the `default` and range keys of the map. They are never merged into a union with the numeric statuses: a numeric status that is also declared keeps its own entry, which wins.
- **RSP-13** `T` Core applies a resource-level entity schema to a builtin per builtin (`getById`, `create`, `update`, `patch` validate the entity; `getAll`, `getMany`, `createMany` validate each item; `getBy` and `findFirst` allow `null`; other builtins are not covered) and never validates array-level constraints such as `maxItems` through it. A builtin's own response validator is therefore omitted only when the contract is exactly the entity or a bare array of the entity; otherwise it keeps its own. (Generator behavior; informative.)
- **RSP-14** `D` Two errors that share one status (or one range, or `default`) share one validator, so a contract SHOULD give them schemas that are distinguishable by content (a `code` or `type` property), so application code can tell them apart after validation.

## 7. Components and references

### 7.1 Component sections

| Section           | Holds                             | Referenced as                       |
| ----------------- | --------------------------------- | ----------------------------------- |
| `schemas`         | JSON Schema 2020-12 schemas       | `#/components/schemas/<Name>`       |
| `parameters`      | Parameter objects                 | `#/components/parameters/<name>`    |
| `responses`       | Response objects                  | `#/components/responses/<name>`     |
| `requestBodies`   | Request Body objects              | `#/components/requestBodies/<name>` |
| `headers`         | Header objects (response headers) | `#/components/headers/<name>`       |
| `securitySchemes` | Security Scheme objects           | by name in a security requirement   |

- **CMP-1** `E` `components` is closed: `examples`, `links`, `callbacks`, `pathItems` and every other key are rejected (`APX004`), except vendor extensions (**EXT-1**).
- **CMP-2** `E` An unreferenced component is still checked for the keys it may contain (`APX004`), for the schemas it holds (`APX005`–`APX007`, `APX080`–`APX084`) and, for a security scheme, for its fields (`APX060`).
- **CMP-3** `F` A component schema name MUST be a valid contract name (**NAM-1**, **NAM-2**), which is exactly the character set OpenAPI gives component names; the generator mangles it (**NAM-6**). Names of other component kinds are not restricted by the profile (`T`, probe). (Phase 1 accepts a schema name only if it is a TypeScript identifier that is not reserved or generated: `User-Id`, `User.Address` and `class` are `APX023`.)

### 7.2 References

- **CMP-4** `E` A `$ref` MUST be a same-document reference starting with `#/`. External references (an absolute URL, a relative file) and fragment-only references that are not JSON Pointers are rejected (`APX005`). Cross-file composition is application work; the contract is self-contained.
- **CMP-5** `E` A `$ref` MUST point into the section that matches what it replaces: a parameter into `parameters`, a response into `responses`, a request body into `requestBodies`, a header into `headers`, a schema into `schemas` (`APX006`). A `$ref` to a path item, to `#/`, or to any other part of the document is rejected.
- **CMP-6** `T` Pointers follow [RFC 6901](https://www.rfc-editor.org/rfc/rfc6901): `~0` is `~`, `~1` is `/`, a fragment is percent-decoded, array indexes are canonical decimal. A pointer may continue past a component into its content (`#/components/schemas/Item/properties/role`). A dangling pointer (`APX005`) and the **wrong kind** of target (`APX006`) are different errors.
- **CMP-7** `E` A chain of references MUST end. A parameter, response or body that is only an alias cycle, and a schema that is only an alias cycle, are rejected (`APX007`). A schema that refers to itself **through a property or item** is a normal recursive schema and is supported.
- **CMP-8** `D` References are resolved against the same document only. Resolution never fetches anything.
- **CMP-9** `F` Every component MUST satisfy **all** the rules of the construct it is, whether or not an operation uses it: an unreferenced parameter with `in: cookie`, an unreferenced response with two media types and an unreferenced `multipart/form-data` request body MUST be rejected. (Phase 1 applies the location, style, header, media-type and status rules only to the components that operations reference, so each of these passes with no diagnostic.)

## 8. Security descriptions

The contract **describes** how an API is protected. It never stores a credential and never authenticates.

- **SEC-1** `D` A contract MUST NOT contain secrets: no client secret, token, password, key value or example credential. A security scheme names _where_ a credential goes and _how_ it is obtained, never the credential. (Enforcement, for example secret scanning, is not part of the Phase 1 profile: `F`.)
- **SEC-2** `D` How a credential is obtained, refreshed and attached is application code (a token provider, middleware). The generated sidecar exposes the requirements for that code to read; nothing authenticates from a contract.

### 8.1 Security schemes

Declared under `components.securitySchemes`. The scheme `type` MUST be one of the following, with these fields (`APX060` for a missing field or another type):

| `type`          | Required fields                               | Describes                                            |
| --------------- | --------------------------------------------- | ---------------------------------------------------- |
| `http`          | `scheme` (string); `bearerFormat` is optional | HTTP authentication (`bearer`, `basic`, ...)         |
| `apiKey`        | `name`, `in` (`header`, `query` or `cookie`)  | A key sent in a header, the query string or a cookie |
| `oauth2`        | `flows` (an object)                           | OAuth 2.0 flows and scopes                           |
| `openIdConnect` | `openIdConnectUrl` (string)                   | An OpenID Connect discovery document                 |
| `mutualTLS`     | none                                          | Client certificates                                  |

- **SEC-3** `E` The scheme fields above MUST be present and of the right kind (`APX060`).
- **SEC-4** `F` An `oauth2` scheme's `flows` MUST use only `implicit`, `password`, `clientCredentials` and `authorizationCode`, each with the URLs OpenAPI requires and a `scopes` map; an `http` scheme's `scheme` SHOULD be an IANA authentication scheme name. (Phase 1 accepts any flow name, an empty `flows`, a flow with no URLs, and any `scheme` string.)
- **SEC-5** `D` OAuth scope names are declared by the flows (`scopes: { name: description }`); the contract carries names and descriptions only.
- **SEC-6** `T` Accepted schemes are carried in the generated sidecar (type, scheme, `bearerFormat`, API-key name and location, OAuth flow URLs and scope **names**, `openIdConnectUrl`).

### 8.2 Security requirements

- **SEC-7** `T` `security` is a list of requirement objects. The list is a set of **alternatives** (any one may be satisfied); the entries of one requirement object are **all** required. `[{ oauth: [] }, { serviceKey: [] }]` means "OAuth **or** a service key"; `[{ a: [], b: [] }]` means "both".
- **SEC-8** `T` An operation's `security` **overrides** the document's. `security: []` on an operation means **public**: no authentication, whatever the document default says. An operation with no `security` inherits the document's; if neither exists the operation declares no requirement (the sidecar records `[]`). A requirement `{}` inside the list means anonymous access is also allowed.
- **SEC-9** `E` Every scheme named by a requirement MUST be declared (`APX060`), and its scopes MUST be an array of strings (`APX060`).
- **SEC-10** `E` For an `oauth2` scheme, every scope MUST be declared by at least one of its flows (`APX061`). For `openIdConnect`, `http`, `apiKey` and `mutualTLS` the array holds provider-defined scope names or role names and is **not** checked against anything (`T`, probe); it SHOULD be empty for `apiKey`.
- **SEC-11** `T` The full requirement of every operation, scopes included, is carried in the generated sidecar (`operationMeta`), for application code and documentation to read.

## 9. The `x-apixa` extension

`x-apixa` adds resource-oriented information to an OpenAPI document without creating another description language. Other tools ignore it. It appears in exactly two places, the document and an operation, and nowhere else (**EXT-4**). It is closed: an unknown key inside it is always rejected (**EXT-5**).

### 9.1 Profile metadata

```yaml
x-apixa:
  profile: "1.0.0"
```

- **XA-1** `E` The document-level `x-apixa` MUST be an object whose only fields are `profile` and `resources` (`APX004`, `APX071`).
- **XA-2** `F` `profile` MUST be present. A document that omits it, or that has no document-level `x-apixa` at all, MUST be rejected with `APX073` at the object that should hold it (`$.x-apixa`, or `$` when the whole block is absent): otherwise a document written against a later major profile is silently read under this one. This is decision **O-2** (approved 2026-12-16). (Phase 1 accepts a missing `profile`, and a document with no `x-apixa` is rejected only through `APX021` on each operation.)
- **XA-3** `E` `profile` MUST be a string of the form `MAJOR.MINOR.PATCH` (three decimal integers). A reader that implements major version 1 accepts `1.x.y` and MUST reject any other value, including `2.0.0`, `1`, `1.0`, `v1.0.0`, `1.0.0-rc.1` and non-strings (`APX073`).
- **XA-4** `D` The meaning of MAJOR, MINOR and PATCH, backward compatibility and the behavior on a future version are in [compatibility.md](./compatibility.md).

### 9.2 Resources

A _resource_ is a named group of operations that share a base path and an identity. It is how Apixa projects a path-oriented description onto its `defineApi()` model.

```yaml
x-apixa:
  profile: "1.0.0"
  resources:
    users:
      path: /users
      idKey: id
```

| Field         | Requirement | Meaning                                                                                                      |
| ------------- | ----------- | ------------------------------------------------------------------------------------------------------------ |
| (key)         | REQUIRED    | The resource **name**: a valid name (section 11). It becomes the property of the client, in its mangled form |
| `path`        | REQUIRED    | The base path of the resource                                                                                |
| `idKey`       | Optional    | The property of an entity that holds its identifier                                                          |
| `envelope`    | Optional    | Metadata, section 9.4                                                                                        |
| `pagination`  | Optional    | Metadata, section 9.5                                                                                        |
| anything else | Rejected    | `APX004`                                                                                                     |

- **XA-5** `E` `resources` MUST be an object whose values are objects. `null`, an array, a string, a number or a boolean, as the map or as a definition, is rejected, never read as "no resources" (`APX071`).
- **XA-6** `F` A resource name MUST be a valid contract name (**NAM-1**, **NAM-2**, `APX023`); it becomes a property of the generated client under its mangled form (**NAM-6**). (Phase 1 accepts only a TypeScript identifier that is not reserved or generated.)
- **XA-7** `E` `path` MUST be a string that starts with `/` and has no `{…}` template, `?`, `#` or trailing slash (`APX071`). Two resources MUST NOT have the same `path` (`APX071`).
- **XA-8** `F` A resource `path` SHOULD NOT be `/` or contain an empty segment (`//`). Neither makes sense: no operation can then sit under it. (Phase 1 accepts them.)
- **XA-9** `E` `idKey`, when present, MUST be a non-empty string (`APX071`).
- **XA-10** `F` `idKey` MUST NOT be `__proto__`, `constructor` or `prototype`, and SHOULD name a property of the resource's entity schema. (Phase 1 accepts any non-empty string, including `__proto__`.)
- **XA-11** `E` An operation belongs to the resource it names, and its path MUST equal the resource `path` or continue it after a `/` (`/users` and `/users/{id}`, not `/users-archive`) (`APX021`). Prefix matching respects segment boundaries.
- **XA-12** `T` `idKey` is **Apixa configuration**, not a client option chosen per call, and it is emitted into the generated client configuration. Because it is also a fact about the API (the identity property), it is allowed in the contract.
- **XA-13** `E` A resource that no operation names is a **warning** (`APX072`). Such a resource produces no client code.
- **XA-14** `E` The resources map MAY be empty only if there is no operation; in practice every operation names a resource, so a contract needs at least one (`APX021`). A document with no `x-apixa` is rejected here and by **XA-2**.

### 9.3 Operation extensions

```yaml
paths:
  /users:
    get:
      operationId: listUsers
      x-apixa:
        resource: users
        builtin: getAll
```

| Field         | Requirement | Meaning                                                                                                           |
| ------------- | ----------- | ----------------------------------------------------------------------------------------------------------------- |
| `resource`    | REQUIRED    | The name of a resource declared in `x-apixa.resources`                                                            |
| `builtin`     | Optional    | One of Core's builtin names (Appendix B). Selects Core's convention for this operation                            |
| `name`        | Optional    | The name of the Core operation when it is **not** a builtin. A valid name (section 11). Defaults to `operationId` |
| anything else | Rejected    | `APX004`                                                                                                          |

- **XA-15** `E` `x-apixa` on an operation MUST be an object with only `resource`, `builtin` and `name` (`APX004`). `resource` MUST be a string naming a declared resource (`APX021`).
- **XA-16** `E` `builtin`, when present, MUST be a builtin name from Core's convention table (Appendix B), and the operation's method and its path **relative to the resource** MUST be exactly the convention's (`APX022`). This specification MUST NOT, and does not, define builtin names of its own: the table is Core's, copied from `BUILTIN_CONVENTIONS`.
- **XA-17** `F` `name`, when present, MUST be a valid contract name (**NAM-1**, **NAM-2**, `APX023`); the mangled name MUST be unique in its resource (`APX024`, **OPS-13**). (Phase 1 accepts only a TypeScript identifier that is not reserved.)
- **XA-18** `D` **Custom operations are first-class.** An operation without `builtin` is a custom operation with its own method and path. It is the normal case for anything that is not one of Core's conventions (`archive`, `cancel`, `search`) and is never second class.
- **XA-19** `F` The profile checks the method and path of a builtin hint only. It does **not** check that the operation's query parameters, request body and response have the shape Core's builtin of that name sends and expects (for example `getAll` returning an object is accepted). Authors MUST declare a builtin only for an operation that really has the builtin's wire shape. Phase 1 runs only `getAll`, `getById`, `create`, `update` and `delete` end to end; the other eight builtins are verified at the method-and-path level only.
- **XA-20** `E` Execution policy is never expressed under `x-apixa` (`APX004`, execution-policy key): no retry, timeout, transform, mock, middleware, token provider or function.

### 9.4 Envelope metadata

```yaml
envelope:
  unwrap: data
```

- **XA-21** `E` `envelope`, when present, MUST be an object (`APX071`) whose only allowed key is `unwrap` (`APX004`). The profile reports its presence as a **warning** (`APX070`).
- **XA-22** `D` **Status: inert metadata, throughout profile 1.x. Not enforced, not executed.** This is decision **O-3** (approved 2026-12-16). The meaning is informative: `unwrap` names the property of a **success** response body that holds the payload, in the dot-path form that Core's `response.unwrap` option accepts (`data`, `meta.item`). It describes the wire. The contract's schemas **always** describe the full body as it is on the wire, envelope included, so removing `envelope` never changes what the schemas mean. Nothing in a generated client, a document or a message may say or imply that Apixa unwraps a response because a contract declares `envelope`.
- **XA-23** `T` The generator carries `envelope` verbatim in the sidecar (`contractResources`), reports it as a warning (`APX070`), and does **not** emit Core's `response.unwrap`. A client built from the contract therefore receives and validates the whole body.
- **XA-24** `F` `unwrap`, when present, MUST be a non-empty string of `.`-separated segments (an optional leading `$.`), none empty, none `__proto__`, `constructor` or `prototype`, which is the grammar of Core's `parseUnwrapPath`; any other value is rejected (`APX071`). The grammar is fixed in profile 1.0.0 even though the field stays inert, because tightening an accepted value after release would be a MAJOR change (**VER-2**). This is decision **Q-14** (approved 2026-12-16): O-3 says to preserve and warn, and the values are validated as well. Phase 1 validates no value (`unwrap: 5` and `unwrap: ""` pass with only `APX070`).
- **XA-25** `D` **Why it stays inert.** Core applies `schema.response` _after_ unwrapping while the contract describes the wire, so executing `unwrap` needs a derived response schema (the schema of the unwrapped property), a rule for which operations the envelope applies to (list, get, create?), and a rule for error bodies, which Core never unwraps. None is decided. Executing `envelope` under this name would change the meaning of every contract that already declares it, so it is **not** done in any 1.x profile: it needs a new field name (a MINOR) or profile 2.0.0 (**VER-13**). The examples do not use it.

### 9.5 Pagination metadata

```yaml
pagination:
  strategy: cursor
  params:
    cursor: cursor
    pageSize: limit
  fields:
    data: items
    nextCursor: nextCursor
  maxPageSize: 100
```

| Field         | Allowed keys                           | Informative meaning                                               |
| ------------- | -------------------------------------- | ----------------------------------------------------------------- |
| `strategy`    | —                                      | `page`, `offset` or `cursor`                                      |
| `params`      | `page`, `pageSize`, `cursor`, `offset` | The **query parameter names** the backend uses                    |
| `fields`      | `data`, `total`, `nextCursor`          | The **response field paths** of the page, in Core's dot-path form |
| `pageBase`    | —                                      | `0` or `1`: the first page's number                               |
| `maxPageSize` | —                                      | The largest page size the backend accepts                         |

- **XA-26** `E` `pagination`, when present, MUST be an object (`APX071`) with only the keys above (`APX004`, including nested `params` and `fields`). The profile reports its presence as a **warning** (`APX070`).
- **XA-27** `D` **Status: inert metadata, throughout profile 1.x. Not enforced, not executed.** This is decision **O-3** (approved 2026-12-16). Core 3.0.0 has its own pagination configuration (`pagination`, `paginationConfig`, presets) that an application writes by hand; the contract does **not** configure it, and no client behaves differently because a contract declares pagination. Nothing may say or imply otherwise.
- **XA-28** `T` The generator carries `pagination` verbatim in the sidecar (`contractResources`), reports it as a warning (`APX070`), and emits no Core pagination configuration.
- **XA-29** `F` The value grammar of `pagination` is fixed in profile 1.0.0, even though the field stays inert (see **XA-24** for why, and decision **Q-14**): `strategy` MUST be `page`, `offset` or `cursor`; `pageBase` MUST be `0` or `1`; `maxPageSize` MUST be a positive integer; every value of `params` and `fields` MUST be a non-empty string; any other value is rejected (`APX071`). Phase 1 accepts any value (`strategy: "banana"`, `pageBase: 2`, `maxPageSize: -5`). The vocabulary is also incomplete: Core's `page` strategy needs the response field paths of `page` and `pageSize`, and its `offset` strategy needs `offset`, none of which `fields` allows (`data`, `total` and `nextCursor` only).
- **XA-30** `D` Page indexing, the optionality of each field, and the validation of a paginated response against its schema are **unspecified** in profile 1.x, because the field is inert. A later profile MINOR MAY add **new optional keys** that describe more facts (the `page` and `pageSize` field paths, for example), which is additive (**VER-3**). It MAY NOT make `pagination` executable under this name (**VER-13**). The examples do not use it.

## 10. Core limitations at a glance

| Contract can say                              | Core does                                                                                                                                                       |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a response schema per status                  | **one** `schema.response` per operation (success shapes must match, **RSP-3**)                                                                                  |
| an error schema per status                    | a `schema.error` status map per operation: one validator per declared status, range or `default`; an undeclared status is not validated (**RSP-9**, **RSP-11**) |
| path-parameter constraints                    | none are enforced (**PAR-11**)                                                                                                                                  |
| header parameters                             | only `Idempotency-Key`; others rejected (**PAR-19**–**PAR-21**)                                                                                                 |
| comma, pipe, space, deep-object serialization | repeated keys only (**PAR-15**)                                                                                                                                 |
| several request or response media types       | one JSON entry (**BOD-1**, **RSP-4**)                                                                                                                           |
| multipart and files                           | hand-written `fileFields` (**BOD-2**)                                                                                                                           |
| `readOnly` and `writeOnly`                    | rejected today (**SCH-20** in schema-reference, superseded by ADR 010: request and response views are planned)                                                  |
| response headers                              | documentation only (**RSP-7**)                                                                                                                                  |
| pagination and envelope                       | metadata only (**XA-22**, **XA-27**)                                                                                                                            |
| authentication                                | described, never performed (**SEC-2**)                                                                                                                          |

## 11. Names and identifiers

A contract has four kinds of _name_: the `operationId` of an operation, a resource name (a key of `x-apixa.resources`), `x-apixa.name`, and the name of a component schema. The Phase 1 generator wrote them as TypeScript identifiers and object keys, so Phase 1 rejects every name that is not a TypeScript identifier, which leaks a target language into the contract.

**Decision Q-2 (approved 2026-12-16):** the contract keeps its own names; the TypeScript generator derives identifiers from them with one deterministic algorithm, _name mangling_ (**NAM-6**); the original names and every wire name are preserved (**NAM-7**); two names that mangle to the same identifier are reported, never merged (**NAM-4**); and the restrictions that protect Core stay (**NAM-2**).

- **NAM-1** `F` A name MUST be a non-empty string of the characters `A-Z`, `a-z`, `0-9`, `_`, `.` and `-`: the character set that OpenAPI gives component names. Any other name, including the empty string, a name with a space, a `/`, or a non-ASCII character, is rejected (`APX020` for an `operationId`, `APX023` for the others). The character set is decision **Q-17** (approved 2026-12-16): OpenAPI lets an `operationId` be any string, and this rule narrows it so that mangling stays simple; widening it later is a MINOR change. (Phase 1 accepts only names that match `[A-Za-z_][A-Za-z0-9_]*` and are not reserved or generated.)
- **NAM-2** `E` The **Core safety words** `__proto__`, `constructor`, `prototype` and `preset` MUST be rejected as a name (`APX020`, `APX023`), never mangled and never accepted under another spelling; **NAM-6** checks the mangled form too. `__proto__`, `constructor` and `prototype` poison an object when a configuration is built from JSON ([ADR 009, decision 10](../decisions/009-universal-api-contracts.md)); `preset` is a reserved key of Core's own `operations` object. This restriction is **not** relaxed by mangling.
- **NAM-3** `F` A name that is a JavaScript or TypeScript word, or a name that the generated module itself declares (the entries of Appendix A other than the four Core safety words), is **valid**: the generator mangles it (**NAM-6**). (Phase 1 rejects them: `APX020`, `APX023`.)
- **NAM-4** `F` After mangling, two different names of one kind MUST NOT give the same TypeScript name, and a mangled name MUST NOT equal a name that the generated module derives from the contract name (`<Name>Api`, `<name>Config`, `<name>`). A collision is an error that names **both** original names and the shared TypeScript name: `APX024` for two operations of one resource, `APX025` for everything else. It is raised while planning a generation, and a reader MAY raise it earlier. The contract name is derived from the file name (**FMT-1**) and MUST start with a lower-case letter. (Phase 1 reports collisions between derived names, not between mangled names, because it mangles nothing.)
- **NAM-5** `D` Renaming an `operationId` changes the Core operation name unless `x-apixa.name` or `builtin` fixes it, so it is a breaking change for TypeScript callers ([compatibility.md](./compatibility.md#4-evolving-the-api)). Authors SHOULD set `x-apixa.name` on a published custom operation. Respelling a name with a different separator (`list-users` to `list_users`) does not change the TypeScript name, so it is not breaking for TypeScript callers, but it is for any consumer that uses the `operationId`.
- **NAM-6** `F` **Name mangling.** The TypeScript generator MUST derive the identifier of a valid name with `mangle(name)`:
  1. If `name` is a Core safety word, reject it (**NAM-2**).
  2. Replace every `.` and every `-` with `_`.
  3. If the first character is a digit, prepend `_`.
  4. If the result is a Core safety word, reject it (**NAM-2**): `_-proto__` is `__proto__`.
  5. If the result is one of the words of Appendix A other than the four Core safety words (the JavaScript and TypeScript words and the generated names), append `_`.

  The function is pure, case-sensitive and ASCII-only. Its result always matches `[A-Za-z_][A-Za-z0-9_]*`, is never reserved, generated or a Core safety word, and `mangle(mangle(n))` equals `mangle(n)`. A name that is already an identifier and not in Appendix A maps to itself, so every contract that Phase 1 accepts keeps the names it has today. Other languages MAY apply their own rules; nothing here fixes them.

- **NAM-7** `F` **Preservation.** The generated sidecar MUST record, for every name that mangling changed, the original contract name next to the generated one. These are never mangled: **wire names** (paths and path templates, parameter names, JSON property names, schema keywords, header names, status codes, `$ref` pointers, the `path` of a resource), the names of Core builtins, and the `operationId` as an identity for tools that do not generate TypeScript.
- **NAM-8** `D` The algorithm is part of profile 1.0.0, and so is **Appendix A**: the mangled set is part of the algorithm. Changing what `mangle` returns for any valid name changes the generated client, so it is a MAJOR change ([compatibility.md, **VER-2**](./compatibility.md#11-what-a-major-minor-and-patch-change-is)); extending the accepted character set is a MINOR change only if every name accepted before keeps its TypeScript name. A generator MUST NOT declare a module-level name that is neither in Appendix A nor derived from the contract name (**NAM-4**), so that a generator never needs a name that mangling does not already avoid. Freezing the list that the Phase 1 generator uses is decision **Q-18** (approved 2026-12-16).

Vectors for **NAM-6**. A conforming generator MUST give the result of the second column; `tests/contract-spike/spec-conformance.test.ts` recomputes every row with a reference implementation of the five steps.

<!-- mangling:start -->

| Name          | Result        | Why                                                   |
| ------------- | ------------- | ----------------------------------------------------- |
| `users`       | `users`       | an identifier maps to itself                          |
| `listUsers`   | `listUsers`   | case is kept                                          |
| `list-users`  | `list_users`  | step 2                                                |
| `v1.users`    | `v1_users`    | step 2                                                |
| `a.b-c`       | `a_b_c`       | step 2                                                |
| `2fa`         | `_2fa`        | step 3                                                |
| `.9`          | `_9`          | steps 2, then the first character is `_`              |
| `-`           | `_`           | step 2                                                |
| `class`       | `class_`      | step 5                                                |
| `default`     | `default_`    | step 5                                                |
| `V`           | `V_`          | step 5 (a name the generated module declares)         |
| `components`  | `components_` | step 5                                                |
| `class_`      | `class_`      | already mangled; it collides with `class` (**NAM-4**) |
| `a_b`         | `a_b`         | it collides with `a-b` (**NAM-4**)                    |
| `a-b`         | `a_b`         | it collides with `a_b` (**NAM-4**)                    |
| `__proto__`   | rejected      | step 1 (**NAM-2**)                                    |
| `constructor` | rejected      | step 1 (**NAM-2**)                                    |
| `prototype`   | rejected      | step 1 (**NAM-2**)                                    |
| `preset`      | rejected      | step 1 (**NAM-2**)                                    |
| `_-proto__`   | rejected      | step 4 (**NAM-2**)                                    |
| `a b`         | rejected      | not a valid name (**NAM-1**)                          |
| `é`           | rejected      | not a valid name (**NAM-1**)                          |

<!-- mangling:end -->

## 12. Diagnostics model

- **DIA-1** `T` A reader returns a list of diagnostics, each with at least `code`, `severity`, `path` and `message`. `severity` is `error` or `warning`. **Any error means: generate nothing.** A warning never blocks. A conforming reader also gives every diagnostic a `pointer` (**DIA-5**).
- **DIA-2** `D` Codes are stable. A code is never reused for another meaning. `APX084` is an error by default and a warning only under an explicit, loud opt-out that production MUST NOT use.
- **DIA-3** `T` The `path` is the Phase 1 display form of **ERR-3** in [file-format.md](./file-format.md#6-error-reporting): for people, never parsed.
- **DIA-4** `D` Nothing unsupported is silently ignored. Every construct is mapped to Core, carried in the sidecar, reported as a warning, kept as documentation, or rejected with a code. The single sanctioned exception is **PAR-20**.
- **DIA-5** `F` Every diagnostic carries a `pointer`, an [RFC 6901](https://www.rfc-editor.org/rfc/rfc6901) JSON Pointer to the value it is about (**ERR-5** to **ERR-8** in [file-format.md](./file-format.md#6-error-reporting)). This is decision **O-5** (approved 2026-12-16). Phase 1 diagnostics have no `pointer`.
- **DIA-6** `D` Code ranges are reserved by layer, decision **O-4** (approved 2026-12-16): `APX0xx` the profile reader (this catalog), `APX1xx` the loader (bytes, text, YAML and the data model), `APX2xx` the generator. No code is defined in `APX1xx` or `APX2xx` yet; a code is defined only when an implementation reports it, in the format of [diagnostics.md](./diagnostics.md#reserved-ranges), and is then stable and never reused (**DIA-2**).

## 13. Security considerations

- **SEC-12** `E` A contract is untrusted input to a build. Keys that poison prototypes are rejected at any depth, inside an extension value too (`APX003`); the data model is JSON only (`APX002`).
- **SEC-13** `T` Expensive validation is bounded by default (**SCH-9**), `allErrors` is off (**VAL-3**), patterns are vetted heuristically (**SCH-8**), validation never mutates or coerces (**VAL-2**), and a hostile recursion fails closed (**VAL-5**).
- **SEC-14** `D` A contract from a party that is not trusted additionally needs a real ReDoS checker at build time. None is part of the profile.
- **SEC-15** `D` Core prerequisites recorded in [ADR 009, decision 10](../decisions/009-universal-api-contracts.md) (`__proto__` resource names, `..` path values, literal substitution) are separate follow-ups, PRE-1 to PRE-3 in [phase-3-plan.md](./phase-3-plan.md#core-security-prerequisites-tracked-separately), and may need Core changes before a production release of contract-generated clients. This specification changes none of them.

## Appendix A. Reserved and generated identifiers

Generated from `RESERVED_WORDS` and `GENERATED_IDENTIFIERS` in `tests/contract-spike/support/contract-profile.ts`; a test fails if these lists and the source differ. The lists are the Phase 1 lists of names the spike **rejects**. This specification uses them differently (**NAM-2**, **NAM-3**): the first four entries of the reserved list are the Core safety words, always rejected; every other entry, and every generated name, is a valid contract name that the generator **mangles** (**NAM-6**).

**Reserved words** (the first four are the Core safety words):

<!-- reserved:start -->

`__proto__`, `constructor`, `prototype`, `preset`, `break`, `case`, `catch`, `class`, `const`, `continue`, `debugger`, `default`, `delete`, `do`, `else`, `enum`, `export`, `extends`, `false`, `finally`, `for`, `function`, `if`, `import`, `in`, `instanceof`, `new`, `null`, `return`, `super`, `switch`, `this`, `throw`, `true`, `try`, `typeof`, `var`, `void`, `while`, `with`, `yield`, `let`, `static`, `implements`, `interface`, `package`, `private`, `protected`, `public`, `await`, `async`, `of`, `any`, `boolean`, `never`, `number`, `object`, `string`, `symbol`, `unknown`, `bigint`, `undefined`, `type`, `declare`, `namespace`, `module`, `abstract`, `readonly`, `keyof`, `infer`, `is`, `asserts`, `satisfies`, `as`, `from`, `get`, `set`
<!-- reserved:end -->

**Generated names** (declared by the generated module itself):

<!-- generated:start -->

`S`, `V`, `components`, `operations`, `paths`, `webhooks`, `defineApi`, `ApiRootConfig`, `fromJsonSchemaValidator`, `operationMeta`, `securitySchemes`, `contractWarnings`, `contractServers`, `contractResources`, `Promise`, `Record`, `NonNullable`, `Array`, `Object`
<!-- generated:end -->

The contract-name-derived names (`<Name>Api`, `<name>Config`, `<name>`) are reserved per contract (`APX025`).

## Appendix B. Builtin operations

Generated from `BUILTIN_CONVENTIONS` in `packages/core/src/operation/conventions.ts`; a test fails if this table and Core differ. The path is relative to the resource, in the contract's `{id}` notation (Core writes it `:id`). **The variable MUST be named `id`.**

<!-- builtins:start -->

| Builtin      | Method   | Relative path | Notes                                 | Phase 1 runtime |
| ------------ | -------- | ------------- | ------------------------------------- | --------------- |
| `getAll`     | `GET`    | `(none)`      | the collection                        | yes             |
| `getById`    | `GET`    | `/{id}`       | one entity                            | yes             |
| `create`     | `POST`   | `(none)`      |                                       | yes             |
| `update`     | `PUT`    | `/{id}`       |                                       | yes             |
| `delete`     | `DELETE` | `/{id}`       | takes no body                         | yes             |
| `patch`      | `PATCH`  | `/{id}`       |                                       | no              |
| `count`      | `GET`    | `/count`      |                                       | no              |
| `createMany` | `POST`   | `/bulk`       | a list of records                     | no              |
| `deleteMany` | `DELETE` | `/bulk`       | takes a body                          | no              |
| `getMany`    | `GET`    | `(none)`      | shares method and path with `getAll`  | no              |
| `exists`     | `GET`    | `/{id}`       | shares method and path with `getById` | no              |
| `findFirst`  | `GET`    | `(none)`      | shares method and path with `getAll`  | no              |
| `getBy`      | `GET`    | `(none)`      | shares method and path with `getAll`  | no              |

<!-- builtins:end -->

Several builtins share one method and path. An OpenAPI path item holds one operation per method, so a contract can map **at most one** of `getAll`, `getMany`, `findFirst` and `getBy` to `GET` on the collection path, and one of `getById` and `exists` to `GET` on `/{id}`. Use `x-apixa.name` for the others.
