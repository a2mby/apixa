# v3.7.0 — Acceptance criteria

Only check a criterion when a test or a recorded run is the evidence.

## Per step

- [x] Step 1, G-5: a resource or operation named `__proto__`, `constructor` or `prototype` is a `ConfigError` in `defineApi()` and
      `defineApis()`; a path-parameter value of `.`, `..`, `%2e`, `%2e%2e` or `.%2E` is a `ValidationError` and no request is sent; a
      literal `{id}` and `%2e%2e` inside a longer value are encoded. The PRE-1 and PRE-2 tests failed on `main` first. Evidence: `tests/core/security-prerequisites.test.ts` (22 of 39 failed
      before the fix, all pass after it).
- [x] Step 2: no generated file imports `@apixa/`; a generated module type-checks against `apixa` alone. Evidence: `tests/contract/generate.test.ts`, and
      `verify-cli-consumer.mjs` compiles two generated clients with `tsc` against the installed tarball.
- [x] Step 3: `apixa validate` and `apixa generate` behave as the scope says; with an optional peer missing, `generate` names it and
      exits 1, and `validate` and `export` still run. Evidence: `tests/contract/public-commands.test.ts`,
      `tests/contract/missing-peer.test.ts`, `verify-cli-consumer.mjs` sections 5 and 6.
- [x] Step 4: `-b laravel`, `-b express` and `-b fastapi` run the pinned generator on `<name>.openapi.json` and write
      `<dir>/<backend>/`; the two beta backends print the notice; `-b django` and an unknown backend exit 2 with the supported
      list; G-4 checks a generated Express and FastAPI project. Evidence: `tests/contract/public-commands.test.ts`; a local
      `verify-interop.mjs` run, 243 checks, 0 failed (`python-fastapi` with a status range is a second EXPECTED limit).
- [x] Step 5: the packed tarball runs the three commands in `verify:consumers` (`verify-cli-consumer.mjs`).

## Milestone

- [x] `import "apixa"` loads no new module, and the packed bin runs `export` without any generator peer installed. Evidence: the `bin-peers` and
      `facade-dist` rules of `check:architecture`; `verify-cli-consumer.mjs` section 6.
- [x] The bin and the project share one copy of Core. Evidence: `verify-cli-consumer.mjs` (the 404 error schema reaches
      the export).
- [x] The public exports change only by what this scope names (`check:api`: no export changed).
- [x] The public API page, architecture, contracts docs, roadmap, story and pointers describe the commands and say what is not public.

## Release gates (G-5 met; the rest not met, not claimed)

- [x] G-5 recorded as met in the Phase 3 plan (step 1).
- [ ] G-1 to G-3 and G-6 of the Phase 3 plan.
- [ ] Owner sign-off per step. Not inferred.
