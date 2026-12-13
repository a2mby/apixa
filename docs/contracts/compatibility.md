# Versioning and compatibility

> **Status: unimplemented specification (Apixa v4, M1 Phase 2).** Nothing here is implemented in the published package. The evidence is the unpublished [Phase 1 spike](../../tests/contract-spike/README.md). Rule tags are explained in [file-format.md](./file-format.md); every rule is in [traceability.md](./traceability.md).

A contract carries **three independent version numbers**. They answer different questions and move on different schedules. Do not confuse the version of the API with the version of the format.

| Field             | Question it answers                                             | Moves when                                                            | Format                                     |
| ----------------- | --------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------ |
| `openapi`         | Which OpenAPI specification is this written in?                 | The author moves to another OpenAPI release                           | `3.1.<patch>`                              |
| `info.version`    | Which version of **the API** does this describe?                | The described API changes                                             | free text; semantic versioning recommended |
| `x-apixa.profile` | Which version of **the Apixa profile** is this written against? | The Apixa profile gains or changes constructs; the author adopts them | `MAJOR.MINOR.PATCH`                        |

- **VER-1** `D` The three fields are independent. No field carries another's meaning, and no redundant version field exists ([ADR 009, decision 9](../decisions/009-universal-api-contracts.md)). `info.version` MUST NOT be used to carry the profile version, and the profile version MUST NOT be used to number the API.

## 1. The profile version

The initial profile is `1.0.0`. It is the version of **this specification** ([specification-v1.md](./specification-v1.md)). The profile is _the set of documents that are accepted and what they mean_.

### 1.1 What a MAJOR, MINOR and PATCH change is

- **VER-2** `D` A **MAJOR** change is any change that can make a document that a reader of the previous major accepted be **rejected** or **mean something different**: removing or renaming a construct, tightening a rule, turning a warning into an error, changing how a construct maps to Core, executing something that was only metadata, changing the canonical form, or changing the schema dialect.
- **VER-3** `D` A **MINOR** change is **additive**: a new optional construct, a construct that was rejected becoming supported, a new status or media type, a new diagnostic code for a new construct, or a new warning (warnings never block). Every document valid under `1.m` stays valid, with the same meaning, under `1.n` for `n ≥ m`.
- **VER-4** `D` A **PATCH** change changes no accepted document and no meaning: wording, examples, clarifications, a corrected typo in a diagnostic message. Adding or fixing a test is not a profile change.
- **VER-5** `D` **Bringing a reader into line with the published text is not a profile change.** Phase 1 accepts documents that this specification rejects (the rules tagged `F` in [traceability.md](./traceability.md)); a later reader that rejects them is _conforming_, not a MAJOR change, because the specification already said so. Authors who relied on the spike's leniency must fix their contracts.

### 1.2 What a reader does

- **VER-6** `E` A reader that implements major version 1 MUST accept `x-apixa.profile` values `1.x.y` and MUST reject every other value with `APX073`: `2.0.0`, `1`, `1.0`, `v1.0.0`, `1.0.0-rc.1`, a number, an array, `null`. A future profile MAJOR is therefore **never** read under old rules.
- **VER-7** `T` A reader accepts any `1.x.y`, including a minor version newer than the one it implements (the Phase 1 test accepts `1.4.12`).
- **VER-8** `E` **Forward compatibility is fail-closed.** A reader MUST reject, not ignore, a construct it does not know: the profile is a _closed world_ (`APX004`). A `1.3.0` document that uses a construct added in `1.3` is therefore rejected by a `1.0` reader with a diagnostic, never half-understood.
- **VER-9** `F` When a reader reports `APX004` or another rejection and the document declares a `profile` newer than the reader implements, the diagnostic SHOULD say so ("this document declares profile 1.3.0; this reader implements 1.0"). (Phase 1 does not.)
- **VER-10** `D` **Backward compatibility** is the MINOR rule: a reader that implements `1.n` accepts every document valid under any `1.m`, `m ≤ n`, and gives it the same meaning.
- **VER-11** `D` A document SHOULD declare the **lowest** profile version that contains every construct it uses, so that it stays readable by the widest set of readers. Adopting a newer construct is the moment to raise `profile`.
- **VER-12** `T` `x-apixa.profile` is the Apixa profile only. `openapi` is not an Apixa version: `3.1.0` and `3.1.2` are read identically.

### 1.3 Reserved inert metadata

