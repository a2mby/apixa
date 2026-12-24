# v3.9.0 — Implementation plan

One branch, one pull request ([#231](https://github.com/a2mby/apixa/issues/231)), one commit per group. A group is checked when its
code, types, tests and documentation are committed.

## Groups

1. [x] **Retry, auth, limits, reads.** F-002 (limits), F-008, F-009, F-010, F-014, F-020, F-038, F-039, F-043.
       `api/auth.ts`, `api/validate.ts`, `api/resource-client.ts`, `request/pipeline.ts`, `types/`.
2. [x] **React identity.** F-035, F-046, F-048, F-056, and hooks for a read-only `POST`. `packages/react/src/`.
3. [x] **Schemas and calls.** F-001, F-002 (`schema.error`), F-007, F-012, F-015, F-017, F-022, F-024, F-027, F-031, F-042, F-063.
4. [x] **Wire format.** F-018, F-019, F-021, F-025, F-032, F-033, F-034, F-064.
5. [x] **Contract.** `apixa export` and the generated import for the new options; `apixa/contract` with `verifyContract`.
6. [x] **Tooling and size.** `apixa doctor`, `apixa/lite` and its plugins.
7. [x] **Documentation.** Recipes, public API, roadmap, story, changelog, pointers.

## Behaviour changes for an existing client

| Change                                                                                            | Finding |
| ------------------------------------------------------------------------------------------------- | ------- |
| `retry()` after a `401` works for `POST` and `PATCH`                                              | F-008   |
| An oversized response has `error.code` `RESPONSE_TOO_LARGE`, not `VALIDATION`                     | F-039   |
| `getBy("/path/:x", value)` throws `ConfigError`                                                   | F-020   |
| `schema.error` on an operation that does not read JSON is ignored, not a `ConfigError`            | F-024   |
| `apixa generate` keeps a colon in a contract path literal                                         | F-021   |
| The development warning for an operation named like a builtin also offers `signature: "declared"` | F-007   |
| A `paginationConfig` with a widened `strategy` does not compile                                   | F-014   |
