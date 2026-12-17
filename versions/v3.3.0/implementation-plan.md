# v3.3.0 — Implementation plan

One pull request. Tick a box only with a passing test or a recorded run.

## Ordered steps

1. [x] **The bin.** `src/cli.ts` (a side-effect import of `@apixa/contract/bin`), the `cli` entry in `tsup.publish.config.ts`, the `bin` field, the optional peer `yaml`, the path aliases, the architecture registry.
2. [x] **`apixa export`.** One command module in `@apixa/contract` that the internal command layer and the bin share; `-o`, `--format`, `--export`, `--overlay`, `--accept-wire-hazards`, `--help`; a Node module loader with feature detection and messages.
3. [x] **Gates.** `tests/contract/export-cli.test.ts` for the command; `scripts/verify-cli-consumer.mjs` (in `verify:consumers`) packs `apixa`, installs it with Zod, runs the real bin on a real `api.ts`; `check:architecture` and `check:api` pass.
4. [x] **Docs.** Public API page, architecture, roadmap, story, pointers, the owner's open decisions.

## Design boundaries

- The bin must share chunks with `apixa`: `describeApi` reads a registry inside Core, and a second bundled copy of Core
  would not recognise the client a project built with its own `apixa`. The consumer check proves it with a real
  per-status error schema reaching the document.
- The bin imports the export command only. The generator and its optional peers (ajv, esbuild, openapi-typescript,
  TypeScript) never load.
- `@apixa/contract` stays private; the facade depends on it for the bin alone, and the architecture check says so.
- Exit codes: 0 done, 1 the file or the export has an error, 2 the command line is wrong. With `-o -` stdout is the
  document and nothing else; the status line and diagnostics go to stderr.

## Non-steps

No new command beyond `export`; no library export from `apixa`; no loader dependency; no Core change; no version
bump, tag or publish.