- **VER-13** `D` Under a resource, the names `envelope` and `pagination` are **reserved as inert metadata for the whole 1.x line** ([specification-v1.md, 9.4 and 9.5](./specification-v1.md#94-envelope-metadata)). A `1.x` reader MUST NOT start to execute them. Making unwrapping or pagination **executable** would change the behavior of every existing contract that already declares them, which by **VER-2** is a MAJOR change. It will therefore ship either under **new field names** (a MINOR) or in profile `2.0.0`. Phase 3 SHOULD NOT wire either to Core (owner decision **O-3**).

### 1.4 Deprecation

- **VER-14** `D` A construct is deprecated in a MINOR release: it keeps working and a **warning** is reported. It MAY be removed in the next MAJOR release, never in a MINOR or PATCH. At least one MINOR release carries the warning before the MAJOR removes it.
- **VER-15** `D` A deprecated construct is documented with the version that deprecated it and its replacement. The `deprecated: true` flag on an _operation_ or a _schema_ in a contract is about the API, not about the profile.
- **VER-16** `T` Diagnostic codes are stable and are **never reused** for another meaning. A code may be retired but not recycled. A test requires the README of the spike to list every code of the profile ([diagnostics.md](./diagnostics.md)).

## 2. OpenAPI versions

- **VER-17** `E` The profile accepts OpenAPI **3.1.x**, any patch (`3.1.0`, `3.1.1`, `3.1.2`, ...) (`APX001`). Patch releases of an OpenAPI minor are clarifications, so they are read identically.
- **VER-18** `E` OpenAPI **3.0.x** is rejected (`APX001`): its Schema Object is an older, differently defined JSON Schema subset (`nullable`, a boolean `exclusiveMinimum`) that this profile cannot read as 2020-12.
- **VER-19** `E` OpenAPI **3.2.x** is rejected (`APX001`) and its new constructs are also rejected structurally (`QUERY`, `additionalOperations`, `$self`, `itemSchema`, `oauth2MetadataUrl` and tag hierarchy: `APX004`; `in: querystring`: `APX030`). The 3.2 device-authorization OAuth flow is covered by **SEC-4** (`F`: Phase 1 does not check flow names). **A 3.2 document is never accepted silently.**
- **VER-20** `D` Why: the Phase 1 experiment fed a 3.2.0 document to `openapi-typescript` 7.13.0, which accepted it and **silently omitted** a `QUERY` operation, an `additionalOperations` entry and an `in: querystring` parameter. A silently lossy toolchain is exactly what this profile exists to prevent, Core has no `QUERY` method, and moving a document restricted to 3.1 constructs to 3.2 only changes the version string, so waiting is cheap.
- **VER-21** `D` Admitting `3.2.x` later is a **MINOR** change if every 3.1 construct keeps its meaning and the new constructs are either supported or still rejected; it is a MAJOR change otherwise. Before it happens, the following must be investigated: official 3.2 document validation, Redocly and other-language generators' 3.2 support, and whether Apixa wants any 3.2-only construct. The OpenAPI specification reserves the right to make low-impact incompatible changes in minor releases, which is a further reason to pin to `3.1.x`.
- **VER-22** `D` The profile is a **restricted** subset of OpenAPI 3.1, not a claim of full OpenAPI compatibility. A valid OpenAPI 3.1 document is not necessarily a valid Apixa contract (no `x-apixa`, an unsupported media type, a `readOnly` property); every Apixa contract is designed to be a valid OpenAPI 3.1 document ([interoperability.md](./interoperability.md)).

### JSON Schema dialect

- **VER-23** `D` The schema dialect is part of the profile ([schema-reference.md](./schema-reference.md#1-dialect)). Admitting another dialect, or a new keyword, is a MINOR change when it only adds; changing the meaning of an accepted keyword is a MAJOR change. JSON Schema 2020-12 is the dialect of OpenAPI 3.1 and of OpenAPI 3.2.

## 3. Evolving the contract file

- **VER-24** `D` The canonical form and its digest ([file-format.md](./file-format.md#5-canonical-json)) identify a **contract revision**. Two files with the same digest are the same contract. A change to `info.version` changes the digest; a change of whitespace, key order or comments does not.
- **VER-25** `D` Upgrading a contract to a newer profile is an edit of `x-apixa.profile` plus the adoption of new constructs. A tool SHOULD offer to check a document against a newer profile without rewriting it.

## 4. Evolving the API

`info.version` is the version of the API, and a contract is a promise to clients. Generated Apixa clients **validate responses at run time** against the contract, so some server changes that are harmless to a tolerant client break an Apixa client. This table is guidance (`D`), not a rule of the format.

| Change to the API                                                                                                | Breaks an existing generated client? | Why                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Add an operation                                                                                                 | No                                   |                                                                                                                                                |
| Remove an operation, or change its method or path                                                                | **Yes**                              |                                                                                                                                                |
| Rename an `operationId`                                                                                          | **Yes for TypeScript callers**       | The Core operation name is `builtin`, else `name`, else `operationId` (**OPS-13**). Pin it with `x-apixa.name` once published (**NAM-5**)      |
| Add an optional request property or an optional query parameter                                                  | No                                   |                                                                                                                                                |
| Add a **required** request property or query parameter                                                           | **Yes**                              | Existing calls no longer validate                                                                                                              |
| Add a property to a **closed** response schema (`additionalProperties: false` or `unevaluatedProperties: false`) | **Yes**                              | The old validator rejects the unknown property. Keep response schemas **open** if the server will evolve                                       |
| Add a property to an open response schema                                                                        | No                                   | The old validator ignores it                                                                                                                   |
| Add a value to a response `enum`                                                                                 | **Yes**                              | The old validator rejects the unknown value                                                                                                    |
| Add a value to a request `enum`                                                                                  | No                                   |                                                                                                                                                |
| Make a response field nullable, or relax a response constraint                                                   | **Yes**                              | The old validator rejects the new values                                                                                                       |
| Tighten a response constraint                                                                                    | No                                   | The server promises more                                                                                                                       |
| Add a new **error body shape** to a resource                                                                     | **Yes**                              | Core validates every error body of a resource against one union (**RSP-9**); an undeclared body becomes a `SchemaValidationError` (**RSP-11**) |
| Add a security requirement or a scope                                                                            | **Yes** (behavior)                   | Calls the client could make are now refused                                                                                                    |
| Mark an operation or schema `deprecated`                                                                         | No                                   | Documentation and sidecar only                                                                                                                 |

Recommended practice: a response schema SHOULD be open unless the server never adds properties; a request schema MAY be closed. Increment the **major** version of `info.version` for a breaking change, the **minor** for a compatible addition and the **patch** for a documentation or constraint-only fix, and publish the new contract revision before the new server behavior.
