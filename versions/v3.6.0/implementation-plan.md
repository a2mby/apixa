# v3.6.0 — Implementation plan

Five steps. **Each step is its own issue and pull request, started from `main` after the previous one is merged**
(never stacked). Tick a box only with a passing test or a recorded run.

## Ordered steps

1. [x] **Errors and retry** (tests: `tests/core/error-retry-by-status.test.ts`, `tests/core/error-serialization.test.ts`; issue #206). Re-check F-006 against `main` (per-status `schema.error` already skips validation for an undeclared status); make retry depend on the status alone; define transfer fields only when set; `toJSON()`; the `NetworkError` message. Changelog note for the retry change.
2. [x] **Development warnings** (issue #210; `tests/core/dev-warnings.test.ts`, `tests/react/query-key-collision.test.tsx`, the `strict: false` consumer in `scripts/verify-type-consumers.mjs`). Builtin-named custom operation and shared `queryKey` warn; `strict: false` is fixed at its root instead of reported through a `ConfigTypeError` (owner answer 2026-12-18). Warnings only in development, once per cause.
3. [x] **Types and validation** (issue #212; `tests/core/step3-types-and-validation.test.ts`, `tests/core/schema-runtime.test.ts`). The omitted-query rule follows ADR 014 by the owner's answer of 2026-12-18 and replaces the earlier "the schema decides" rule. Contextual `settings.middleware`, `TransferObserver` returns `unknown`, config type errors name the key first, omitted `query` validates as `{}`.
4. [x] **Paths** (issue #216; `tests/core/definition-path-dot-segments.test.ts`). Reject `..` in definition paths at construction, with a `ConfigError` that names the path. The percent-encoded forms (`.%2e`, `%2e.`, `%2e%2e`) and a `\` separator count too, because URL parsers resolve them the same way; a query or fragment is not checked.
5. [x] **Documentation and CI** (issue #220; `tests/docs/option-scopes.test.ts`, `tests/docs/recipes.test.ts`, `pnpm check:size` in CI). Generated option-by-scope table and its test, the `conventions.md` fixes, the recipes page, the size-limit check. Started from `main` before step 4 (#217) was merged, against the order above; the two do not share code. `apixa/lite` has no budget because it does not exist (Tier 2).

## For every step

- Read the matching probes in `~/Desktop/apixa-field-test/probes/` and port them into `tests/` first (R-4); they must fail before the change and pass after.
- A change to a type or an export updates the `check:api` snapshot and `docs/public-api.md` in the same pull request.
- Verify with `typecheck`, `test`, `build`, `check:architecture`, `check:api` and `verify:consumers`.
- Add a `docs/story.md` entry and check off this folder's acceptance criteria only with a test as evidence.

## Design boundaries

- No new option and no new entry point. A warning is a development-only diagnostic, never an error that changes behavior.
- The retry decision reads the status and the attempt policy, never the body; a body that fails `schema.error` still surfaces as it does today after the retry decision.
- Error `toJSON()` omits `undefined`, empty values and anything secret (headers, credentials, URLs with credentials).

## Non-steps

No `edition`, no Tier 2 or Tier 3 item, no G-5 change, no version bump, tag or publish.
