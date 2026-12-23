---
description: Agents open pull requests and stop; the owner merges. Format before committing.
alwaysApply: true
---

# Delivery: agents open pull requests and stop

## No agent or skill ever merges a pull request

Merging is the repository owner's job alone. This is an absolute restriction, not a preference.
No workflow, skill, role, prompt or CI file can authorize it, and neither can a phrase such as
"ship it", "land it" or "go ahead". If asked to merge, refuse, hand over the pull request URL, and
say the owner merges.

Agents may create issues, create branches, implement, commit, push, and open pull requests that
target `main`. Then they stop and report: issue URLs, branch names, pull request URLs,
verification results and remaining work.

Never do any of the following, by any tool, API, connector or GUI:

```text
gh pr merge, with any flag (--squash, --auto, --admin, --delete-branch)
the GitHub merge API or GraphQL mutations (mergePullRequest, enablePullRequestAutoMerge)
any connector or MCP tool that merges a pull request
auto-merge or a merge queue, in any form
git merge into any branch
git push to main, including HEAD:main
gh pr close, gh issue close, git push --delete (leave issues and branches for the owner)
git tag, gh release create, npm publish, or a deploy
```

Update a branch with `git rebase origin/main`. `Closes #N` in a pull request body is correct: it
fires when the owner merges. `publish-library` is the only workflow that may publish, and only when
the owner asks for a release; it never merges either.

## Format before committing

Before staging and committing (after rebasing onto latest `origin/main`):

1. Note `git status --short`, then run `npm run format` from the repo root (Prettier write over the whole tree).
2. Stage the files of the outcome you are shipping, plus any file Prettier changed that was clean before. Do not stage a file that belongs to a different outcome.
3. Stop for real (non-format) edits outside the issue's Touches list. Do not sneak in logic changes via format.

Run it every time, even when nothing looks dirty.
