# v3.8.0 — Acceptance criteria

Only check a criterion when a test or a recorded run is the evidence.

## Behavior

- [x] Core refuses an unsafe `idKey` at construction. Evidence: `tests/core/security-prerequisites.test.ts`.
- [x] No contract makes generation send a request or read a file. Evidence: `tests/contract/external-refs.test.ts` (a local server
      records every request, and the OpenAPI file for other tools names no outside address).
- [x] All 23 gaps have an enforcing test. Evidence: `tests/contract-spike/spec-conformance.test.ts`, `tests/contract/typing.test.ts`
      (GAP-15) and `tests/contract/loader.test.ts` (GAP-16).
- [x] The reader and Ajv strict mode agree on typing. Evidence: `tests/contract/typing.test.ts`.
- [x] No regular expression of a contract runs while it is validated. Evidence: `tests/contract/typing.test.ts`.
- [x] `validate` and `generate` report the same name collisions for the same file and `--name`. Evidence:
      `tests/contract/public-commands.test.ts`.
- [x] A tool that is installed but does not load is not reported as missing. Evidence: `tests/contract/unloadable-peer.test.ts` and
      the TypeScript 7 project of `scripts/verify-cli-consumer.mjs`.
- [x] A changed document never makes the reader throw. Evidence: the mutation test of `tests/contract/profile.test.ts`.
- [x] A contract whose names are identifiers generates the same files as before. Evidence: `tests/contract/generated/store` and `edge`
      are unchanged.

## Gates of the Phase 3 plan

- [x] G-1. Evidence: `scripts/verify-cli-consumer.mjs` (five contracts, TypeScript 5.5.4, 5.9.3 and 7.1.2, three negative controls)
      and `tests/contract/generated-types.test.ts`.
- [x] G-2. Evidence: `tests/contract/acceptance-runtime.test.ts`, `store-runtime.test.ts`, `scripts/verify-browser.mjs`,
      `scripts/verify-edge.mjs`.
- [x] G-3. Evidence: the tests above; no rule is tagged `F`.
- [x] G-4 re-run with the acceptance fixture in its corpus. Evidence: `scripts/verify-interop.mjs`, local run of 2026-12-23,
      247 checks, 0 failed.
- [x] G-5 re-run, extended with `idKey`. Evidence: `tests/core/security-prerequisites.test.ts`.
- [x] G-6. The documents match the code, and the owner approved the public API and the packaging on 2026-12-24, `validate --name` and
      `APX203` included.

## Constraints

- [x] No public export changed (`check:api`), no new package or dependency, `check:architecture` and `check:size` pass.

## Sign-off

- [x] Owner approval, stated on 2026-12-24 in the review of #230: the SCH-4, SCH-10, NAM-4 and Appendix A changes; the public API and
      packaging; deferring `generate` on TypeScript 7 (WP-6) while ordinary TypeScript 7 projects keep working; keeping the Phase 1 spike.

Merging, the version number, tagging and publishing are not part of this approval. The owner decides them separately.
