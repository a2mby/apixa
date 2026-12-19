# v3.6.0 — Acceptance criteria

Only check a criterion when a test or a recorded run is the evidence.

## Per step

- [x] Step 1, errors and retry (`tests/core/error-retry-by-status.test.ts`, `tests/core/error-serialization.test.ts`): a failed response with a body that does not match `schema.error` is retried according to the retry policy; transfer fields and `cause` are absent unless set; `toJSON()` omits empties and secrets; the `NetworkError` message names `resource.operation` and the attempt without the URL.
- [x] Step 2, development warnings: the builtin-named-operation and shared-`queryKey` warnings fire once, in development only, and not in production (`tests/core/dev-warnings.test.ts`, `tests/react/query-key-collision.test.tsx`); the F-007 text names no option that does not exist. Under `strict: false` a plain list is an array and a paginated one a page (`verify:type-consumers`, six runs); no diagnostic was needed because the cause was fixed.
- [x] Step 3, types and validation (`tests/core/step3-types-and-validation.test.ts`; a config type error names its reason first as the property name; the nested-operation message that is not a `ConfigTypeError` is unchanged): `settings.middleware` is contextually typed in `defineApis`; `TransferObserver` returns `unknown`; a config type error names the key first; an omitted `query` validates as `{}` when every field is optional.
- [x] Step 4, paths (`tests/core/definition-path-dot-segments.test.ts`, failing on `main` before the change): a definition path containing `..` is a `ConfigError` at construction.
- [x] Step 5, documentation and CI (`tests/docs/option-scopes.test.ts`, which failed when a key was added to a set; `tests/docs/recipes.test.ts`, seven recipes and the empty-array note (F-041) against their wire shapes; `tests/docs/conventions-facts.test.ts`, the F-049 and F-050 probes, failing on `main`; `pnpm check:size`, which exited 1 when a budget was lowered below the measured size): the option-by-scope table is generated and a test fails when it drifts; the `conventions.md` fixes and the recipes page are in; the size-limit check runs in CI.

## Milestone

- [ ] Every Tier 1 probe of the field test is a passing test in `tests/` (R-4).
- [ ] No new public option or entry point; `check:api` changes only where a type was fixed.
- [x] The retry change is in `CHANGELOG.md` under an unreleased heading (step 1).

## Sign-off

- [ ] Owner sign-off per step. Not inferred.
- [ ] R-3, R-5, Tier 2, Tier 3, G-5, D3, Q-8 to Q-10 remain proposed and untouched.
