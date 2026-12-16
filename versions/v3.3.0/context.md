# v3.3.0 — Context

Frozen milestone context. Living direction: [`docs/context.md`](../../docs/context.md). Decision record:
[ADR 010](../../docs/decisions/010-two-way-openapi-contracts.md); the exporter it runs was built in
[v3.2.0](../v3.2.0/) (private package `@apixa/contract`). Opened by [#194](https://github.com/a2mby/apixa/issues/194).

## Goal

Give the exporter a public door and nothing more: the published `apixa` package gains a `bin` with one command,

```text
apixa export api.ts            # writes openapi.json next to api.ts
apixa export api.ts -o -       # the document on stdout
apixa export api.ts -o spec.yaml
```

that loads a TypeScript (or JavaScript) module, finds the `defineApi()` client in it, exports it as an OpenAPI 3.1
document and writes the document. The owner chose how it works:

- TypeScript loads through Node's own type stripping. No loader and no new dependency.
- The client is the default export, otherwise the export named `api`; `--export <name>` overrides.
- The output is JSON by default; `--format yaml` (or a `.yaml` name) needs the optional package `yaml`.

## Success

A project that installs the packed `apixa` and has an ordinary `api.ts` runs `npx apixa export api.ts` and gets a
valid contract with its per-status error schemas, with no second copy of Core, no generator dependency installed and
no change to what `import "apixa"` loads. Every failure (an old Node, a file that is not a client, an export error)
is a message that says what to change, with exit code 1 for the file or export and 2 for the command line.

## Principles

- The command is one entry of the one published package, built into the same chunks as `apixa`. A second bundle of
  Core would not recognise the client a project built, so the bin and the project must share one copy.
- Only `export` is public. `validate`, `generate` and the external-generator wrapper stay internal (decision D3 is
  still proposed, and generated files import the private `@apixa/core`).
- The command never guesses: no output format from a file it cannot name, no client from an export that is not one.
- Core stays free of YAML, Ajv, generators and file I/O. `yaml` is an optional peer of `apixa`, loaded on demand.

## Not a release

This milestone makes the command exist in the repository's `main`. It does not publish, tag or version anything.
The gates of the [Phase 3 plan](../../docs/contracts/phase-3-plan.md) G-4 (official validator and Redocly) and G-5
(Core security prerequisites, Q-9) are not met; the acceptance criteria say so, and the command is not to be
described as production-ready until they are.
