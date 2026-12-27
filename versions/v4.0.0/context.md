# v4.0.0 — Context

Frozen milestone context. Living direction: [`docs/context.md`](../../docs/context.md). Opened by
[#235](https://github.com/a2mby/apixa/issues/235) on 2026-12-27, after [v3.10.0](../v3.10.0/) was merged.

**In development, not released.** The folder records the work toward v4. It is no version decision: `package.json` stays at `3.0.0`,
and nothing is tagged or published.

## Goal

Finish the engineering for v4: audit what v3.9.0 and v3.10.0 merged, fix what the audit finds, meet the original size budgets, and
give the owner the evidence for the decisions that are left.

## Success

- Every defect the audit confirmed is fixed with a test, or listed with its reason.
- The size budgets from before v3.9.0 hold again.
- G-1 to G-6 stay met, and the generated servers are run, not only parsed.
- What is not met is written down.

The audit was made by the author of the changes. It does not replace an independent review.
