# v3.1.0 — Scope

## In scope

| Area                         | Work                                                                                                                                                                                                                                                                                                                   | Issue                                             |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Record and kickoff           | Record ADR 010 and its pointers, open this version folder, and record the Valibot and ArkType export probe as an addendum to ADR 010.                                                                                                                                                                                  | [#176](https://github.com/a2mby/apixa/issues/176) |
| Specification revision       | Revise FMT-1 and FMT-2 for plain `.yaml`; mark SCH-20, `APX081` and RSP-9 superseded by ADR 010 with their replacement text pending the designs they depend on. Documentation only; the Phase 1 spike is not edited.                                                                                                   | [#177](https://github.com/a2mby/apixa/issues/177) |
| Per-status error schemas     | Design ADR first, then an additive Core implementation (Q-5).                                                                                                                                                                                                                                                          | [#178](https://github.com/a2mby/apixa/issues/178) |
| Core API description         | Design ADR first, then an additive Core implementation that returns a built client's definition as data.                                                                                                                                                                                                               | [#179](https://github.com/a2mby/apixa/issues/179) |
| All-errors validation option | Design ADR first (it amends ADR 009 decision 4), then an implementation only if the owner approves one (Q-7). Core already reports every issue a validator returns, capped at 20 in `SchemaValidationError`; ADR 013 proposes that the opt-in belongs to the generated validators, so a Core change may not be needed. | [#180](https://github.com/a2mby/apixa/issues/180) |

An implementation step starts only after its design ADR is approved by the owner.

## Pending owner confirmation (not In)

| Item                                                                                                                                                                    | Why it is not In                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| PRE-1 to PRE-3: [#171](https://github.com/a2mby/apixa/issues/171), [#172](https://github.com/a2mby/apixa/issues/172), [#173](https://github.com/a2mby/apixa/issues/173) | ADR 010 proposes to fix PRE-1 and PRE-2 in Core and pin PRE-3 with tests (Q-9). The owner has not confirmed it. |

## Out of scope

| Area                                                       | Reason                                                                                                           |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| The `defineApi()` to OpenAPI exporter                      | Next step in ADR 010's sequence; needs the Core API description first.                                           |
| The contract loader, reader, generator and CLI             | Later steps in ADR 010's sequence (the Phase 3 plan, re-scoped).                                                 |
| The `packages/contract` workspace                          | Created with the first step that needs it (decision A5), not before.                                             |
| New public packages, subpaths or `bin` entries             | Public names are proposed by the implementer and approved by the owner at the entry-point work package (B1).     |
| Breaking Core changes                                      | The owner capped this milestone at `3.1.0` (decision A1); a design that is not additive stops and asks.          |
| Multipart and files in contracts (Q-8), OpenAPI 3.2 (Q-10) | Proposed for after the first release; not confirmed.                                                             |
| The structural-only machine-readable schema (O-6)          | Deferred and tracked: [#181](https://github.com/a2mby/apixa/issues/181).                                         |
| New runtime dependencies in Core                           | Ajv, a YAML parser and generator wrappers are optional peers at most, and never Core dependencies (decision B2). |
| Publishing to npm                                          | Release is the owner's act; this milestone does not publish.                                                     |
