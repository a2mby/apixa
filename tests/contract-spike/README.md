# Contract spike (Apixa v4 M1, Phase 1)

**Status: experimental spike. Nothing here is published, exported or part of the public API.** It exists to
prove, with running code, that a language-independent API contract can drive the existing `defineApi()` and Core
without changing either. See [ADR 009](../../docs/decisions/009-universal-api-contracts.md) for the findings and
the decisions that still need the owner.

## What is in here

| Path                                 | What it is                                                                                                       |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `fixtures/store.contract.yaml`       | The authored Store contract: a restricted OpenAPI 3.1 document plus optional `x-apixa` hints.                    |
| `fixtures/store.contract.json`       | Its canonical, key-sorted JSON form (strict `yaml` 1.2 parse). The tests read this one.                          |
| `contract.ts`                        | The proposed Contract model as TypeScript types only. JSON-serializable, no functions.                           |
| `support/contract-checks.ts`         | Structural checks used by the contract tests (JSON-only, `$ref` resolution, closed-world structure).             |
| `support/standard-schema-adapter.ts` | Ajv-shaped validate function to Standard Schema V1. Types come from `@apixa/core`; no other imports.             |
| `generated/`                         | **Generated** from the fixture by `tools/generate.mjs`: types, standalone validators, `defineApi` glue.          |
| `handwritten/`                       | The same Store written by hand the way users write it today (Zod, and entity-map only).                          |
| `tools/`                             | Build-time spike generator and its dependency list. Never run by CI, never published.                            |
| `*.test.ts(x)`                       | The acceptance tests (A: representation, B: validation, C: types, D: Core/mocking/files/React, E: architecture). |

## Regenerating `generated/`

The generator needs build-time dependencies that are deliberately **not** in the repository's `package.json`. Install
them in a throwaway directory and run it from the repository root:

```bash
TOOLS="$(mktemp -d)" && cp tests/contract-spike/tools/{generate.mjs,yaml-to-json.mjs,package.json} "$TOOLS"
(cd "$TOOLS" && npm install --no-package-lock)
node "$TOOLS/yaml-to-json.mjs" tests/contract-spike/fixtures/store.contract.yaml tests/contract-spike/fixtures/store.contract.json
node "$TOOLS/generate.mjs" --contract tests/contract-spike/fixtures/store.contract.json --out tests/contract-spike/generated
npx prettier --write tests/contract-spike
```

Generation is deterministic: two runs produce byte-identical output. The committed files were produced with
`ajv 8.20.0`, `ajv-formats 3.0.1`, `esbuild 0.25.12`, `openapi-typescript 7.13.0` and `yaml 2.9.1` on Node 24.

## Running

```bash
corepack pnpm exec vitest run tests/contract-spike   # runtime tests
corepack pnpm typecheck                              # includes the type-equivalence assertions in this folder
```

The type-equivalence tests are compile-time assertions: Vitest does not typecheck, so `pnpm typecheck` is what makes
them bite.
