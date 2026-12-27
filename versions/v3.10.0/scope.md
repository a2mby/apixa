# v3.10.0 — Scope

## In scope

| Batch | Work                                                                                                                                      |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | ADR 014 R3: the eight Tier 3 items (F-004, F-005, F-006, F-011, F-028, F-053, F-055, F-062) and the Tier 3 half of F-038, F-054 and F-058 |
| 2     | Review of R2: compatibility, retry safety, identity isolation                                                                             |
| 3     | Bundle size and runtime cost                                                                                                              |
| 4     | Contract: request and response views (ADR 010, Q-6), and an exporter that names what it leaves out                                        |
| 5     | Audit of Core, React, Mocking, Validation, Contract and the command line                                                                  |
| 6     | Second pass: audit of batches 1 to 5, bundle size, export of real definitions, generated servers that run                                 |
| 7     | Third pass: the defaults of batch 1 for every client, without `edition`                                                                   |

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

## Known limits that stay

| Limit                                                                                   | Why                                                                      |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| A resource path with a parameter (`/posts/:postId/comments`) cannot be exported         | Profile rule XA-7 forbids it (`APX071`). Changing it is a profile change |
| Multipart and file bodies in a contract (Q-8)                                           | Proposed only (`APX315`)                                                 |
| `defineApis()` and paginated lists in `apixa export`                                    | Not in the profile. The command says so                                  |
| A `pattern` or `format` without `maxLength`                                             | `APX084`, on purpose (ReDoS). Add `.max()`                               |
| A schema or property named `valueOf`, `hasOwnProperty` or another member of all objects | `openapi-typescript` fails on it. `APX202` names the tool                |
| Generated servers need the manual steps that the command prints                         | Defects of OpenAPI Generator 7.28.0                                      |
| The generated Laravel server does not run in CI                                         | It was run by hand only. CI checks its syntax                            |
| Running `generate` on TypeScript 6 or 7                                                 | `openapi-typescript` 7 needs TypeScript 5                                |

No field-test system exports whole. With the refused operations skipped in the overlay (22 of 79), 9 of the 20 export, and each result
validates, generates and compiles . The other 11 stop at one of the limits above: a parameter in a resource path (5),
a string without a maximum length (4, one of them also has such a path), one path template used twice (1), TypeScript syntax that Node
does not strip (1) and `defineApis()` (1).

## Out of scope

| Area                                         | Reason                    |
| -------------------------------------------- | ------------------------- |
| A codemod for the changed defaults           | The changes need judgment |
| Publishing, tagging, a version bump, a merge | Owner                     |
