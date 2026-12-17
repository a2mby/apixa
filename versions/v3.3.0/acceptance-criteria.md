# v3.3.0 — Acceptance criteria

Only check a criterion when implementation and verification evidence exist.

## Command

- [x] `apixa export api.ts` writes `openapi.json` next to the input, and `-o <path>`, `-o -`, `--format yaml`, `--export <name>` and `--overlay <file>` behave as the scope says. (`tests/contract/export-cli.test.ts`; the real bin in `scripts/verify-cli-consumer.mjs`)
- [x] A file that is not a client, an unknown flag, a missing value, an unnamed output format, an old Node, a missing `yaml` and an extensionless import each give a message that says what to change, with exit code 1 or 2 as documented. (`export-cli.test.ts`, `verify-cli-consumer.mjs`)
- [x] With `-o -`, stdout is the document and nothing else. (both)

## Package

- [x] The packed `apixa` declares the `bin`, keeps the shebang, and runs without ajv, esbuild, openapi-typescript or TypeScript installed. (`verify-cli-consumer.mjs`)
- [x] The bin and the project share one copy of Core: the per-status error schema of a real `api.ts` reaches the document. (`verify-cli-consumer.mjs`)
- [x] `yaml` is an optional peer, never a dependency, and `import "apixa"` loads no new module. (`check:architecture`, `verify:edge`, `verify:browser`)
- [x] The public exports are unchanged. (`check:api`)

## Compatibility and documentation

- [x] The internal command layer's `export` still passes its tests through the shared command. (`tests/contract/cli.test.ts`)
- [x] The public API page, architecture, roadmap, story and version pointers describe the command, and say what is not public.
- [x] The packed bin runs on Node 22 and Node 24. (`verify-cli-consumer.mjs` run on Node 22.24.0 and 24.20.0. The unflagged type-stripping floor of 22.18 is taken from the Node documentation and not run; Node 22.6 to 22.17 need `--experimental-strip-types`, and the command says so.)

## Release gates (not met, not claimed)

- [ ] G-4: the official OpenAPI 3.1 validator and Redocly accept the exported documents.
- [ ] G-5: the Core security prerequisites (Q-9, #171 to #173) are resolved or accepted by the owner in writing.
- [ ] Owner sign-off on the public name and flags of the command, and on the decisions still proposed (D3, Q-8, Q-9, Q-10).
