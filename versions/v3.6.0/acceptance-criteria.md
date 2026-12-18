# v3.6.0 — Acceptance criteria

Only check a criterion when a test or a recorded run is the evidence.

## Per step

- [x] Step 1, errors and retry (`tests/core/error-retry-by-status.test.ts`, `tests/core/error-serialization.test.ts`): a failed response with a body that does not match `schema.error` is retried according to the retry policy; transfer fields and `cause` are absent unless set; `toJSON()` omits empties and secrets; the `NetworkError` message names `resource.operation` and the attempt without the URL.
- [ ] Step 2, development warnings: each of the three warnings fires once, in development only, with the text of ADR 014, and does not fire in production.
- [ ] Step 3, types and validation: `settings.middleware` is contextually typed in `defineApis`; `TransferObserver` returns `unknown`; a config type error names the key first; an omitted `query` validates as `{}` when every field is optional.
- [ ] Step 4, paths: a definition path containing `..` is a `ConfigError` at construction.
- [ ] Step 5, documentation and CI: the option-by-scope table is generated and a test fails when it drifts; the `conventions.md` fixes and the recipes page are in; the size-limit check runs in CI.

## Milestone

- [ ] Every Tier 1 probe of the field test is a passing test in `tests/` (R-4).
- [ ] No new public option or entry point; `check:api` changes only where a type was fixed.
- [x] The retry change is in `CHANGELOG.md` under an unreleased heading (step 1).

## Sign-off

- [ ] Owner sign-off per step. Not inferred.
- [ ] R-3, R-5, Tier 2, Tier 3, G-5, D3, Q-8 to Q-10 remain proposed and untouched.
