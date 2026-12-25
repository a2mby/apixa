# v3.10.0 — Scope

## In scope

| Batch | Work                                                                                                                                                             |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | ADR 014 R3: `edition: "next"` with its eight Tier 3 items (F-004, F-005, F-006, F-011, F-028, F-053, F-055, F-062) and the Tier 3 half of F-038, F-054 and F-058 |
| 2     | Review of R2: compatibility, retry safety, identity isolation                                                                                                    |
| 3     | Bundle size and runtime cost                                                                                                                                     |
| 4     | Contract: request and response views (ADR 010, Q-6), and an exporter that names what it leaves out                                                               |
| 5     | Audit of Core, React, Mocking, Validation, Contract and the command line                                                                                         |

## Contract capabilities that stay open

| Capability                                         | State                                                                                         |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| All validation errors in generated validators      | Owner decision: [ADR 013](../../docs/decisions/013-all-validation-errors.md), D-1 to D-4      |
| Multipart and files (Q-8)                          | Proposed only. `apixa export` reports it (`APX315`)                                           |
| Structural machine-readable schema (O-6)           | Deferred                                                                                      |
| Header parameters other than `Idempotency-Key`     | Deferred: Core has no typed header option for one operation                                   |
| OpenAPI 3.2 (Q-10)                                 | Proposed only                                                                                 |
| Running `generate` on TypeScript 6 or 7 (WP-6)     | Deferred: `openapi-typescript` 7 needs TypeScript 5. The generated code compiles with 5 and 7 |
| `bulk`, presigned and advanced transfer operations | Not describable in the profile; the exporter says so (`APX317`, `APX318`)                     |

## Out of scope

| Area                                         | Reason                    |
| -------------------------------------------- | ------------------------- |
| `edition: "next"` as the default             | Owner decision for v4     |
| R-5 of ADR 014                               | Proposed only             |
| A codemod for the edition                    | The changes need judgment |
| Publishing, tagging, a version bump, a merge | Owner                     |
