# v4.0.0 — Scope

## In scope

| Batch | Work                                                                                                     |
| ----- | -------------------------------------------------------------------------------------------------------- |
| 1     | Audit of the seven batches of v3.10.0, with new tests where a claim had none                             |
| 2     | Bundle size: shared code in Core, React and Mocking, and the original budgets restored                   |
| 3     | Contract: export of real definitions, generated names, and generated servers that run                    |
| 4     | Edition, bodies replaced by middleware, the six reserved names, ADR 013, Q-8, Q-10 and R-5: the evidence |
| 5     | Documents that match the code                                                                            |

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
validates, generates and compiles in both editions. The other 11 stop at one of the limits above: a parameter in a resource path (5),
a string without a maximum length (4, one of them also has such a path), one path template used twice (1), TypeScript syntax that Node
does not strip (1) and `defineApis()` (1).

## Out of scope

Publishing, tagging, a version bump and a merge (owner). OpenAPI 3.2 (owner: v4 stays on 3.1). A second engine for `apixa/lite`.
