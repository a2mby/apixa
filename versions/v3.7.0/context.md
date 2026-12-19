# v3.7.0 — Context

Frozen milestone context. Living direction: [`docs/context.md`](../../docs/context.md). Decision records:
[ADR 010](../../docs/decisions/010-two-way-openapi-contracts.md) (Apixa wraps existing generators, D4) and the
[Phase 3 plan](../../docs/contracts/phase-3-plan.md) (gate G-5). Roadmap step 8. Opened by
[#224](https://github.com/a2mby/apixa/issues/224). The command it extends is the `apixa export` bin of
[v3.3.0](../v3.3.0/); the reader and generator it makes public were built in [v3.2.0](../v3.2.0/) to
[v3.5.0](../v3.5.0/).

## Goal

Make the import side of the two-way contract public, and generate a backend's route layer from the same contract:

```text
apixa validate openapi.yaml
apixa generate openapi.yaml                 # typed Apixa client + the OpenAPI file outside tools read
apixa generate openapi.yaml -b laravel      # ... and the Laravel route layer from that file
```

Apixa writes no backend generator of its own. `-b` runs a pinned OpenAPI Generator and keeps what it produces.

## Owner decisions this milestone rests on (2026-12-19)

| Decision       | Answer                                                                                                                                                                                                                            |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Roadmap step 8 | Approved. `generate` and `validate` become public commands of the `apixa` bin. D3 of ADR 010 (the CLI starts with `validate` and `generate`) is approved with it.                                                                 |
| Backends       | v3.7.0 ships `-b laravel` (`php-laravel`), `-b express` (`nodejs-express-server`, beta) and `-b fastapi` (`python-fastapi`, beta). The three exist in OpenAPI Generator 7.28.0 (`openapi-generator-cli list`, run on 2026-12-19). |
| Django         | Not in v3.7.0. OpenAPI Generator 7.28.0 has no Django server generator and no other reliable tool is known. `-b django` is a command-line error that says so.                                                                     |
| G-5 (Q-9)      | Approved as ADR 010 recommends: PRE-1 and PRE-2 are fixed in Core, PRE-3 is pinned with tests (#171 to #173). It is step 1 here, because the public command reads contracts written by others and G-5 gates its release.          |

R2 (Tier 2, roadmap step 6) and R3 (Tier 3 behind `edition`, roadmap step 7) were approved on the same day. They are not part of
this milestone and get their own folders when they start.

## Success

A project that installs the packed `apixa` runs `npx apixa generate openapi.yaml` and gets a client module that imports `apixa`
(never a private package) and type-checks; with `-b laravel`, `-b express` or `-b fastapi` and OpenAPI Generator installed, it also
gets that backend's generated project, from the same contract. A resource or operation named `__proto__` and a path-parameter value
of `.` or `..` are refused by Core. Every failure is a message that says what to change, with exit code 1 for the file and 2 for the
command line.

## Principles

- One published package. The commands are entries of the existing bin and share Core's chunks with `apixa`.
- `import "apixa"` loads nothing new. The generator's tools (ajv, ajv-formats, esbuild, openapi-typescript, TypeScript) are optional
  peers, loaded only by `generate`, with a message that names the missing package.
- The format is never guessed from the contents: `.json` is JSON, `.yaml` and `.yml` are YAML, anything else is refused.
- A backend tool is pinned to an exact version and always run with its pin. A beta tool prints a one-line beta notice and runs in
  the interoperability gate G-4, so a breaking change shows there first.
- A third-party tool never sees a document the profile rejects.

## Not a release

This milestone makes the commands exist on `main`. It does not publish, tag or version anything. G-1 to G-3 and G-6 of the Phase 3
plan stay open and are not claimed.
