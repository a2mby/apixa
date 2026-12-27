# v3.10.0 — Context

Frozen milestone context. Living direction: [`docs/context.md`](../../docs/context.md). Opened by
[#233](https://github.com/a2mby/apixa/issues/233) on 2026-12-24, after [v3.9.0](../v3.9.0/) was merged. The folder name is the next free number,
not a release decision.

## Goal

Finish what stands between the merged code and an owner decision about Apixa v4: ADR 014 R3, a review of R2, the contract
decisions that were already approved, and an audit of every package.

## Success

- A client that does not set `edition` behaves as in v3.9.0, except for the fixes listed in the plan.
- Every known critical or high defect is fixed with a test.
- What is not finished, or not met, is written down.

## Not a release

Nothing here is versioned, tagged or published. The owner decides on the merge, on `edition: "next"` as the v4 default, and on the release.
