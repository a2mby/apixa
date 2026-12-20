# v3.7.0 — Implementation plan

Five steps. They were planned as one pull request each; on 2026-12-20 the owner asked for all five in one pull request
(#225, which also opened this folder), in order, with strict tests. Tick a box only with a passing test or a recorded run.

## Ordered steps

1. [x] **G-5: Core security prerequisites** (#171, #172, #173). Port the spike's probe first; it must fail on `main` for PRE-1
       and PRE-2. PRE-1 in `packages/core/src/api/validate.ts` (resource and operation names, `defineApi` and `defineApis`), PRE-2
       where path parameters are substituted, PRE-3 as tests only. Changelog entries under Fixed. Record G-5 as met in the Phase
       3 plan.
2. [x] **Generated files import `apixa`.** `packages/contract/src/generate/plan.ts` and `generate/adapter.ts`; the generator's
       tests and the round-trip fixtures; a type-check of a generated module against the facade paths.
3. [x] **`apixa validate` and `apixa generate`.** Move the two commands of `packages/contract/src/node/cli.ts` into modules the
       internal layer and `packages/contract/src/bin.ts` share (as `export-cli.ts` does); `-o`/`--out`, `--name`,
       `--allow-unbounded`, `-h`; write `<name>.openapi.json` from `splitContract`; lazy-load the optional peers with messages;
       add them to `peerDependenciesMeta` of the root `package.json`; extend the architecture rules for the bin.
4. [x] **`-b <backend>`.** A backend table beside `EXTERNAL_GENERATORS` (backend name, OpenAPI Generator name, beta flag), the
       pinned default `7.28.0`, `--generator-version`, the beta notice, `-b django` and any unknown name as exit 2 with the
       supported list; `scripts/verify-interop.mjs` generates and checks Express and FastAPI projects.
5. [x] **Gates and documentation.** `scripts/verify-cli-consumer.mjs` runs the three commands from the packed tarball (a fake
       `openapi-generator-cli` on `PATH` for `-b`); `docs/public-api.md`, `docs/architecture.md`, `docs/contracts/`, the roadmap,
       story and pointers.

Evidence (2026-12-20, #225): step 1, `tests/core/security-prerequisites.test.ts` (39 tests; the 22 PRE-1 and PRE-2 tests
failed on `main` first); step 2, `tests/contract/generate.test.ts` ("imports only the published package") and the regenerated
`tests/contract/generated/`, type-checked by `pnpm typecheck`; step 3, `tests/contract/public-commands.test.ts`,
`tests/contract/missing-peer.test.ts` and the `bin-peers` rule of `check:architecture`; step 4, the same test file and a local
`scripts/verify-interop.mjs` run (243 checks, 0 failed, the php-laravel and python-fastapi status-range lines EXPECTED); step 5,
`scripts/verify-cli-consumer.mjs` from the packed tarball.

## Design decisions locked here

- **Exit codes** stay those of `export`: 0 done, 1 the contract or a tool failed, 2 the command line is wrong.
- **PRE-2 is refused, not encoded.** `%2e%2e` is a dot segment to a URL parser too, so encoding cannot fix it. The error is a
  `ValidationError`, the class the errors guide already gives a path-parameter failure.
- **PRE-1 uses one set.** The names Core already refuses as option keys (`__proto__`, `constructor`, `prototype`) are refused as
  resource and operation names, so there is one unsafe-name rule.
- **`generate` output.** `<dir>` defaults to `./generated`, never the contract's own folder. The OpenAPI file a backend tool reads
  is always the split contract without its `x-apixa` blocks (`foreignView`; `splitContract` alone keeps them), so `x-apixa`
  never reaches a third-party tool.
- **The pin.** The default generator version is a constant in the command, changed only in a reviewed pull request that also runs
  G-4. `--generator-version x.y.z` overrides it for one run. The pin is set with `openapi-generator-cli version-manager set`
  before generating, as the internal `external` command does.
- **Beta notice.** One line on stderr for `express` and `fastapi`:
  `<backend>: OpenAPI Generator marks nodejs-express-server as beta; review the generated code`.
- **Known limit.** `php-laravel` 7.28.0 writes a status range such as `2XX` into a PHP identifier that does not parse; the command
  prints a warning when the contract has a status range and `-b laravel` is given, and G-4 keeps its expected failure. The
  first G-4 run of step 4 found the same limit in `python-fastapi` 7.28.0 (`2XX` as a bare dictionary key); `-b fastapi` warns
  the same way and G-4 pins it as a second expected failure.

## For every step

- Verify with `typecheck`, `test`, `build`, `check:architecture`, `check:api` and `verify:consumers`; steps 4 and 5 also run
  `scripts/verify-interop.mjs` locally.
- A change to a type or an export updates the `check:api` snapshot and `docs/public-api.md` in the same pull request.
- Add a `docs/story.md` entry and check off this folder's acceptance criteria only with evidence.

## Non-steps

No Django; no Apixa-written generator; no new package; no library export from `apixa`; no Tier 2 or Tier 3 item; no Q-8 or Q-10
change; no version bump, tag or publish.
