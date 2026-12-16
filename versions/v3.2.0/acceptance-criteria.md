# v3.2.0 — Acceptance criteria

Only check a criterion when implementation and verification evidence exist.

## Package and constraints

- [x] `@apixa/contract` is private, unpublished, depends on Core, and nothing in Core, the facade or the published bundle imports it or loads `yaml`, Ajv, esbuild or `openapi-typescript`. (Evidence: `check:architecture` with the new package registered; `check:api` shows no new public entry.)
- [x] `check:architecture`, `check:api` and `verify:consumers` pass unchanged in meaning; `apixa`'s public exports and `bin` are unchanged. (Evidence: the three commands, run on this branch.)

## Import

- [x] The loader rejects the conformance vectors LV-1 to LV-20 with their diagnostic codes, and reads JSON and YAML to the same data. (`tests/contract/loader.test.ts`)
- [x] The canonical form matches the RFC 8785 vectors and the digests of the three examples. (`tests/contract/loader.test.ts`)
- [x] Every diagnostic of the reader carries a `pointer`. (`tests/contract/pointer.test.ts`)
- [ ] The three examples and the exported contract generate a module that type-checks against Core and runs against a fake `Transport`. Done for the store and edge fixtures and the round-trip contract (committed output, `pnpm typecheck`, runtime tests). The three specification examples generate without an error, but their output is not type-checked or run.
- [ ] Each rule moved from `F` to `E` has an enforcing test, its `GAP-n` pin is removed, and the traceability totals are updated. **Not done:** the package closes GAP-14, GAP-16, GAP-20 and GAP-23 in its own code and tests, but the spike's pins and the rule tags stay as they are until the reader reaches parity. GAP-1 to GAP-13, GAP-15, GAP-17 to GAP-19, GAP-21 and GAP-22 (name mangling, vendor extensions, the dialect identifiers, value types) are open.

## Export and round trip

- [x] `defineApi()` plus an overlay exports an OpenAPI 3.1 document that passes the importer's profile. (`tests/contract/export.test.ts`, `roundtrip.test.ts`)
- [x] The round trip (export, import, generate, `tsc`) gives a client type-equal to the original for the supported subset, and the same outcome on a fake `Transport` for 15 scenarios. (`tests/contract/roundtrip.test.ts`, `roundtrip/types.ts`)
- [x] A TypeScript-only resource, a wire-hazard flag, a function operation, `readOnly` / `writeOnly`, a paginated operation, a non-JSON response, a resource with file fields, a non-default query array format with an array parameter, and a schema the exporter cannot represent are each reported, never exported silently. (`tests/contract/export.test.ts`; every field of the `describeApi()` description is either exported or reported.)

## Command layer

- [x] `validate`, `export`, `generate` and the external generator wrapper work as functions with an injectable executor and exit codes. (`tests/contract/cli.test.ts`)

## Compatibility and documentation

- [x] No Core change; the existing suite passes without edits to assert old behavior. (Full `vitest run`.)
- [x] The contract specification, `docs/context.md`, `docs/roadmap.md`, `docs/story.md` and the version index describe what is implemented and what is not.

## Not claimed by this milestone

Gate G-4 (interoperability with the official OpenAPI validator and Redocly, YAML 1.1 loader), the PHP/Laravel and
Python generators (the wrapper pins the version with `openapi-generator-cli version-manager set` and builds the documented
command line, tested with a fake executor; OpenAPI Generator itself is not run, so the pin and the command line are not
verified against the real tool), gate G-5 (Core security prerequisites), the public API, name mangling (NAM-4, NAM-6, NAM-7), the
`readOnly` / `writeOnly` views, the `allErrors` generation setting (ADR 013 D-1 to D-4 are not decided, so the
generator is first-error only), importing a generated client's schemas back (its validators are compiled code), and the
release candidate. The generated files import `@apixa/core`, which is private: a consumer of the published `apixa` package
cannot use them until the entry points (WP-7) exist.
