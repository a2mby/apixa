# Structure audit

Use when `create-issues` is asked to audit layout. Read `docs/conventions.md`, `versions/README.md`, `.ai/rules/apixa-core.md`, and the trees under `docs/`, `versions/`, `packages/`, `templates/` and `tests/`. Check each item and file an issue for every failure; passes go in the report only.

1. Living docs present: `context.md`, `architecture.md`, `roadmap.md`, `conventions.md`, `story.md`, `decisions/` with at least ADRs 001–002.
2. No duplicate living `context.md` at the repo root.
3. `versions/README.md` names exactly one Current version.
4. The Current version folder has all four filled files: `context.md`, `scope.md`, `implementation-plan.md`, `acceptance-criteria.md`.
5. No empty future version folders (missing or stub-only files).
6. Only packages that belong today exist under `packages/` (`core`, `mocking`, `react`, `validation`, private `internal/shared`) unless a version scope says otherwise.
7. `templates/README.md` lists every starter under `templates/`; no lockfiles, `node_modules/` or unrequested apps inside it; `manual-testing/` is gitignored.
8. `tests/` exists with a README.
9. The `docs/context.md` milestone banner points at the Current version folder.
10. Planned packages are documented as future, not created early.
11. Agent configuration: `pnpm ai:check` passes, and every skill and role named in docs and instructions exists.
