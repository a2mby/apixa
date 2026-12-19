# v3.7.0 — Acceptance criteria

Only check a criterion when a test or a recorded run is the evidence.

## Per step

- [ ] Step 1, G-5: a resource or operation named `__proto__`, `constructor` or `prototype` is a `ConfigError` in `defineApi()` and
      `defineApis()`; a path-parameter value of `.`, `..`, `%2e`, `%2e%2e` or `.%2E` is a `ValidationError` and no request is sent; a
      literal `{id}` and `%2e%2e` inside a longer value are encoded. The PRE-1 and PRE-2 tests failed on `main` first.
- [ ] Step 2: no generated file imports `@apixa/`; a generated module type-checks against `apixa` alone.
- [ ] Step 3: `apixa validate` and `apixa generate` behave as the scope says; with an optional peer missing, `generate` names it and
      exits 1, and `validate` and `export` still run.
- [ ] Step 4: `-b laravel`, `-b express` and `-b fastapi` run the pinned generator on `<name>.openapi.json` and write
      `<dir>/<backend>/`; the two beta backends print the notice; `-b django` and an unknown backend exit 2 with the supported
      list; G-4 checks a generated Express and FastAPI project.
- [ ] Step 5: the packed tarball runs the three commands in `verify:consumers`.

## Milestone

- [ ] `import "apixa"` loads no new module, and the packed bin runs `export` without any generator peer installed.
- [ ] The bin and the project share one copy of Core.
- [ ] The public exports change only by what this scope names (`check:api`).
- [ ] The public API page, architecture, contracts docs, roadmap, story and pointers describe the commands and say what is not public.

## Release gates (not met, not claimed)

- [ ] G-5 recorded as met in the Phase 3 plan (step 1).
- [ ] G-1 to G-3 and G-6 of the Phase 3 plan.
- [ ] Owner sign-off per step. Not inferred.
