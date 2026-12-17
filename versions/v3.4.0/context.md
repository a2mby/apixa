# v3.4.0 — Context

Frozen milestone context. Living direction: [`docs/context.md`](../../docs/context.md). Decision record:
[ADR 010](../../docs/decisions/010-two-way-openapi-contracts.md) (Q-12, approved: Python and PHP/Laravel are part of
gate G-4). The gate is defined in the [Phase 3 plan](../../docs/contracts/phase-3-plan.md). The command it checks
shipped in [v3.3.0](../v3.3.0/). Opened by [#196](https://github.com/a2mby/apixa/issues/196).

## Goal

Turn the hand-run interoperability probes into a gate that runs in CI, with pinned versions, so that it cannot
silently rot. The question is one question: does everything Apixa writes or ships as a contract stand up to tools
that are not Apixa?

```text
node scripts/verify-interop.mjs      # the whole gate (also: pnpm verify:interop)
```

## Success

On a clean machine or a CI runner the script installs every tool at its pinned version, builds a corpus (the three
examples, the spike fixtures, the round-trip contract, and documents exported fresh by the built `apixa` bin in JSON
and YAML), and checks each clause of G-4 separately. A clause is ticked only when it ran green. A clause that cannot
pass yet is pinned as an _expected_ failure that fails the run the day it starts to pass, so the pin cannot be
forgotten.

## Principles

- No gate is claimed that did not run. The two clauses that fail on Apixa's side (GAP-19, GAP-21) stay unchecked.
- A finding of the gate is reported, never hidden: an exporter defect is fixed in the same pull request only when it
  is small and tested; a limit of someone else's tool is pinned and documented.
- The tools are installed into a temporary directory. Nothing is added to the repository's own dependencies, to the
  lockfile or to `pnpm verify`; the gate has its own workflow.

## Not a release

Nothing is published, tagged or versioned. G-5 (Core security prerequisites, Q-9) and the decisions still proposed
(D3, Q-8, Q-9, Q-10) are untouched.
