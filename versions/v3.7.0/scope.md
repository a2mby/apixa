# v3.7.0 — Scope

## In scope

| Area                     | Work                                                                                                                                                                                                                                                      | Plan step |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| G-5, PRE-1               | A resource or operation named `__proto__`, `constructor` or `prototype` (the unsafe-key set Core already refuses in options) is a `ConfigError` at construction (#171).                                                                                   | 1         |
| G-5, PRE-2               | A path-parameter value of exactly `.` or `..`, including the percent-encoded forms, is a `ValidationError` before the request is sent (#172).                                                                                                             | 1         |
| G-5, PRE-3               | Tests pin that a literal `{id}` and an encoded dot value (`%2e%2e`) are encoded, not interpreted (#173).                                                                                                                                                  | 1         |
| Generated client imports | The generated `<name>.api.ts` and the Standard Schema adapter import `apixa`, never `@apixa/core`, so a consumer of the published package can compile them.                                                                                               | 2         |
| `apixa validate`         | `apixa validate <contract>...`, as the internal command does today: profile diagnostics, `<file>: valid`, exit 1 on an error.                                                                                                                             | 3         |
| `apixa generate`         | `apixa generate <contract> [-o <dir>] [--name <identifier>] [--allow-unbounded]`. Writes the typed client module, its types and validators, and `<name>.openapi.json`: the contract without Apixa's extensions and dialect identifiers (`splitContract`). | 3         |
| Optional peers           | ajv, ajv-formats, esbuild, openapi-typescript and TypeScript become optional peers of `apixa`, loaded only by `generate`, each with a message that names the package to install.                                                                          | 3         |
| `-b <backend>`           | `laravel` (`php-laravel`), `express` (`nodejs-express-server`, beta) and `fastapi` (`python-fastapi`, beta), run through `openapi-generator-cli` on `<name>.openapi.json`, into `<dir>/<backend>/`. Pinned to 7.28.0; `--generator-version` overrides it. | 4         |
| Interoperability gate    | G-4 generates an Express and a FastAPI project from an exported document and checks them (`node --check` on every file, `python -m compileall`), beside the existing Laravel check.                                                                       | 4         |
| Gates and documentation  | A packed-consumer check that runs `validate`, `generate` and `generate -b` (with a fake generator program) from the installed tarball; the public API page, architecture, the contracts docs, the roadmap and story, the version pointers.                | 5         |

## Out of scope

| Area                                                                   | Reason                                                                                                  |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Django, and any backend beyond the three                               | No reliable tool exists in OpenAPI Generator 7.28.0; a backend is added only when a pinned tool exists. |
| A generator written by Apixa                                           | D4 of ADR 010: Apixa wraps existing generators.                                                         |
| The other external generators (`php`, `python` clients) as `-b` values | `-b` names backends. The client generators stay internal; making them public is a later decision.       |
| Installing OpenAPI Generator or Java                                   | The user installs them; a missing program is reported with the install command, never replaced.         |
| OpenAPI documents outside the Apixa profile                            | `generate` reads the profile the reader implements; anything else gets the reader's diagnostics.        |
| A public programmatic API (`generateClient` from `apixa`)              | Only commands are approved here (B1).                                                                   |
| R2 (Tier 2), R3 (Tier 3, `edition`), Q-8 (files), Q-10 (OpenAPI 3.2)   | R2 and R3 are approved and start as their own milestones; Q-8 and Q-10 stay proposed.                   |
| G-1 to G-3, G-6                                                        | Not met; not claimed.                                                                                   |
| Publishing, tagging, a version bump                                    | Release is the owner's act.                                                                             |
