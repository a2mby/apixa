---
name: publish-library
description: >-
  Release the unscoped Apixa npm package to the latest dist-tag. Use only when
  the owner requests to publish/release Apixa. Verify the owner-merged main
  locally and on GitHub CI, publish exactly one package, and verify npm. Never
  merges: unmerged prerequisites are a blocker to report.
---

# Publish Apixa (command-driven, low-context)

Run commands; inspect **exit codes and short error excerpts only**. Do not read the entire codebase, narrate routine successes, perform broad audits, or repeat completed tests. One concise final report. Never assume a queued publish is successful.

Authoritative versioning policy and release checklist: `docs/guides/contributing/publish-a-release.md`.

## Invariants

- Repository `a2mby/apixa`; publish **only** unscoped root `apixa` to `latest` (never `next`, `beta`, recursive, a workspace, or an `@apixa/*` scope). Require `package.json` `name === "apixa"`, `private !== true`, `publishConfig.tag === "latest"` and `publishConfig.access === "public"`. All implementation workspace packages must have `private: true`.
- Follow the versioning policy linked above. Preserve historical prerelease artifacts and require explicit approval for the next stable version.
- **This workflow never merges, pushes to `main`, or edits tracked files.** Every pull request it depends on is merged by the owner before it starts (see the `apixa-delivery` rule).
- Never skip a failing gate, use `--force`, expose credentials, alter npm ownership, change branch protections, or publish with untracked or untested source changes.
- Stop and report for: unmerged prerequisites, actual product defects, API/architecture changes, failing tests or checks, an unclean tree, unexpected npm tags, unverified permissions, security concerns, and any unclear release/version decision. Ask once, then resume at the failed step when answered.
- The only automatic fix is retrying a proven transient CI or network failure once. Do not alter tests to make them green.

## Procedure

1. **Inspect briefly:** `git status --short --branch; git fetch origin --prune; gh auth status; npm whoami`. Abort if wrong repo, missing access, unexpected dirty files, secrets (`.env*`, auth-bearing `.npmrc`, tokens), or conflicting work.
2. **Require owner-merged prerequisites:** `git switch main && git pull --ff-only origin main`, then require a clean tree. List open pull requests with `gh pr list --repo a2mby/apixa --state open --json number,title,headRefName,url`. If the release version bump, changelog, or any pull request the release needs is not merged into `main`, **stop**. Report each blocker with its URL and tell the owner to merge it, or to run `ship-changes` to open the missing release pull request and merge it, then re-invoke this workflow. Do not merge, rebase onto, or push to `main` yourself.
3. **Decide release version:** Read the root manifest, current npm dist-tags and published versions. Apply the policy linked above and require an approved, previously unpublished numeric version that is already on `origin/main`.
4. **Local gate:** `corepack pnpm install --frozen-lockfile && corepack pnpm verify && corepack pnpm verify:publish`. The last command is read-only and must validate root-only tarball, npm rights and a `latest` dry-run. `git status --porcelain` must remain clean afterward. If any check fails or changes a tracked file, stop and report it; the fix goes through `ship-changes` and the owner's merge, then restart from step 2.
5. **GitHub CI gate:** Record `SHA=$(git rev-parse HEAD)`. Use `gh run list --repo a2mby/apixa --workflow ci.yml --commit "$SHA" --json databaseId,headSha,status,conclusion` then `gh run watch <run-id> --repo a2mby/apixa --exit-status` if in progress. Require **success for this exact SHA** and both CI `verify` matrix jobs (Node 22 and 24): inspect `gh run view <run-id> --repo a2mby/apixa --json headSha,conclusion,jobs`. Never rely on a green check for a previous commit, branch, or PR alone. Do not proceed if runs/jobs are missing or cancelled.
6. **Publish exactly checked contents:** Confirm clean SHA, `npm whoami`, and publishing permission again. Create an isolated directory with `RELEASE_TMP=$(mktemp -d)`; run `corepack pnpm pack --pack-destination "$RELEASE_TMP"` from the repo **root**. Set `TARBALL="$RELEASE_TMP/apixa-$(node -p "require('./package.json').version").tgz"`. Inspect packed `package/package.json` for `name`, `version`, `publishConfig`, files and zero private workspace dependencies. Publish _that exact tarball_ with `npm publish "$TARBALL" --tag latest --access public`. Clean up the temporary directory after verification. If npm requires interactive 2FA or new authentication, hand it to the owner; do not solicit or print credentials in chat. Never retry a publication blindly: first check if the exact version is already live.
7. **Confirm registry result:** `npm view apixa@<version> version --json`; `npm dist-tag ls apixa`; `npm view apixa@latest version --json`. Require the exact new version to exist and `latest` to point to it. Smoke-check fresh `npm install apixa@latest` in an empty temp project if feasible. If npm publish returned success but registry lookup is temporarily stale, report **"publish accepted; registry visibility not yet confirmed"**, not "everything okay" or "in npm's queue". Retry a short bounded lookup, then stop with that honest status.
8. **Finish:** Do not close issues; `Closes #N` closed them when the owner merged, and leftovers are the owner's. Create a git tag or GitHub release only if the owner asked for one in this request. Output five lines max: version + `latest` status; SHA; local checks; Node 22/24 CI; npm URL and any outstanding blockers or open issues. No new milestone is created automatically.

## Command usage

Use `gh`, `git`, `corepack pnpm`, `npm`, `node` and `tar`. Prefer `--json`/`--jq` and quiet commands to reading huge logs. Limit routine retries to one. Finish in the active session or state the exact blocker.
