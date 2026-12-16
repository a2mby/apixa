# v3.2.0 — Acceptance criteria

Only check a criterion when implementation and verification evidence exist.

## Package and constraints

- [ ] `@apixa/contract` is private, unpublished, depends on Core, and nothing in Core, the facade or the published bundle imports it or loads `yaml`, Ajv, esbuild or `openapi-typescript`.
- [ ] `check:architecture`, `check:api` and `verify:consumers` pass unchanged in meaning; `apixa`'s public exports and `bin` are unchanged.

## Import

- [ ] The loader rejects the conformance vectors LV-1 to LV-20 with their diagnostic codes, and reads JSON and YAML to the same data.
- [ ] The canonical form matches the RFC 8785 vectors and the digests of the examples.
- [ ] Every diagnostic of the reader carries a `pointer`.
- [ ] The three examples and the exported contract generate a module that type-checks against Core and runs against a fake `Transport`.
- [ ] Each rule moved from `F` to `E` has an enforcing test, its `GAP-n` pin is removed, and the traceability totals are updated.

## Export and round trip

- [ ] `defineApi()` plus an overlay exports an OpenAPI 3.1 document that passes the importer's profile.
- [ ] The round trip (export, import, generate, `tsc`) gives a client type-equal to the original for the supported subset.
- [ ] A TypeScript-only resource, a wire-hazard flag, a function operation, `readOnly` / `writeOnly` and a schema the exporter cannot represent are each reported, never exported silently.

## Command layer

- [ ] `validate`, `export`, `generate` and the external generator wrapper work as functions with an injectable executor and exit codes.

## Compatibility and documentation

- [ ] No Core change; the existing suite passes without edits to assert old behavior.
- [ ] The contract specification, `docs/context.md`, `docs/roadmap.md`, `docs/story.md` and the version index describe what is implemented and what is not.

## Not claimed by this milestone

Gate G-4 (interoperability with the official OpenAPI validator and Redocly, YAML 1.1 loader), the PHP/Laravel and
Python generators, gate G-5 (Core security prerequisites), the public API and the release candidate.
