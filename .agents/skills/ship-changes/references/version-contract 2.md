# Milestone work in `ship-changes`

Read when the brief starts a new milestone or implements the Current one. Hard stops live in the `apixa-core` rule; do not restate them here.

## Implement the Current version

1. Read `versions/README.md`, then the Current folder's four files and `docs/context.md`. If there is no Current version, stop and say a milestone must be started first.
2. Follow `implementation-plan.md` in order. Skip a step only with a note in chat and in the plan or acceptance file.
3. Stay inside `scope.md` In. If the brief asks for Out, stop and name it; suggest a new milestone or a roadmap change.
4. Reshape existing Core files before adding files. Do not add packages unless scope says so.
5. Keep public exports minimal and honest. Update internal verification fixtures under `tests/` and, when a public API they use changes, the starters under `templates/`, to implemented API only.
6. Add or adjust tests with a fake or injectable `Transport`. Check off `acceptance-criteria.md` items only when evidence exists (tests, typecheck, example).
7. When the milestone advances or completes, add a `docs/story.md` entry. Update living docs only if principles or architecture changed.
8. Report the version, the plan step, and the unchecked acceptance criteria that remain.

## Start a milestone `vX.Y.Z`

The brief gives `X.Y.Z` and an optional goal. Stop and ask if the version is missing or malformed, if `versions/vX.Y.Z/` already exists, or if asked to stub several future versions. Create exactly one folder; this is a normal outcome with its own issue, branch and pull request. Do not write package code in it.

Read `docs/context.md`, `docs/roadmap.md` and `versions/README.md`. Copy the shape and tone of `versions/v0.1.0/` and fill all four files with real content:

- `context.md`: goal for this release, what success looks like, principles that bind it, what is out.
- `scope.md`: explicit In and Out tables; the package list matches reality; no new packages unless the roadmap bullet requires them.
- `implementation-plan.md`: ordered smallest path, design decisions to lock, file touch list, explicit non-steps.
- `acceptance-criteria.md`: checkboxes that can gate "done": API, runtime, constraints, docs, tests, sign-off.

Then update pointers: set Current in `versions/README.md`, point the banner at the top of `docs/context.md` at the new folder, make sure `docs/roadmap.md` has a matching heading, and add a kickoff entry to `docs/story.md`.
