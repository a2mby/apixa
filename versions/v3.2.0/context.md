# v3.2.0 — Context

Frozen milestone context. Living direction: [`docs/context.md`](../../docs/context.md). Decision record:
[ADR 010](../../docs/decisions/010-two-way-openapi-contracts.md); Core prerequisites shipped in
[v3.1.0](../v3.1.0/). Specification: [`docs/contracts/`](../../docs/contracts/README.md); plan:
[`docs/contracts/phase-3-plan.md`](../../docs/contracts/phase-3-plan.md).

## Goal

Make the contract work two-way and real, behind no public name yet:

- `defineApi()` exports a strict OpenAPI 3.1 document (through Standard JSON Schema and `describeApi`).
- An OpenAPI contract in a plain `.yaml` (or `.json`) file imports as a typed client: a strict loader, a profile
  reader, a planner and a generator that emits `defineApi()` glue, Ajv standalone validators and
  `openapi-typescript` types.
- An internal command layer (`validate`, `export`, `generate`, and a wrapper around external generators) runs
  both directions. The round trip is the gate: export, import and compare.

All of it lives in one private, unpublished workspace package, `@apixa/contract` (decision A5). Nothing is
added to `apixa`'s public exports and no `bin` exists: the owner approves public names later (B1), so this
release shape is reviewable code and tests, not yet a feature users can install.

## Success

A contract exported from a `defineApi()` definition passes the importer's profile, and the client generated from
it type-checks against Core and behaves like the original on a fake `Transport`, for the supported subset. Every
unsupported construct is reported with a diagnostic, never dropped. The rules of the specification that this
package enforces move from `F` to `E` one by one, with the Phase 1 spike's gap pins turned into enforcing tests.

## Principles

- Core stays free of YAML, Ajv, generators and file I/O (decision B2): the package depends on Core, never the
  reverse. `yaml`, `ajv`, `esbuild` and `openapi-typescript` are optional peers of the package, used by the loader
  and generator only, never by a client at runtime.
- Strict by default and additive by profile: reject what cannot be handled yet and widen in MINOR steps.
- Nothing silently dropped, no secret in a description or an export, generated validators contain no
  `eval` / `new Function`.
- Do not claim a gate that did not run. Interoperability against external tools (G-4) and external-language
  generators are verified only where this repository can run them.
