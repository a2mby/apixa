---
name: ship-changes
description: "Turn requested work or existing local changes into issues, branches and pull requests that target main, then stop. Never merges: the owner reviews and merges"
---

The words after `/ship-changes` are the brief. This workflow ends when pull requests are open. The invocation authorizes creating issues, branches, commits, pushes and pull requests that target `main`, and nothing beyond that. No agent merges a pull request; read the `apixa-delivery` rule and follow it throughout. Do not ask for a yes before starting.

## Pick the mode

Run `git status --short`, `git branch --show-current` and `git fetch origin`. Read `docs/context.md` and the Current folder in `versions/README.md`; do not recap them.

- **Mode A, requested work.** The brief describes a feature, fix, refactor, task, issue numbers, or a milestone to start or implement. Unrelated dirty files stay untouched and unstaged.
- **Mode B, existing changes.** The brief is empty, or says to ship what is already in the working tree.

Stop if Mode B has nothing to ship. Stop and name the branch if you are on a non-`main` branch with commits that are not on `origin/main`; do not build on it.

The brief asks for something in the active version's Out scope: say so in the issue and in chat, and stop before implementing. The hard stops in `apixa-core` always apply. Milestone work (starting `vX.Y.Z`, implementing the Current version) follows [references/version-contract.md](references/version-contract.md).

## Organize the outcomes

Split the work into independent outcomes and decide, per outcome, what gets its own issue, branch and pull request.

- One issue, one branch and one pull request per independently reviewable outcome. A diff that solves three separate things becomes three of each.
- Keep tightly coupled work together when splitting would make review or testing worse: an outcome that needs another's code, a behavior change with its tests and docs, or a file that serves two outcomes and cannot be split by patch. Never stack a branch on an unmerged branch.
- Do not create issues or pull requests to hit a count. One outcome gets one of each.

Name each outcome by what it achieves: "Require explicit kind on custom operations", not "Updates".

## Issues

Reuse an issue the user named: `gh issue view <number> --repo a2mby/apixa --json state,title,body`. Follow its Touches, Tests and acceptance criteria. Stop if it is closed or already has an open pull request.

Otherwise create one per outcome before its branch:

```bash
gh issue create --repo a2mby/apixa --title "<outcome>" --label "task" --body "$(cat <<'EOF'
Asked for: <the brief, unchanged; for Mode B: ship the current working-tree changes>

Active version: vX.Y.Z

<One or two sentences on the problem.>

<One or two sentences on the outcome.>

Touches:

- path/to/file

Tests:

- tests/<area>/<name>.test.ts — <behavior covered>
EOF
)"
```

Touches lists every file the outcome edits, including `docs/story.md` and any docs it updates. Tests are required for any change to runtime behavior, public API, caller-visible types, error paths, URL/body/headers or operation generation: name files and behaviors, using a fake or injectable `Transport`. Write `Tests: none (no functional change)` only for docs-only or process-only outcomes, and say why. Use label `task` unless an existing issue says otherwise.

## Mode A: requested work

1. Investigate the implementation the brief touches. Use `graphify query` first, as AGENTS.md requires. Read the active version's `scope.md`, `implementation-plan.md` and `acceptance-criteria.md`.
2. Create or reuse the issues, then for each outcome in dependency order follow **Branch**, **Implement**, **Verify**, **Commit and push**, **Open the pull request**. Every branch starts from latest `origin/main`.
3. Implement: reshape existing modules before adding files, keep public exports minimal and honest, and update tests, docs and starters that describe changed behavior. Examples and docs show implemented API only. After code changes run `graphify update .`.

## Mode B: existing changes

