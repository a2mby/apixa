# v3.2.0 — Scope

## In scope

| Area                         | Work                                                                                                                                                                                  | Plan step |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| Package                      | A private workspace package `packages/contract` (`@apixa/contract`) with its architecture rules, build and typecheck wiring. Not published, not re-exported by `apixa`.               | 1         |
| Strict loader (WP-1)         | Strict UTF-8, JSON with duplicate-member detection, YAML 1.2 core schema through the optional peer `yaml` with aliases, tags and merge keys refused, line and column diagnostics.     | 2         |
| Canonical form (WP-2)        | RFC 8785 serializer and SHA-256 digest, checked against the conformance vectors.                                                                                                      | 2         |
| Diagnostics (WP-3)           | `pointer` (RFC 6901) on every diagnostic, `path` kept as a display string, the `APX1xx` loader codes.                                                                                 | 2         |
| Profile reader (WP-4)        | The restricted OpenAPI 3.1 profile of the specification; the rules and gaps it closes are listed in the acceptance criteria.                                                          | 3         |
| Planner and generator (WP-5) | Name mangling, the per-status `schema.error` map, validators (Ajv standalone, secure profile), types (`openapi-typescript` behind one wrapper), and the emitted `defineApi()` module. | 4         |
| Exporter                     | `defineApi()` to an OpenAPI 3.1 document from `describeApi`, with an explicit overlay for metadata and diagnostics for what cannot be exported.                                       | 5         |
| Internal command layer       | `validate`, `export`, `generate` and a wrapper around external generators with an injectable executor. An internal function, not a `bin`.                                             | 6         |
| Round trip                   | Export, import, typecheck and run against a fake `Transport`, as a test that gates the milestone.                                                                                     | 7         |

## Out of scope

| Area                                                             | Reason                                                                                                         |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| A public export, subpath or `bin` in `apixa`                     | Public names are proposed here and approved by the owner (B1, WP-7).                                           |
| `readOnly` / `writeOnly` request and response views (SCH-20)     | No approved design; the exporter and reader refuse them with a diagnostic.                                     |
| Multipart and files (Q-8), OpenAPI 3.2 (Q-10), header parameters | Proposed for after the first release; rejected with a diagnostic.                                              |
| Core security prerequisites PRE-1 to PRE-3 (Q-9)                 | Not confirmed by the owner; the gate G-5 stays unmet and is stated as such.                                    |
| PHP/Laravel and Python generators                                | Wrapped through a pinned command line, never owned or bundled; running them needs tools this repository lacks. |
| The structural-only machine-readable schema (O-6)                | Deferred: [#181](https://github.com/a2mby/apixa/issues/181).                                                   |
| Core changes                                                     | None. Core keeps no YAML, Ajv or generator dependency.                                                         |
| Publishing to npm, the release candidate and the release         | Release is the owner's act.                                                                                    |
| Executing `envelope` or `pagination` metadata                    | They stay inert for the whole 1.x line (decision O-3).                                                         |
| `allErrors` generation setting (ADR 013)                         | ADR 013 D-1 to D-4 are not decided; generated validators are first-error only.                                 |
