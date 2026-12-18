# v3.6.0 — Scope

The 15 Tier 1 items of [ADR 014](../../docs/decisions/014-consistency-redesign-proposal.md), grouped into five steps. Finding
ids (`F-nnn`) refer to the field test (`FINDINGS.jsonl`, kept outside the repository).

## In scope

| Step | Area                       | Items (ADR 014 section, finding)                                                                                                                                                                                                                                                              |
| ---- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Errors and retry (C1)      | Retry is decided from the HTTP status before any body validation (F-006, R-2). `advancedTransfer`, `transfer` and `cause` are defined only when set, and errors get a `toJSON()` that omits empties and secrets (F-065). `NetworkError` names `resource.operation` and the attempt, URL still redacted (F-036). |
| 2    | Development warnings       | A custom operation named like a builtin without `:id` in its path warns (F-007). Two resources using the same `queryKey` warn (F-054). `strict: false` is a named diagnostic through a `ConfigTypeError` (F-047).                                                                              |
| 3    | Types and validation       | `settings.middleware` is typed contextually in `defineApis` (F-044). `TransferObserver` returns `unknown` (F-029). A config type error names the offending key first (F-003). An omitted `query` validates as `{}` when `schema.query` has only optional fields (F-045).                       |
| 4    | Paths                      | `..` segments in definition paths are rejected at construction (F-060). Path parameter values are G-5 (#172) and are not this item.                                                                                                                                                            |
| 5    | Documentation and CI (C12) | A generated option-by-scope table with a test that fails when code and table differ. `conventions.md` fixes (Page/CursorPage/OffsetPage, Node floor, ParseError row, stale `context.md`; F-049 to F-052). A recipes page from the working field-test definitions. A size-limit check in CI.    |

Every step also turns the matching field-test probes into tests under `tests/` (R-4): the probe that reproduced the flaw is
the test that must now pass.

## Out of scope

| Area                                                                                        | Reason                                                              |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Tier 2 (options, `schema.item`, `readOnly` POST, `safeToRetry`, `auth`, `credentials`, bulk) | Proposed, ADR 014 R2.                                               |
| Tier 3 and the `edition` option                                                             | Proposed, ADR 014 R3 and R-3.                                       |
| `apixa/lite` and `apixa doctor`                                                             | Tier 2.                                                             |
| Path parameter dot segments, `__proto__` names                                               | G-5, issues #171 to #173, proposed (Q-9).                           |
| Anything that changes a default or a meaning for existing clients beyond the docs' promise  | Not additive within 3.x.                                            |
| Publishing, tagging, a version bump                                                         | Release is the owner's act.                                         |
