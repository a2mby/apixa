---
description: Rules when editing packages/core or tests in Apixa
globs: packages/**/*,tests/**/*
alwaysApply: false
---

# Core and tests

## Prefer reshape over new packages

Reuse folders under `packages/core/src/` (`api/`, `operation/`, `request/`, `http/`, `transport/`, `errors/`, `types/`). Do not add workspace packages without an active version scope item.

## Public API

- Prefer `defineApi` as the documented entry; v0.2.0 default-first resources are the active DX.
- Keep `index.ts` exports small: define API, types, errors, Fetch/transport.
- Unexport or remove production `mocks`, auth product surface, and logging middleware unless the active scope includes them.

## Types and ops

- Infer types from definitions.
- Default-first builtins; optional `operations` merges overrides. Custom names coexist.
- Custom operation with the same name wins over a convention.

## Fixtures and tests

- Starter templates under **`templates/`** are standalone npm projects (see `apixa-examples`); browser/SSR verification uses the internal fixture at **`tests/fixtures/browser-next`** (`pnpm verify:browser`). Local experiments live in gitignored `manual-testing/`.
- Tests under root `tests/` (e.g. `tests/core/`); use injectable/fake `Transport`.
- No flaky live-network as the primary suite.
