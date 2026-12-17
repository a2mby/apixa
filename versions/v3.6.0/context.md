# v3.6.0 — Context

Frozen milestone context. Living direction: [`docs/context.md`](../../docs/context.md). Decision record:
[ADR 014](../../docs/decisions/014-consistency-redesign-proposal.md), tier **R1**. Opened by
[#204](https://github.com/a2mby/apixa/issues/204). The two-way contract work it was sequenced after is merged
([v3.1.0](../v3.1.0/) to [v3.5.0](../v3.5.0/)).

## Goal

Remove the silent failures of the field test with no API change and no opt-in: the 15 **Tier 1** items of ADR 014. They are
bug-class or safety corrections, development warnings, a few diagnostics and documentation. The only behaviour change is one
the docs already promise, and it is called out in the changelog (retry decided from the HTTP status).

## Owner decisions this milestone rests on (2026-12-17)

| Decision | Answer                                                                                                                                  |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| R-1      | R1 starts now. Roadmap steps 1 to 4 are merged, so the Tier 1 items are not pulled ahead of anything.                                   |
| R-2      | Retry decided from the HTTP status before any body validation is a 3.x fix with a changelog note, not edition-gated.                    |
| R-4      | The field-test probes become tests in this repository, one issue per tier, as the acceptance suite of each change.                      |

R-3 (the `edition` mechanism), R-5, Tier 2 and Tier 3 stay **proposed** and are not part of this milestone.

## Success

For every Tier 1 item, the probe of the field test that reproduced the flaw now passes as a test in `tests/`, and the item
is documented where a user looks. A client that sets no new option behaves as before except where the docs already said
otherwise. Each item is its own issue and pull request; none is stacked on an unmerged one.

## Principles

- Additive within 3.x. No new public concept: no `edition`, no new option, no new entry point.
- Where #178 (per-status error schemas, merged in v3.1.0) already changed a behaviour a Tier 1 item describes, the item is
  re-checked against `main` first and closed with a test instead of being implemented again.
- A change that touches a type or an export updates the public API snapshot and `docs/public-api.md` in the same pull request.
- Core stays free of React, TanStack Query and Node built-ins; mocking stays out of request execution.

## Not a release

Nothing is published, tagged or versioned. The retry change goes into `CHANGELOG.md` under an unreleased heading when its pull
request lands. G-5 (Core security prerequisites), D3, Q-8 to Q-10 and ADR 014 R2 and R3 are untouched.
