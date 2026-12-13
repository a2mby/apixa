# Tests

Root home for the Apixa automated suites: Core, Mocking, React, the public facade and the AI
configuration tooling.

## Run

From the repo root:

```bash
pnpm test        # AI configuration tests, then the Vitest suite
pnpm typecheck   # package typechecks + tests/tsconfig compile-time contracts (needs ~5.5 GB, see below)
pnpm verify      # build, architecture, API, typecheck, tests, packed consumers, browser, Edge
```

## Layout

- `tests/core/*.test.ts` — Core behavior: definitions, builtins, selection/classification,
  configuration merge, URLs/headers/transforms, the client-scoped mock engine, HTTP security,
  retry/timeout, middleware, idempotency, files/multipart, downloads, limits, transfer progress,
  streams, mock storage/fixtures/atomicity, advanced transfers, redirect security and
  compile-time contracts.
- `tests/mocking/*.test.ts` — dataset catalog and lazy loading, Node filesystem loaders, path
  containment, and inline `mock` datasets on the shared engine.
- `tests/react/*.test.tsx` — resource queries, cache helpers/controllers, infinite queries,
  mutations, optimistic layers, SSR/request isolation, framework files and hook types.
- `tests/internal-shared/*.test.ts` — framework-neutral resource keys and operation classification.
- `tests/facade/*` — public entry exports, curated root list, declarations and packed-artifact
  contracts (see `public-exports.snapshot.json`), and the retired standalone mock API staying removed.
- `tests/docs/*` — every README / human-guide code block that imports from `apixa` is type-checked
  against the real source types. Fragments are listed with a reason in `examples.test.ts`.
- `tests/architecture/*` — repository boundary checks used by `pnpm check:architecture`.
- `tests/ai/*.test.mjs` — the `.ai` sync engine, filesystem safety and migration fixtures.
- `tests/fixtures/browser-next/` — internal Next.js App Router fixture used by `pnpm verify:browser`.
- `tests/contract-spike/` — experimental v4 contract spike (not public API): contract model, standalone JSON Schema
  validators behind a Standard Schema adapter, generated `defineApi` module and its type-equivalence tests. See its README.
  `spec-conformance.test.ts` there checks the `docs/contracts/` specification against the spike (examples, rules, diagnostics).
- `tests/helpers/` — fake `Transport`, type helpers and shared test utilities.
- `tests/tsconfig.json` — typecheck project for compile-time contracts.

Live/mock conformance: `core/mock-inline-public-contract.test.ts` (compile-time: names, arguments,
results, pagination and schema inputs of the same resource with and without `mock`),
`core/live-mock-conformance.test.ts` (runtime: the 13 built-ins against a fake HTTP backend and an
inline mock) and `core/mock-handler-live-parity.test.ts` (a custom operation with schemas). Failure
classes (`HttpError` live, `MockError` mocked), transport details and mock-only helpers such as
`resetMock` are intentional differences and are not compared.

## Typecheck memory

`pnpm typecheck` runs the tests project with `node --max-old-space-size=8192`. The project is one
TypeScript program over every test (Zod, TanStack Query and the inference types). Measured on this
repository: about 40 s and 5.2–5.5 GB peak resident memory, it passes with a 6 GB heap, and it aborts
with a V8 heap out-of-memory error at 4 GB (about Node's default limit). 8 GB is the smallest
round value with headroom for growth. If it fails on a small machine or CI runner, raise the limit
rather than skipping the check.

Tests import packages and inject transports. They do not require the network or a live HTTP server.
Packed-consumer checks live in `scripts/` (`pnpm verify:consumers`, `verify:browser`, `verify:edge`).

The active milestone is [v3.0.0](../versions/v3.0.0/); see [versions/README.md](../versions/README.md)
for status.
