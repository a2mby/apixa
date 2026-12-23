---
name: create-issues
description: "Investigate an area of the repository, verify findings against code and tests, and open deduplicated GitHub issues. Audit only: it never edits files, creates branches, commits, pushes, or opens pull requests"
---

The words after `/create-issues` name what to investigate: a package, a feature, a layout, a milestone, or "structure". This workflow discovers and documents work. It does not do the work.

## Boundaries

Allowed: read files, run read-only git, run tests and scripts that do not change tracked files, search GitHub issues, and create issues.

Never: edit a tracked file, create a branch, stage, commit, push, open a pull request, comment on, edit or close an existing issue, or merge anything. When a finding needs a fix, create the issue and tell the developer to run `ship-changes` with its URL. The repository's `apixa-delivery` rule applies.

Stop and ask what to investigate if the brief is empty.

## 1. Orient

Read `docs/context.md` and the Current folder in `versions/README.md`. Do not recap them. Follow the AGENTS.md rule to run `graphify query` before searching code. Run `git fetch origin` and read code from `origin/main` when the working tree is dirty or on another branch; cite the commit you read.

## 2. Investigate

Explore the requested area: implementation, tests, docs and examples that claim the behavior. For a structure or layout audit, run [references/structure-audit.md](references/structure-audit.md). Collect candidate findings: bugs, behavior the docs or types promise but the code lacks, inconsistencies between layers, missing error paths, untested behavior, architecture-rule violations, and debt that will cost the next change.

## 3. Verify every candidate

For each candidate, open the code and the tests that cover it and decide: confirmed, refuted or unverifiable.

- Confirmed needs evidence you can quote: `path:line`, a failing or missing test, or output of a read-only reproduction. Prove a suspected bug with a small script or test run from a temporary directory; do not leave files in the repo.
- Drop what is speculative, stylistic, already tracked, or contradicted by a test. List dropped candidates in the report with the reason. Do not file them.
- `git status --short` must be unchanged when you finish.

## 4. Check for duplicates

For each confirmed finding:

```bash
gh issue list --repo a2mby/apixa --state all --search "<keywords>" --json number,title,state,url --limit 20
```

Open the close matches with `gh issue view <number> --repo a2mby/apixa`. If an open or closed issue covers the same problem, do not file a second one. Report it as a duplicate with its URL. Do not comment on it, edit it, or reopen it.

## 5. Create the issues

One issue per independent problem. Group findings only when they share a root cause and one fix. The title names the outcome ("Reject an empty `path` in `defineApi`"), not the symptom or the area. Labels: `bug`, `enhancement`, `documentation`, or `task` for debt and maintenance. Body, in this order:

```markdown
## Problem

What is wrong or missing, in two or three sentences.

## Evidence

- `path/to/file.ts:LINE` — what the code does.
- `tests/path/name.test.ts:LINE` — what is or is not covered.
- Output of any reproduction.

## Affected files

- `path/to/file.ts`

## Expected behavior

## Actual behavior

(Omit for missing behavior with no current output.)

## Reproduction

(Numbered steps or a minimal snippet. Omit when not applicable.)

## Acceptance criteria

- [ ] Observable, testable outcomes.

## Suggested tests

- `tests/<area>/<name>.test.ts` — case and expectation. Use a fake or injectable `Transport`.

## Technical context

Relevant ADR, version scope, public-API implications, and constraints a fixer must respect.

Found by an audit of `<area>` at `<short commit>`.
```

Create each issue:

```bash
gh issue create --repo a2mby/apixa --title "<outcome>" --label "<label>" --body "$(cat <<'EOF'
<body>
EOF
)"
```

"Affected files" is the Touches list `ship-changes` will use, so list every file a fix must change, tests included. If a finding falls in the active version's Out scope, say so in the issue.

## 6. Report

Send a table of created issues: URL, title, label, and one line of evidence with `path:line`. Then list duplicates found (with URLs), candidates dropped (with reasons), and anything you could not verify. End with the next step: `ship-changes` with the issue numbers to implement them. Nothing was changed in the repository.
