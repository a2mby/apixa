# v3.6.0 — Acceptance criteria

Only check a criterion when a test or a recorded run is the evidence.

## Per step

- [x] Step 1, errors and retry (`tests/core/error-retry-by-status.test.ts`, `tests/core/error-serialization.test.ts`): a failed response with a body that does not match `schema.error` is retried according to the retry policy; transfer fields and `cause` are absent unless set; `toJSON()` omits empties and secrets; the `NetworkError` message names `resource.operation` and the attempt without the URL.
- [x] Step 2, development warnings: the builtin-named-operation and shared-`queryKey` warnings fire once, in development only, and not in production (`tests/core/dev-warnings.test.ts`, `tests/react/query-key-collision.test.tsx`); the F-007 text names no option that does not exist. Under `strict: false` a plain list is an array and a paginated one a page (`verify:type-consumers`, six runs); no diagnostic was needed because the cause was fixed.
- [x] Step 3, types and validation (`tests/core/step3-types-and-validation.test.ts`; a config type error names its reason first as the property name; the nested-operation message that is not a `ConfigTypeError` is unchanged): `settings.middleware` is contextually typed in `defineApis`; `TransferObserver` returns `unknown`; a config type error names the key first; an omitted `query` validates as `{}` when every field is optional.
- [x] Step 4, paths (`tests/core/definition-path-dot-segments.test.ts`, failing on `main` before the change): a definition path containing `..` is a `ConfigError` at construction.
- [x] Step 5, documentation and CI (`tests/docs/option-scopes.test.ts`, which failed when a key was added to a set; `tests/docs/recipes.test.ts`, seven recipes and the empty-array note (F-041) against their wire shapes; `tests/docs/conventions-facts.test.ts`, the F-049 and F-050 probes, failing on `main`; `pnpm check:size`, which exited 1 when a budget was lowered below the measured size): the option-by-scope table is generated and a test fails when it drifts; the `conventions.md` fixes and the recipes page are in; the size-limit check runs in CI.

## Milestone

- [x] Every Tier 1 probe of the field test is a passing test in `tests/` (R-4). The Tier 1 checks in the field test's `probes/` are ported: `recheck.ts` F-006, F-045 and F-065; `types-repro.ts` F-029, F-044 and F-049; the `strict: false` probe `legacy/p014` for F-047, direct and through both hooks; the shared-`queryKey` case of `react-runtime.tsx` for F-054; the dot-dot case of `misc.ts` for F-060. The Tier 1 findings without a probe file have tests too, so each of the 15 Tier 1 findings of ADR 014 has a test that names it: F-003, F-029, F-044, F-045 (`tests/core/step3-types-and-validation.test.ts`), F-006 (`tests/core/error-retry-by-status.test.ts`), F-036, F-065 (`tests/core/error-serialization.test.ts`), F-041 (`tests/docs/recipes.test.ts`), F-047 (`tests/core/non-strict-inference.test.ts`, direct calls and `useResource`/`useResourceQuery`, which fails when the `strictNullChecks` guard is removed), F-049 to F-052 (`tests/docs/conventions-facts.test.ts`; F-051 fails when the `ParseError` row is removed, F-052 failed on `main` on the stale section 11 of `docs/context.md`), F-054 (`tests/react/query-key-collision.test.tsx`), F-060 (`tests/core/definition-path-dot-segments.test.ts`). Issue #222.
- [x] No new public option or entry point; `check:api` changes only where a type was fixed. `tests/facade/public-exports.snapshot.json` has no diff from `c01a138` (v3.6.0 opened) to `0b25415` (step 4 merged), and the option key sets have the same members (they are only exported inside Core for the step 5 table test). The public types that changed are the three fixes `ConfigTypeError` (F-003), `TransferObserver` (F-029) and `PaginatedListOf` (F-047), plus the one method the scope asks for, `ApiError.toJSON()` (F-065); `docs/public-api.md` gained behavior notes only. Issue #222.
- [x] The retry change is in `CHANGELOG.md` under an unreleased heading (step 1).

## Sign-off

- [ ] Owner sign-off per step. Not inferred.
- [ ] R-3, R-5, Tier 2, Tier 3, G-5, D3, Q-8 to Q-10 remain proposed and untouched.
