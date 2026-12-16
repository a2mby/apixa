# v3.1.0 — Acceptance criteria

Only check a criterion when implementation and verification evidence exist.

## Decisions

- [ ] The per-status error schemas ADR ([#178](https://github.com/a2mby/apixa/issues/178)) is approved by the owner.
- [ ] The Core API description ADR ([#179](https://github.com/a2mby/apixa/issues/179)) is approved by the owner, including the public name.
- [ ] The all-errors option ADR ([#180](https://github.com/a2mby/apixa/issues/180)) is approved by the owner and amends ADR 009 decision 4.
- [ ] The owner has answered Q-9, and PRE-1 to PRE-3 ([#171](https://github.com/a2mby/apixa/issues/171) to [#173](https://github.com/a2mby/apixa/issues/173)) are either in this plan or recorded as accepted for a later release.

## Core behavior

- [x] Per-status error schemas validate a non-2xx body by its status, range or default, and report a mismatch as the error-phase schema error. (Evidence: `tests/core/error-schemas.test.ts`, [#186](https://github.com/a2mby/apixa/issues/186).)
- [x] A Core API description of a built client is returned as plain data plus opaque Standard Schema references, and never contains a transport, token provider, middleware or secret. (Evidence: `tests/core/describe-api.test.ts`, [#188](https://github.com/a2mby/apixa/issues/188).)
- [ ] The all-errors outcome of ADR 013 is implemented as the owner decides: Core reports every issue a validator returns up to its cap of 20 (already true), and any opt-in lives where the ADR puts it (the generated validators, by default), with the cap and the per-phase behavior pinned by tests.

## Compatibility

- [ ] Every existing `defineApi()` configuration, type and error behavior is unchanged; the existing suite passes without edits to assert the old behavior.
- [ ] The milestone stays within the `3.1.0` cap; any design that is not additive was brought to the owner.
- [ ] No dependency is added to Core.

## Documentation

- [ ] `docs/conventions.md` and the guides describe the implemented behavior only.
- [ ] The contract specification matches ADR 010 where the decision is made, and marks superseded rules that wait for a design.
- [ ] `docs/story.md` records each work package that advances the milestone.

## Verification

- [ ] `pnpm verify` passes for the implemented Core changes (typecheck, tests, build, architecture, public API, consumers).
- [ ] Tests use a fake or injectable `Transport` and cover each new behavior and its unchanged default.

## Sign-off

- [ ] Owner sign-off recorded (only when the owner states it).