1. Read the complete diff, not file names: `git diff HEAD` and the content of untracked files. Understand what changed and why.
2. Never ship secrets (`.env*`, credentials, tokens), an unrelated lockfile, caches, build output, generated graphs or local tool state (`graphify-out/`, `.codex/` runtime files, `dist/`, `.next/`, `*.tsbuildinfo`, `.local-pack/`), or anything the diff does not explain. Leave them unstaged and list them in the report. A tooling or config file ships only when the diff shows it was written on purpose.
3. Assign each remaining file to exactly one outcome. Create the issues.
4. Back up before switching branches, outside the repository:

   ```bash
   BACKUP="$(mktemp -d)"
   git diff HEAD --binary > "$BACKUP/tracked.patch"
   git ls-files --others --exclude-standard -z | tar --null -T - -czf "$BACKUP/untracked.tgz"
   ```

5. For each outcome in dependency order follow **Branch**, **Verify**, **Commit and push**, **Open the pull request**. The dirty tree comes with you and the other outcomes' files stay dirty, unstaged, until their turn. Stop and name the files if a branch switch would overwrite them (local `main` is behind).
6. Complete the missing pieces each issue lists: tests, docs and story entry. A file that two outcomes need either joins both outcomes in one pull request, or is split with a filtered patch applied by `git apply --cached`. Never `git add -A` or `git add .`.

## Branch

```bash
git switch --no-track -c task/<N>-<slug> origin/main
```

`<N>` is the issue number (the lowest, for one pull request closing several). The slug is short, lowercase and hyphenated. If `origin/main` moved after you branched, run `git fetch origin && git rebase origin/main` before pushing; stop and name the files on conflict. Update branches by rebase, never by merge.

## Verify

Run from the repo root and stop on any failure. Do not hide one with `any`, `@ts-ignore`, a weakened assertion or a skipped test. Report exactly what failed.

| Changed                                              | Run                                                                                |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Docs only                                            | `npm run format`                                                                   |
| `.ai/`, `.agents/`, `AGENTS.md`                      | `corepack pnpm ai:sync`, then `corepack pnpm ai:check` and `corepack pnpm ai:test` |
| Source or tests                                      | `corepack pnpm typecheck` and `corepack pnpm test`                                 |
| Package boundaries, exports, build output            | add `corepack pnpm build`, `check:architecture`, `check:api`                       |
| Published package behavior or consumer-visible types | add `corepack pnpm verify:consumers`, or `corepack pnpm verify`                    |

State every check you skipped and why.

## Commit and push

Follow the format rule: `npm run format`, then stage explicit paths for this outcome and check that nothing else is staged.

```bash
git add -- <paths of this outcome>
git diff --cached --name-only
git commit -m "$(cat <<'EOF'
type: why

Why this change exists. #N
EOF
)"
git push -u origin HEAD
```

Subject is `type: why`, present tense, under 72 characters, no trailing period; types are `feat`, `fix`, `docs`, `test`, `refactor`, `chore`. Use `--force-with-lease` only on your own task branch after a rebase.

Add a `docs/story.md` entry (newest first, never edit an old one) only when the outcome advances a milestone or changes direction, as `apixa-core` says. Story entries from parallel pull requests touch the same lines: put each in the pull request it describes and tell the owner the later ones will need a rebase. Check off acceptance criteria only with evidence.

## Open the pull request

One per outcome, targeting `main`:

```bash
gh pr create --repo a2mby/apixa --base main --head task/<N>-<slug> --title "<outcome>" --body "$(cat <<'EOF'
Closes #N

## Summary
- What changed, one line per point.

## Verification
- Commands run and their results; anything skipped, and why.

## Remaining work
- Follow-ups, or none.

The owner reviews and merges.
EOF
)"
```

`Closes #N` is correct: it fires when the owner merges. Do not wait on checks to merge, and do not enable auto-merge.

## Stop after the pull request

Stop once the last pull request is open. Do nothing further to GitHub: no merge, no auto-merge, no closing issues, no deleting branches, no tags, no release, no publish, no deploy. Run `git status --short` and leave anything unshipped alone.

Report: issue URLs; branch names; pull request URLs; verification results with commands; files left unshipped and why; remaining work; and that the owner merges. Say plainly if a check was skipped or a file serves more than one outcome.
