# 011 — Per-status error schemas

Status: **accepted at its proposed values** (the owner merged the pull request; D-1 to D-5 were not answered one by one, so
they stand as proposed, with D-4 resolved to allow `3XX` and exact `3xx` keys). **Implemented** in
[#186](https://github.com/a2mby/apixa/issues/186). Design ADR for issue
[#178](https://github.com/a2mby/apixa/issues/178), the first Core prerequisite of
[ADR 010](./010-two-way-openapi-contracts.md) (Q-5, answered there: add per-status error schemas, as a Core change that
comes first). Part of milestone [v3.1.0](../../versions/v3.1.0/). It must stay **additive**: the owner capped the milestone
at `3.1.0`, so a design that cannot be additive stops and asks.

> **Changed on 2026-12-27 ([#237](https://github.com/a2mby/apixa/issues/237)):** a body that fails `schema.error` is no longer a `SchemaValidationError` with phase `error`. It is the `HttpError` of the response, with the issues in `bodyIssues` ([ADR 014](./014-consistency-redesign-proposal.md), F-006).

## Context

### What Core does today

Read from `packages/core/src/api/resource-client.ts` (resolution) and `packages/core/src/request/pipeline.ts` (use):

- `schema.error` is **one** Standard Schema validator. It can sit on a resource (`ResourceSchema.error`) or an operation
  (`OperationSchema.error`). An operation's validator replaces the resource's. `schema.error: false` on an operation turns an
  inherited one off.
- It is applied to **every** non-2xx response of the operation, whatever the status (`op.errorSchema` is checked after the
  2xx and `allow404` early returns). It runs only when the response type is `json` or `auto`; a resolved error schema on
  an operation with another `responseType` is a construction-time `ConfigError`.
- A match replaces the error's `data` with the validator's output, and the call still fails with an `HttpError`. A mismatch
  becomes a `SchemaValidationError` with `phase: "error"`, the HTTP `status`, the original body and the response. It is not
  retried (`docs/guides/features/schemas.md`).
- Core does not appear to infer a type for `HttpError.data` from `schema.error`: `types/inference.ts` has no error-output
  typing, and the guide describes runtime validation only. (`docs/context.md` says `schema.error` "types HTTP error bodies";
  that wording is looser than the code and should be corrected when this lands.) Not exhaustively verified for the React
  package.
- A mocked resource never exercises it: mock failures are `MockError` thrown by the mock engine
  (`packages/core/src/mock/execute.ts`), not HTTP responses with a body. Read from the code; not run as a probe.

### Why it must change

OpenAPI describes errors per status (`400`, `404`, `4XX`, `default`). The contract specification therefore has to collapse
them into one union validated against every non-2xx body (RSP-9, marked superseded by ADR 010): a `422` body shaped like a
`404` body is accepted. A generated client cannot be exact until Core can hold one validator per status.

## Decision (proposed)

### 1. Shape

`schema.error` accepts **a validator, a status map, or `false`**:

```ts
schema: { error: Problem }                          // unchanged: every non-2xx status
schema: { error: { 404: NotFound, 422: Invalid, "5XX": ServerError, default: Problem } }
schema: { error: false }                            // unchanged: off
```

- A validator is told apart from a map by `isStandardSchema`, which already accepts objects **and functions** (an ArkType
  type is callable), so the existing configuration keeps its meaning.
- A validator alone means "every non-2xx status": exactly the `default` entry of a map. No existing configuration changes.
- Map keys are an exact status (`404`, also written `"404"`), a range (`"3XX"`, `"4XX"`, `"5XX"`) or `default`. A value is a
  validator or `false` (that status is not validated).
- Keys are checked when the client is constructed: an unknown key, or a `1xx` or `2xx` status (success is `schema.response`,
  one per operation, RSP-3), is a `ConfigError`. Which of `3XX` and an exact `3xx` status to allow is open (D-4).

### 2. Which entry wins

For a response status, Core uses the **first** match in this order: the exact status, then its range, then `default`. It
never combines entries (no union), so the validator for `404` is the only one that sees a `404` body.

### 3. Resource and operation levels

- An operation **validator** replaces the whole resource configuration, as today.
- An operation **map** is merged over the resource's by key: the operation's key wins, the resource's other keys stay, and
  a key set to `false` turns that status off. A resource validator alone acts as the resource's `default` underneath.
- `schema.error: false` on an operation still turns every inherited entry off.

Whether a map should instead replace the resource configuration wholesale is open (D-2).

### 4. A status with no entry

Proposed: **no validation.** The call fails with a plain `HttpError` carrying the raw body, as it does today when no error
schema is configured. This keeps adoption additive, and OpenAPI itself treats an unlisted status as undescribed. The
contract generator can still ask for strictness by emitting a `default`. The alternative (a `SchemaValidationError`, which is
what ADR 009 decision 6 says for an undeclared error body of the old single union) is open (D-1).

### 5. What stays exactly as it is

- A match replaces `error.data` with the validator's output; the error stays an `HttpError`.
- A mismatch is `SchemaValidationError`, `phase: "error"`, with the status, original body and response, and is not retried.
- JSON-only: a resolved entry on a non-JSON operation is a construction-time `ConfigError` (the consistency proposal,
  ADR 014 Tier 2, would turn that into "ignored"; whichever is approved applies to every entry of a map).
- `allow404`, the 2xx path, mock behavior and the success-side schemas are untouched.

### 6. Typing

This ADR changes **runtime resolution and the accepted configuration type**, not the inferred type of `HttpError.data`. Giving
`data` a union of the entries' outputs would help generated clients, but it is a larger type change; it is a decision for
the owner (D-3), not assumed here.

### 7. Interaction with the consistency proposal

ADR 014 (the field-test proposal) builds its error-family changes **on top of** this design: "retry by HTTP status" (so a
mismatched `5xx` body is retried) and an `HttpError` that carries `bodyIssues`. This ADR does **not** change retry or the
error class. If the owner approves them, they are written against this resolution order; the status match is the same code.

### 8. How the contract uses it (after approval)

The exporter maps each entry to an OpenAPI response (`404` to `404`, `"4XX"` to `4XX`, `default` to `default`). The generator
emits a map from a contract's `responses`. The replacement for RSP-9 is written (RSP-9 to RSP-12 and GAP-23 in `docs/contracts/`): one map per operation, an undeclared status is a plain `HttpError` (the owner chose this on 2026-12-16), and `default` is declared only by the contract.

## Consequences

- Additive. Every existing `defineApi()` configuration keeps its behavior; only the accepted type of `schema.error` widens.
- A map adds resolution work per failed response (a lookup, one validator run), not per request.
- A contract's error bodies can be exact per status. Nothing here makes an undeclared status an error unless D-1 says so.
- If the owner chooses D-3, the error type of every operation changes and the work is larger than a configuration change.

## Open questions for the owner

- **D-1.** A status with no entry and no `default`: plain `HttpError` (proposed) or `SchemaValidationError`?
- **D-2.** An operation map: merged over the resource's by key (proposed) or replacing it?
- **D-3.** Infer a typed `HttpError.data` from the entries now, or leave typing out of this change (proposed)?
- **D-4.** Allow `3XX` and exact `3xx` keys (a redirect Core does not follow reaches the error path), or only `4xx` and `5xx`?
- **D-5.** Write numeric status keys as numbers (`404`), as strings (`"404"`), or both (proposed: both; object keys are strings
  at runtime and the types accept either).

## Stage 2 (after approval): files and tests

Touches, to be confirmed by the approved ADR: `packages/core/src/types/standard-schema.ts` (the accepted type),
`packages/core/src/api/resource-client.ts` (resolution and the key checks), `packages/core/src/request/pipeline.ts`
(choose the entry), `packages/core/src/types/inference.ts` (the configuration check), `docs/guides/features/schemas.md`,
`docs/conventions.md`, `docs/context.md` (the "types HTTP error bodies" wording), and the specification (RSP-9 replacement).

Tests (fake `Transport`): exact status beats range beats `default`; a status with no entry follows D-1; a `false` entry skips
validation; operation map merged over a resource map and over a resource validator; an operation validator replacing a map;
`false` turning everything off; an invalid key is a `ConfigError`; a single validator behaves exactly as before (the existing
`tests/core/settings.test.ts` case passes unedited); a mismatch is `SchemaValidationError` with the right `status`; a
non-JSON operation still throws at construction.
