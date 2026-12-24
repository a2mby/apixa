# v3.8.0 — Context

Frozen milestone context. Living direction: [`docs/context.md`](../../docs/context.md). The backlog is the
[Phase 3 plan](../../docs/contracts/phase-3-plan.md) and the gap table of
[traceability.md](../../docs/contracts/traceability.md#gaps-in-the-phase-1-spike). Opened by
[#229](https://github.com/a2mby/apixa/issues/229). The commands it corrects became public in [v3.7.0](../v3.7.0/).

## Goal

`apixa validate` and `apixa generate` do what the approved specification says, for every contract. A contract
that `validate` accepts breaks no rule `generate` checks; whatever a generator tool still refuses is a diagnostic of
`generate`, never a crash and never a silent guess.

## Why now

v3.7.0 made the import side public while the reader still had open gaps: a missing `responses` crashed the planner, an
untyped schema passed `validate` and failed in Ajv, `idKey: "__proto__"` was accepted, and names such as `list-users` were
refused although the specification accepts them. Gates G-1, G-2 and G-3 had only one-off runs.

## Success

- Every rule of the specification is enforced or tested; none is tagged `F`.
- G-1, G-2 and G-3 run in CI from the packed package.
- Reading or generating a contract never fetches a URL and never opens a file the contract names.

## Principles

- The specification is approved, so the code moves to the text. Four rules changed with the code, and the owner
  approved them on 2026-12-24: SCH-4, SCH-10, NAM-4 and Appendix A (see the implementation plan).
- Existing diagnostics are reused; a new code exists only where none fits.
- No new package, no new runtime dependency, no change to what `import "apixa"` loads.
- A gate is met only with a recorded run.

## Not a release

Nothing is published, tagged or versioned here. The owner approved the public API and the packaging on 2026-12-24;
merging and releasing stay the owner's separate decisions.
