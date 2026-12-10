# v3.0.0 — Acceptance criteria

Only check a criterion when implementation and verification evidence exist.

## Core correctness

- [x] Slice uses JavaScript semantics; slice with pagination fails configuration validation.
- [x] Invalid collection shapes produce typed diagnostic errors; valid empty results remain valid.
- [x] Request middleware query changes agree across transport, mocks, URLs and metadata.

## Definitions and requests

- [x] Decisions 5–14 are implemented consistently at runtime and in consumer types.
- [x] Decisions 15–21 are implemented and covered for nested, empty, binary and invalid values.

## Responses and pagination

- [x] Decisions 22–27 are implemented in one response pipeline, including source preservation.
- [x] Decisions 28–31 are implemented with explicit list pagination and live/mock parity.

## Consumers and release

- [x] All affected public types, React integrations, maintained examples and packed consumers migrate.
- [x] Advanced transfers, streaming, browser, SSR, Edge and optional dependency behavior remain covered.
- [x] README, reference, configuration, operations, middleware, pagination, changelog and migration guide match the implemented API.
- [x] Full verification, publish dry run, reproducible real HTTP checks and Node 22/24 CI pass.
- [x] Release candidate is ready; no npm publication has occurred.

## Final stabilization (#121)

The checked milestone criteria above record the earlier RC delivery. The follow-up audit found
remaining edge cases; stable-release sign-off additionally requires this stabilization evidence:

- [x] Complete shorthand/mapped/callback page and cursor contracts are checked, including final mock/live hook output.
- [x] Normalized mock results receive final builtin checks without HTTP double shaping.
- [x] Parser inference describes final builtin shaping; correlated getBy values have positive/negative type coverage.
- [x] Living middleware/query/migration documentation describes the finalized contracts.
- [x] Final `pnpm verify` passes: 1,699 Vitest tests / 157 files, 21 AI tests, 62/62 packed TypeScript consumer checks, browser/SSR and Vercel/Cloudflare runtimes.
- [ ] `pnpm verify:publish` passes. Tarball dry run succeeded; npm authentication is unavailable, so the readiness command exits 1. Nothing was published.
- [ ] Authoritative Node 22/24 CI passes on the final PR head.
- [ ] Owner authorizes merge and stable publication (neither is automatic).

## Stable release (3.0.0)

Scope was amended to include stable publication of `apixa@3.0.0`. These stay open until each event
actually happens.

- [x] Root `apixa` and the `core`, `mocking`, `react` and `validation` workspaces are versioned `3.0.0`; `@apixa/internal-shared` stays private at `0.0.0`.
- [x] `CHANGELOG.md` has one `3.0.0` entry relative to `2.0.0`; README and install guides target stable v3.
- [x] `apixa@3.0.0` is published to npm `latest`. npm recorded the publish at 2026-12-09T15:26:13.975Z. Release commit `007e4919ba4420a410e92d19e1089388273b2cef` was merged to `main` as `459e8b5d4db5870de93444daf1ae742f68478b51` (PR #152) before that publish. The registry response did not include a `gitHead`.
- [x] `npm view apixa dist-tags --json` shows `latest` at `3.0.0`. A clean install of `apixa@3.0.0` loads `defineApi` from `apixa`.
