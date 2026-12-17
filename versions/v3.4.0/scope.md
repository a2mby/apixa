# v3.4.0 — Scope

## In scope

| Area                 | Work                                                                                                                                                                                                                              | Plan step |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| The gate script      | `scripts/verify-interop.mjs` and `scripts/interop/` (pinned requirements, corpus clients, overlays, the YAML loader comparison). `pnpm verify:interop` runs it; `pnpm verify` does not.                                           | 1         |
| Validators           | The official OpenAPI 3.1 validator (`openapi-spec-validator`) and Redocly accept every document, with and without `x-apixa`; both reject a negative control for the stated reason.                                                | 1         |
| YAML loaders         | PyYAML (YAML 1.1), `ruamel.yaml` (YAML 1.2), Apixa's strict loader and the JSON twin give the same data, compared without coercion.                                                                                               | 1         |
| Extensions, dialects | A vendor extension and both dialect identifiers pass through the validator, Redocly, `openapi-typescript`, a Redocly bundle and a `ruamel.yaml` round trip. Apixa's own reader is checked too, and its two known gaps are pinned. | 1         |
| Generators           | OpenAPI Generator (pinned JAR) through Apixa's own `external` command: Python client, PHP client, PHP Laravel server, on an exported document and on the store example; compile, import, `php -l`, every operation present.       | 1         |
| Exporter YAML        | One small fix the gate found: YAML output quotes the strings a YAML 1.1 reader would read as another type (`yes`, `no`, `on`, `014`, a date).                                                                                     | 2         |
| CI                   | `.github/workflows/interop.yml`: pull request (contract paths), push to `main`, weekly, manual; Node 24, Python 3.12, Java 21, PHP 8.3.                                                                                           | 3         |
| Documentation        | The Phase 3 plan row for G-4, the interoperability page, the roadmap, the story and the version pointers.                                                                                                                         | 4         |

## Out of scope

| Area                                                                  | Reason                                                                                                                         |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Making Apixa's reader accept vendor extensions and both dialect ids   | GAP-19 and GAP-21 change which contracts Apixa accepts and move spike pins. A separate outcome; the gate pins them until then. |
| Working around a limit of a third-party generator                     | `php-laravel` cannot read a status range such as `2XX`. It is pinned and documented; Apixa does not patch OpenAPI Generator.   |
| Other languages (Go, Rust), a public `generate` or `external` command | Not part of M1 (ADR 010) and D3 is proposed.                                                                                   |
| G-5, D3, Q-8, Q-9, Q-10                                               | Proposed; the owner decides first.                                                                                             |
| Any change to Core, any new runtime dependency of `apixa`             | None.                                                                                                                          |
| Publishing, tagging, a version bump                                   | Release is the owner's act.                                                                                                    |
