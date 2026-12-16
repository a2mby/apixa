# 012 — Core API description

Status: **accepted at its proposed values** (the owner merged the pull request; D-1 to D-5 were not answered one by one, so
they stand as proposed; D-1 accepts a client only, not a resource client). **Implemented** in
[#188](https://github.com/a2mby/apixa/issues/188). Design ADR for issue
[#179](https://github.com/a2mby/apixa/issues/179), the second Core prerequisite of
[ADR 010](./010-two-way-openapi-contracts.md). Part of milestone [v3.1.0](../../versions/v3.1.0/). It must stay **additive**
(the owner capped the milestone at `3.1.0`). The public name below is a **proposal for owner approval** (decision B1), not a
choice.

## Context

The exporter that ADR 010 puts next (`defineApi()` to OpenAPI) needs to read a built client's definition. It cannot:

- `defineApi()` returns a frozen client of functions. `inspectSettings(resource)` (`packages/core/src/api/settings.ts`) returns
  resolved **settings** (timeout, retry, response flags, serialization, middleware counts) from a `WeakMap` snapshot, not
  paths, operations or schemas.
- The pieces an exporter needs exist inside Core after construction (resolved operation, path, method, schemas) but nothing
  returns them.

Design backwards from what an OpenAPI operation requires. Each row says where Core can supply it:

| OpenAPI needs                                | Core source                                                                                                 | Available?                                       |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `servers`                                    | root `baseURL`                                                                                              | yes                                              |
| the path template                            | resource `path` + operation `path` (`:id`)                                                                  | yes (resolved)                                   |
| the HTTP method                              | builtin convention table, or the operation's `method` (a custom declarative operation without one is `GET`) | yes for declarative operations, **no** for `run` |
| operation identity                           | resource and operation names                                                                                | yes (the `operationId` format is the exporter's) |
| path-parameter names                         | the `:name` segments                                                                                        | yes                                              |
| path-parameter **types**                     | none (Core treats them as strings)                                                                          | **no**                                           |
| query parameters                             | one `schema.query` validator for the whole query                                                            | one schema; the exporter splits its properties   |
| request body schema                          | `schema.body`                                                                                               | only if declared (a Standard Schema object)      |
| success response schema                      | `schema.response`, or the resource entity schema applied by mode (item, items, nullable)                    | only if declared                                 |
| error schemas                                | `schema.error` (a map per status after [#178](https://github.com/a2mby/apixa/issues/178))                   | only if declared                                 |
| the success **status code**                  | none (Core accepts any 2xx)                                                                                 | **no**                                           |
| security schemes                             | none (a token is a header or middleware, which is code)                                                     | **no**                                           |
| `summary`, `description`, `deprecated`, tags | none                                                                                                        | **no**                                           |
| what the wire looks like                     | `response.unwrap` / `parse` / `transforms` reshape the body in user code                                    | a flag only (the exporter must refuse or warn)   |

Two consequences follow before any design:

- **A resource typed only by a TypeScript type has nothing to export.** `defineApi<AppApi>()` or `createResource<User>()`
  attach a TypeScript entity type, which is erased at runtime. Only a resource with a runtime schema (`schema.response` or
  per-operation schemas) can become JSON Schema.
- **The description cannot be fully serializable.** The exporter must call `~standard.jsonSchema` on the live Standard Schema
  objects, so the description has to carry those objects (opaque references). Converting them inside Core would pull export
  logic into Core, which the context document asks to keep small.

## Decision (proposed)

### 1. An accessor, proposed name `describeApi`

`describeApi(client)` returns a frozen description of a client built by `defineApi()`. It is exported beside `inspectSettings`
from `@apixa/core` and the `apixa` facade. `defineApis()` builds several clients, so each client is described on its own. The
name is a proposal (D-1).

### 2. How it is built

The same pattern as `inspectSettings`: a `WeakMap` keyed by the client, filled when the client is built from the resolved,
already validated definition. The description is computed once, on first use, and cached. Describing a client that Apixa did
not build is a `ConfigError`, as `inspectSettings` does. Nothing about how requests run changes.

### 3. What it contains

Plain data, resolved (after root, resource and operation inheritance), with `version: 1` for forward compatibility:

- **Root:** `baseURL`; the query array format.
- **Resource:** `name`, `path`, `idKey`; the entity schema reference (if any); the error schema reference or map (after #178);
  `mocked: boolean`; the names of `fileFields`.
- **Operation:** `name`; `builtin` (the builtin's name) or `custom`; `source`: `"declarative"` or `"function"`; `kind`
  (`read` or `write`); for a declarative operation the resolved `method`, full `path` template and `pathParams` names;
  `hasBody`; `responseType`; the schema references `body`, `query`, `response` and the resolved entity mode, so the exporter can
  tell an explicit result schema from the entity applied to a builtin; a `pagination` summary (the strategy name); the
  idempotency header name when idempotency is on.
- **Wire hazards, as flags only:** `response.unwrap`, `parse`, `validate` and key `transforms` (request and response) are
  reported as present or absent, never as functions. The contract describes the wire; Core reshapes it in user code, so an
  exporter has to refuse or warn when a flag is set.
- **Function operations** (`{ kind, run }`) appear with `source: "function"` and **no** method, path or schema. They are
  opaque: the exporter reports them, it never guesses.

### 4. What it never contains

The transport, token providers, middleware and hook functions, header **values**, mock data and mock handlers, `run`
functions, `parse` and `unwrap` functions, and any secret. Presence is reported only as the flags above.

### 5. What it does not know, and where that comes from instead

Success status code, path-parameter types, security schemes and descriptive metadata are **not** in Core and **not** added by
this ADR. Proposed: Core stays thin, and the exporter takes them from an explicit overlay object the caller passes to it
(keyed by resource and operation, plus API `info`, `security`), with no overlay meaning no such metadata. Without a status the
exporter says `"2XX"`, which OpenAPI allows and which is what Core accepts. Adding `summary`, `deprecated` or `status` fields to
operation definitions is the alternative (D-2).

### 6. Mock parity

A mocked and a live resource have the same description, with `mocked: true` on the first. No mock data is included.

### 7. Typing

The description type is not generic: it has no TypeScript entity types, which are erased. Schema references are typed as
`StandardSchemaV1`.

### 8. Relationship to the consistency proposal

ADR 014 (the field-test proposal, not on `main` yet) asks that the description expose **resolved semantics**: which schema is
the entity and which is the result. Section 3 does this (the entity mode is separate from `schema.response`).

## Consequences

- Additive: a new export and one new `WeakMap`; no existing behavior or type changes.
- **Export is limited to definitions that carry runtime schemas.** A TypeScript-only resource yields a diagnostic from the
  exporter, never a guessed schema (D-3).
- The exporter, not Core, owns every OpenAPI-specific decision (naming, `2XX`, splitting `schema.query`, overlay).
- A new public name is a support commitment. If the owner prefers it only through a subpath, the shape stays the same.
- The acceptance wording of issue #179 ("plain, serializable data") is corrected: **plain data plus opaque schema references**.

## Open questions for the owner

- **D-1.** The public name: `describeApi` (proposed), `inspectApi` (mirrors `inspectSettings`), or another. Also whether it
  may also accept a resource client, as `inspectSettings` does.
- **D-2.** Metadata (status, summary, description, `deprecated`, security): an exporter overlay (proposed), new optional
  operation fields in Core, or none in the first release.
- **D-3.** For a resource with no runtime schema: the exporter refuses with a diagnostic (proposed), or Core grows a way to
  declare an entity schema next to the type. The second is a larger design.
- **D-4.** Whether function operations (`run`) appear as opaque entries (proposed) or are left out of the description.
- **D-5.** Whether the wire-hazard flags (`unwrap`, `parse`, `transforms`) make an export an error (proposed: an error unless
  the overlay accepts it) or only a warning.

## Stage 2 (after approval): files and tests

Touches, to be confirmed by the approved ADR: `packages/core/src/api/describe.ts` (new), `packages/core/src/api/client.ts`
(register the snapshot), `packages/core/src/api/index.ts`, `packages/core/src/index.ts` and `src/index.ts` (the export),
`scripts/` public-API snapshot, `docs/conventions.md` and a guide.

Tests (fake `Transport`): a built-in and a custom declarative operation are described with method, path and schemas; inherited
settings are resolved once; a function operation is opaque; a schema reference is the same object the caller passed; the
description contains no function, transport, header value or mock data (walked recursively); wire-hazard flags are set for
`unwrap`, `parse` and `transforms`; a mocked resource matches a live one except `mocked`; a client not built by Apixa throws
`ConfigError`; the result is frozen and stable across calls.
