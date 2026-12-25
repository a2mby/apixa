# v3.9.0 — Acceptance criteria

A box is checked only with evidence. Owner sign-off is not inferred.

- [x] Every Tier 2 finding of ADR 014 has a test that names its F number. All 33 are found by searching `tests/`.
- [x] `pnpm verify` passes, with the consumer, browser and edge checks. Its steps were run locally in parallel on 2026-12-24.
- [ ] The size budgets pass and no budget of an existing entry was raised. **Not met:** they pass, but the new options raised `apixa` from
      57,900 to 59,900 bytes and `apixa/react` from 63,300 to 65,600.
- [ ] `apixa/lite` is measured for one `getAll`. The target is under 20 KB gzip. **Not met:** measured at 41.2 KB (`apixa`:
      57.9 KB). The rest is the shared engine, which ADR 014 does not allow to fork.
- [x] `pnpm verify:interop` passes. 247 checks, run locally on 2026-12-24.
- [x] The option table matches the validator (`tests/docs/option-scopes.test.ts`).
- [x] A client without the new options behaves as in v3.8.0, except for the changes listed in the plan. The existing tests
      pass; those edited cover a listed change, a changed message or a moved module.
- [ ] Owner approval.
