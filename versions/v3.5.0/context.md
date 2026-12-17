# v3.5.0 — Context

Frozen milestone context. Living direction: [`docs/context.md`](../../docs/context.md). Decisions: Q-1 (vendor extensions)
and Q-4 (dialect identifiers) of [ADR 010](../../docs/decisions/010-two-way-openapi-contracts.md) and the contract
specification, approved 2026-12-16. The gate it closes ran first in [v3.4.0](../v3.4.0/). Opened by
[#198](https://github.com/a2mby/apixa/issues/198).

## Goal

Make Apixa's own reader and generator agree with every outside tool on two things the specification already decided:

- **Vendor extensions** (`x-...`) are accepted at the extension locations of specification section 2.5, kept, never read,
  and never allowed to change what the contract means or what is generated (EXT-1 to EXT-6).
- **Both official dialect identifiers** are accepted in `jsonSchemaDialect` and in a root schema's `$schema`, and nothing
  else is (SCH-1, SCH-2, SCH-22, SCH-23, DOC-12).

These are gaps GAP-19 and GAP-21 of the Phase 3 plan. Until now the gate pinned them as expected failures.

## Success

A contract that carries a gateway's `x-` fields or names `https://spec.openapis.org/oas/3.1/dialect/base` is read, and
`generate` produces the same types, validators and `defineApi()` configuration as for the same contract without them. The
only difference is a sidecar that carries what was set aside, by JSON Pointer. A wrong dialect, a `$schema` in a subschema,
an extension beside a `$ref`, `x-apixa-...`, and an execution-policy or unsafe key inside an extension are still refused
with a diagnostic and a pointer.

## Principles

- An extension is data Apixa carries and does not read. Every rule, `openapi-typescript` and Ajv read a view of the contract
  without extensions and without `$schema`, so nothing in them can change a result; the digest of the contract does
  include them (changing one is a different contract).
- The reader, the generator and the gate change together: a reader that accepts what a generator then hands to Ajv strict
  mode would fail late.
- No gate is claimed that did not run. G-4 is ticked only when its CI job is green on the pull request.

## Not a release

Nothing is published, tagged or versioned. G-5 (Core security prerequisites, Q-9) and the decisions still proposed (D3,
Q-8, Q-10) are untouched.
