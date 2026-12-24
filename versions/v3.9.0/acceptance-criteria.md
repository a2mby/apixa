# v3.9.0 — Acceptance criteria

A box is checked only with evidence. Owner sign-off is not inferred.

- [ ] Every Tier 2 finding of ADR 014 has a test that names its F number.
- [ ] `pnpm verify` passes, with the consumer, browser and edge checks.
- [ ] The size budgets pass and no budget of an existing entry was raised.
- [ ] `apixa/lite` is measured for one `getAll`. The target is under 20 KB gzip.
- [ ] `pnpm verify:interop` passes.
- [ ] The option table matches the validator.
- [ ] A client without the new options behaves as in v3.8.0, except for the changes listed in the plan.
- [ ] Owner approval.
