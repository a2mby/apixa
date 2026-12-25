# v3.9.0 — Scope

## In scope

| Batch | Findings                                               | Work                                                                                                                       |
| ----- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| 1     | F-008, F-009, F-010, F-014, F-020, F-043, F-056        | `safeToRetry`, `safeToReplay`, `auth`, pagination strategy inference, `getBy` template form, `readOnly`, provider identity |
| 1     | F-038, F-039                                           | `maxResponseSize` and `responseAccept` at every scope, `RESPONSE_TOO_LARGE` as an error code                               |
| 2     | F-001, F-002, F-024, F-027                             | `response: false`, `schema.error` at every scope, non-JSON operations, `transforms.request: { query, body }`               |
| 2     | F-007, F-012, F-015, F-017, F-022, F-031, F-042, F-063 | `signature: "declared"`, `list`, `select`, `schema.query: "infer"`, `schema.input`, `schema.item`, pagination `extras`     |
| 2     | F-018, F-019, F-021, F-025, F-032, F-033, F-034, F-064 | `request.envelope`, literal colon, `bulk`, `notModified`, `retry.delayFrom`, `credentials`, `exists.falseOn`               |
| 3     | F-035, F-046, F-048                                    | `sensitive`, `params` in the `query` shorthand, `prefetchResourceQuery` with `throwOnError`                                |
| 4     | C8, C11, C12                                           | `apixa/contract` with `verifyContract`, `apixa/lite` and its plugins, `apixa doctor`                                       |
| 4     | Recipes                                                | Cookies and CSRF, idempotency, sparse fields                                                                               |

The prompt that opened this milestone ended before its list for Batch 4, so Batch 4 is the rest of Tier 2 in ADR 014.

## Out of scope

| Area                                            | Reason                      |
| ----------------------------------------------- | --------------------------- |
| Every Tier 3 item and the `edition` option (R3) | Approved, its own milestone |
| R-5                                             | Proposed only               |
| Publishing, tagging, a version bump             | Waits for v4 and its audit  |
