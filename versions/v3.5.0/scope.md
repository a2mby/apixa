# v3.5.0 — Scope

## In scope

| Area          | Work                                                                                                                                                                                                                                                               | Plan step |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| Reader        | `inspectStructure` accepts a vendor extension at every extension location, records it, scans its value for execution-policy words, and still refuses it elsewhere, beside a `$ref`, inside `x-apixa`, and as `x-apixa-...`. `jsonSchemaDialect` is a document key. | 1         |
| Dialects      | Both identifiers in `jsonSchemaDialect` and in a root schema's `$schema`; every other value, and a `$schema` in a subschema, is `APX080`.                                                                                                                          | 1         |
| One view      | `splitContract` returns the contract without extensions and dialect identifiers (the view every later rule reads) and what it set aside, by pointer. The input is never changed.                                                                                   | 1         |
| Generator     | Types, validators and the plan read the view; the api module gains `contractExtensions` and `contractDialects` only when there is something to carry. Contracts without them generate byte-identical output.                                                       | 2         |
| Gate          | The G-4 expected failures become enforcing checks, and `generate` runs on a document with extensions and on each dialect, compared with the plain contract.                                                                                                        | 3         |
| Tests         | `tests/contract/extensions.test.ts`, driven by the location table of the specification.                                                                                                                                                                            | 3         |
| Documentation | Phase 3 plan, interoperability, public API, traceability note, roadmap, story, version pointers.                                                                                                                                                                   | 4         |

## Out of scope

| Area                                                              | Reason                                                                                                                           |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Exporting extensions from `defineApi()`                           | Core has nowhere to declare them; the exporter writes what Core knows plus the overlay.                                          |
| Changing the Phase 1 spike                                        | It stays as evidence until gate G-3 (A4); its pins still describe the spike. The production reader is a separate implementation. |
| Reading an extension, or letting one change generated behavior    | Forbidden by EXT-2.                                                                                                              |
| Moving rules from `F` to `E` in the traceability matrix           | The matrix describes the spike; a note says which gaps the package closes (as for GAP-14, 16, 20 and 23).                        |
| G-5, D3, Q-8, Q-9, Q-10                                           | Proposed; the owner decides first.                                                                                               |
| Core changes, a new runtime dependency, a version bump, a release | None.                                                                                                                            |
