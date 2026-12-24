# v3.8.0 — Scope

## In scope

| Area          | Work                                                                                                                                                                                                                                                                                                           | Plan step |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| Security      | `idKey` of a contract, a resource or a mock refuses `__proto__`, `constructor`, `prototype` (GAP-6). No part of a contract makes `validate` or `generate` read a file or a URL: overridden path-level parameters are checked, `discriminator.mapping` is a local reference, and example data is never followed | 1         |
| Crashes       | A missing `responses` (GAP-3) and an untyped schema (GAP-15) are diagnostics of `validate`                                                                                                                                                                                                                     | 2         |
| Reader        | GAP-1, 2, 4, 5, 7, 8, 9, 10, 12, 13, 17, 18: value types, required fields, `$ref` siblings, OAuth flows, `envelope` and `pagination` values, a required profile, builtin bodies, nullable query parameters, unreferenced components, a hint for a newer profile                                                | 3         |
| Names         | GAP-22: deterministic mangling, collisions that name both originals, original names on the wire and in the sidecar                                                                                                                                                                                             | 4         |
| One path      | `validate` runs the reader and the planner that `generate` runs, with the same client name; it runs no generator tool. A failure of a generator tool is a diagnostic                                                                                                                                           | 4         |
| Gates         | G-1 (packed, TypeScript 5.5.4, 5.9.3, latest), G-2 (fake transport, Chromium under a CSP, Vercel Edge Runtime, workerd), G-3 (one enforcing test per gap), G-4 and G-5 re-run                                                                                                                                  | 5         |
| Documentation | The contract documents, the plan, the version pointers and the public API page say what is implemented, and the owner approved the public API and packaging (G-6)                                                                                                                                              | 6         |

## Out of scope

| Area                                                              | Reason                                                                                                                                         |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| R2 (Tier 2) and R3 (`edition`)                                    | Approved, their own milestones                                                                                                                 |
| ADR 013 all-errors mode                                           | D-1 to D-4 are not decided                                                                                                                     |
| `readOnly` and `writeOnly` views, files (Q-8), OpenAPI 3.2 (Q-10) | No approved design                                                                                                                             |
| Another type tool than `openapi-typescript`                       | WP-6 is deferred (owner, 2026-12-24): `generate` needs TypeScript 5. Both fallbacks of ADR 010 were tried and neither is a drop-in replacement |
| Removing the Phase 1 spike                                        | Evidence that other documents cite; the owner keeps it (2026-12-24)                                                                            |
| Publishing, tagging, a version bump                               | Release is the owner's act                                                                                                                     |
