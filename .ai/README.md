# Apixa AI configuration

Define shared instructions once, then run `pnpm ai:sync`. This system configures coding agents; it does not configure the Apixa SDK or authorize shipping work.

## Ownership and layout

```text
AGENTS.md                         generated common repository instructions
CLAUDE.md                         generated @AGENTS.md import
GEMINI.md                         generated @AGENTS.md import
.ai/
  config.json                     canonical source locations, adapters, native-file exclusions
  rules/*.md                      canonical engineering policies with activation metadata
  agents/*.md                     canonical architect/implementer/reviewer/tester roles
  adapters/{provider}.mjs          provider discovery contracts and renderers
  adapters/common.mjs              shared adapter rendering helpers
  scripts/sync.mjs                 validation, planning, ownership and synchronization
  generated.json                  generated file hashes and modes; do not hand-edit
  README.md                       this guide
.agents/skills/{name}/SKILL.md     canonical, real Agent Skills directories
.cursor/rules/*.mdc               generated activation adapters
.cursor/commands/*.md             generated workflow wrappers
.claude/skills/{name}/             generated real copies, including supporting resources
.claude/agents/*.md                generated native subagents (also discovered by Cursor)
.claude/settings.json              native; preserved
.codex/agents/*.toml               generated native standalone agents
.codex/hooks.json                 native; preserved
.gemini/commands/*.toml            generated workflow and same-session role wrappers
.opencode/commands/*.md            generated workflow wrappers
.opencode/agents/*.md              generated native subagents
scripts/sync-agent-rules.sh        compatibility launcher for the new repository-local sync
tests/ai/                        migration, filesystem and consistency tests
```

Layout diagrams that show `.ai/config.yaml` or a `.ai/commands/` store describe an older sketch, not this implementation. `config.json` deliberately uses built-in JSON parsing rather than adding a YAML dependency for a single manifest; skill, role and rule metadata remains YAML frontmatter. There is no separate `.ai/commands/` workflow store: the full command instructions live in `.agents/skills/`, while thin command templates live in adapters. There is no `.codex/config.toml` unless the owner needs native runtime settings; standalone agent files and skills do not require one. Prefer the table above over any external diagram when they disagree.

Edit `.ai/rules/`, `.ai/agents/` or `.agents/skills/`. Generated provider files are checked-in compatibility artifacts, never authoritative copies. The manifest permits safe updates and removal of individual obsolete owned files; it does not replace directories. Preserve native runtime configuration in its provider's own format. Sync never installs tools, configures a model, changes permissions, copies MCP credentials or writes to a home directory. It reuses the repository's existing Prettier dependency for stable Markdown output; no dependency or lockfile change is needed.

## Workflows

Two primary workflows handle most development work. Specialized skills exist only where they solve a separate problem.

| Skill             | Use it to                                                                                     | It ends when                                         |
| ----------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `create-issues`   | Investigate an area, verify each finding against code and tests, and file deduplicated issues | Issues are created. It never edits files or branches |
| `ship-changes`    | Implement a request, or ship changes you already made, as issues, branches and pull requests  | Pull requests that target `main` are open            |
| `publish-library` | Publish the root `apixa` package, only when the owner asks for a release                      | npm shows the version, or it reports a blocker       |

```text
create-issues  ->  issues  ->  ship-changes  ->  pull requests  ->  owner reviews and merges
                                                                        |
                                                  owner asks for a release: publish-library
```

- **Requested work (Mode A).** `/ship-changes add a retry limit to createFetchTransport` investigates, creates or reuses issues, branches from latest `origin/main`, implements with tests, verifies, commits, pushes and opens pull requests. `/ship-changes #12 #15` ships existing issues, for example ones `create-issues` filed.
- **Existing changes (Mode B).** `/ship-changes` with no brief reads the whole diff, leaves secrets, generated output and local artifacts unshipped, groups the rest into outcomes, and opens one issue, branch and pull request per independent outcome. It stages explicit paths, never everything.
- **Organization.** One issue, one branch and one pull request per independently reviewable outcome. Tightly coupled work shares a branch. Branches start from latest `main` and are never stacked on each other.
- **Why agents stop after the pull request.** Review and merge are the owner's decision. No skill, role or rule may merge, enable auto-merge, push to `main`, close issues, delete branches, tag, publish (other than `publish-library` on request) or deploy. The `apixa-delivery` rule states this once for every provider through `AGENTS.md`.
- **Releases.** Merging the release pull request is the owner's step. `publish-library` then verifies the owner-merged `main`, publishes, and checks npm. If a prerequisite is not merged it stops and names the blocker; it never merges one.

Enforcement: `pnpm ai:test` (`tests/ai/workflow-policy.test.mjs`) checks the exact skill inventory, canonical-to-generated consistency, that no skill, role, rule, provider output, native permission list or `.github` file can merge, that `ship-changes` runs nothing mutating after `gh pr create`, that `create-issues` runs only read-only commands and `gh issue create`, and that `publish-library` stops on unmerged prerequisites. These tests guard the text agents read. They cannot stop a tool call at runtime, so repository permissions (branch protection, a `deny` entry for merge commands in your own provider settings) remain the owner's decision; sync does not touch native settings.

## Compatibility matrix

N = native mechanism; G = generated adapter; P = partial equivalence; U = unsupported by this integration. “Preserved” means the sync does not author, translate or overwrite that runtime configuration; it does not imply that a runtime feature was exercised.

| Provider          | Rules                                                     | Skills                            | Commands                                      | Subagents                                                         | Settings     | Hooks                                           | MCP                                      |
| ----------------- | --------------------------------------------------------- | --------------------------------- | --------------------------------------------- | ----------------------------------------------------------------- | ------------ | ----------------------------------------------- | ---------------------------------------- |
| Cursor            | N/G: `AGENTS.md`, MDC activation                          | N: `.agents/skills`               | G: Markdown wrappers                          | N/G: `.claude/agents` compatibility                               | N, preserved | N, preserved                                    | N, preserved                             |
| Codex CLI 0.166.0 | N: `AGENTS.md`; P: explicit conditional references        | N: `.agents/skills`               | N: `$name`; U: matching custom slash commands | N/G: `.codex/agents/*.toml`                                       | N, preserved | N: existing `hooks.json` preserved              | N: native TOML preserved                 |
| Claude Code       | G: `CLAUDE.md` import; P: explicit conditional references | N/G: `.claude/skills` copies      | N: `/name` through skills                     | N/G: `.claude/agents/*.md`                                        | N, preserved | N: existing settings hooks preserved            | N: `.mcp.json`/native settings preserved |
| Gemini CLI        | G: `GEMINI.md` import; P: explicit conditional references | N: `.agents/skills` alias         | G: TOML wrappers                              | P: `/role-name` in current session; U: generated native subagents | N, preserved | N, preserved                                    | N: native settings preserved             |
| OpenCode V2       | N: `AGENTS.md`; P: explicit conditional references        | N: `.agents/skills` compatibility | G: Markdown wrappers                          | N/G: `.opencode/agents/*.md`                                      | N, preserved | P: plugin lifecycle; U: shared hook translation | N: native config preserved               |

No runtime sandbox is implemented by role prose. Roles inherit native permissions, approval rules and available tools. Experimental Gemini subagents are intentionally not enabled. OpenCode V1 configuration and singular legacy directories are not generated; install a documented V2 release or adapt its renderer after verifying that version's official contract.

## Discovery and invocation

Four shared skills are canonical directories under `.agents/skills/`: `create-issues`, `ship-changes`, `publish-library`, `frontend-engineering`. [Workflows](#workflows) explains the first two; `publish-library` is the only release-authorizing workflow and is separate from them; `frontend-engineering` is independent architecture guidance for frontend code.

| Provider    | Skill discovery                                                 | Exact invocation of ship-changes                                                      |
| ----------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Cursor      | `.agents/skills`; command wrappers under `.cursor/commands`     | `/ship-changes`                                                                       |
| Codex       | `.agents/skills` from working directory up to repository root   | `$ship-changes`                                                                       |
| Claude Code | generated `.claude/skills/ship-changes/SKILL.md`                | `/ship-changes`                                                                       |
| Gemini CLI  | `.agents/skills` workspace alias; command in `.gemini/commands` | `/ship-changes` (generated command); natural-language requests can activate the skill |
| OpenCode V2 | `.agents/skills` compatibility; command in `.opencode/commands` | `/ship-changes` (generated command)                                                   |

Workflow prose uses slash names. On Codex, the same named workflow is invoked with `$name`; all arguments, stop conditions and operational steps still apply. Native skill activation alone does not grant permission to commit, push, open a pull request or publish: those steps require the explicit workflow request the skill describes. No invocation, on any provider, authorizes merging; see [Workflows](#workflows). A configuration audit is not a shipping invocation.

Gemini forwards `{{args}}`; OpenCode forwards `$ARGUMENTS`; Cursor and Claude use their invocation's request/arguments. Wrappers ask the agent to read the complete canonical skill. The legacy full instructions no longer reside in Cursor commands. Claude has no generated duplicate command files because its native skills already expose `/name`.

Cursor can also discover Claude's skill and role directories. Its compatibility precedence handles same-named skill copies; this integration avoids another `.cursor/skills` or `.cursor/agents` copy. Codex uses only the real canonical root. Gemini prefers `.agents/skills` over its `.gemini/skills` alias. OpenCode gives the shared compatibility location precedence over Claude copies unless an explicitly configured provider skill overrides it. Sync rejects known shadow definitions under alternative project discovery roots for managed workflow/role names. Global and organizational configuration remains outside its control.

## Rule activation

Rule descriptions, glob strings and `alwaysApply` flags live in `.ai/rules/*.md` and generated MDC metadata.

| Canonical rule       | Original activation                                                         | Integration                                                                   |
| -------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `apixa-core`         | `alwaysApply: true`, no globs                                               | Body in `AGENTS.md`                                                           |
| `apixa-examples`     | `alwaysApply: true`, `templates/**/*,tests/fixtures/**/*`                   | Body in `AGENTS.md`; still always-on (Cursor ignores globs when true)         |
| `apixa-delivery`     | `alwaysApply: true`, no globs                                               | Body in `AGENTS.md`; the no-merge policy and format-before-commit rule        |
| `apixa-architecture` | false; `packages/**/*,scripts/**/*,docs/architecture.md,docs/public-api.md` | Conditional table in `AGENTS.md`; full body in matching MDC adapter           |
| `apixa-docs`         | false; `docs/**/*,versions/**/*`                                            | Conditional table and full MDC body                                           |
| `apixa-packages`     | false; `packages/**/*,tests/**/*`                                           | Conditional table and full MDC body                                           |
| `graphify`           | Existing repository-wide `AGENTS.md` section                                | Body in `AGENTS.md`; preserves its superset of the former CLAUDE instructions |

For always-on Cursor rules, MDC keeps activation metadata but points to the common instructions already loaded through `AGENTS.md`, avoiding a second body injection. Conditional rules are referenced by exact repository-relative file patterns in `AGENTS.md`: read the rule before reading, editing or reviewing matching files. This is an explicit instruction mechanism, not an automatic glob engine outside Cursor. Nested `AGENTS.md` files would not accurately represent the original cross-directory/exact-file patterns, so this integration does not generate approximate scopes or turn conditional policies into unconditional text. Claude and Gemini import only `AGENTS.md`, avoiding recursive imports and the former duplicate graphify block.

## Create a skill

Create a real `.agents/skills/<name>/` directory and a complete `SKILL.md`:

```markdown
---
name: audit-fixtures
description: "Audit fixture coverage when the user requests a fixture review"
---

Read the applicable repository instructions and fixture contract. Inspect the
requested fixtures and report missing coverage with evidence. Do not alter data
unless the request includes corrections.
```

Names must match the directory, use lowercase letters/digits separated by single hyphens, and be at most 64 characters. Descriptions are required, nonempty and at most 1024 characters. Put real instructions in the body. Add scripts, references or assets inside the skill when needed; real files and executable modes are propagated to Claude. Other providers load those supporting resources directly from the canonical directory. Use repository-relative paths for shared project references and skill-relative paths for bundled resources.

The validator deliberately supports a portable YAML subset: flat scalar fields and literal/folded multiline strings. Skill fields are `name`, `description`, `license`, `compatibility` (1–500 characters), `allowed-tools`, and an optional two-space-indented `metadata` string map; provider-specific UI/invocation metadata can live in supporting files and is copied intact. Mappings other than `metadata`, arrays, anchors and implicit numeric/null scalars are not a portable configuration interface here. Unsupported syntax fails clearly; use double-quoted JSON-compatible strings for punctuation. Do not assume every provider enforces `allowed-tools` or other optional skill fields identically. Runtime permissions remain native.

Run `pnpm ai:sync && pnpm ai:check && pnpm ai:test`. No per-provider edit is needed. A new skill must keep inside the delivery boundary: `pnpm ai:test` scans every skill, role, rule and provider output for merge-capable commands.

## Create a role

Create `.ai/agents/<role>.md` with `name`, `description` and a complete Markdown body. Derive responsibilities, allowed operations, expected output, engineering practices and verification from the project contract. Reference relevant canonical skills; do not invent SDK policies. Run sync.

Claude and OpenCode receive native Markdown subagent definitions; Cursor discovers the Claude-compatible definitions. Codex receives standalone TOML agents with `name`, `description` and `developer_instructions`, without model or permission overrides. Ask these agents to use the requested role through their native agent selector/delegation mechanism. Gemini's `/role-architect <request>` (and the other role names) reads the role in the current session. Codex or any future provider without compatible role discovery can always be asked to “read `.ai/agents/reviewer.md` and review this change in that role”; that fallback does not provide context isolation.

## Add a provider

Create `.ai/adapters/<provider>.mjs`, then add its name to `config.json`'s `adapters` list. Export:

- `capabilities`: explicit `discovery`, `skills`, `commands`, `rules`, `roles`, `settings`, `hooks`, `mcp`, `limitations` entries based on official documentation.
- `render({ skills, rules, roles, emit })`: emit deterministic repository-relative files. Definitions include metadata, complete body, canonical path and (for skills) supporting file bytes/modes. Use existing helper functions where useful.

No canonical rule or skill needs to change. Add provider-owned runtime filenames to `nativeFiles` when appropriate; renderers cannot emit into those paths, canonical sources or the manifest. Provider modules are trusted repository build code, not sandboxed plugins. Prefer native shared discovery to copies, avoid multiple same-named native definitions, and document unsupported features. Add integration tests and record runtime evidence or its absence. A new adapter test proves this path without editing the sync engine.

## Sync, check and safety

Prerequisites: the repository's documented Node >=22 and pnpm 9.15 tooling, with development dependencies installed. No global utility is required to run sync or its tests.

```sh
pnpm ai:sync     # validate, preflight, then create/update/remove owned artifacts
pnpm ai:check    # read-only: fail if generated files or manifest are stale
pnpm ai:test     # Node test runner; temporary fixtures, no agents/network required
pnpm test        # AI tests followed by the existing Vitest suite
pnpm verify      # AI consistency check plus all existing project checks
```

`scripts/sync-agent-rules.sh` remains a compatibility launcher and accepts `--check`. It no longer installs files under `~/.codex/prompts`. Old user-level `apixa-*` prompts previously installed by that script are not removed or refreshed by sync, and some of them still carry the retired merge workflows. Delete `~/.codex/prompts/apixa-*.md` and use `$name` skills instead.

Sync reports created, updated, unchanged, skipped native files, and removed obsolete owned files. The complete output plan is validated before writes. Paths cannot escape the repo. Canonical directories, supporting files, output files and all their in-repo parents must not be symlinks, including broken links. The one-time migration checked the exact three old link targets before unlinking them, after retaining originals and verifying the copied contents. Future sync refuses unexpected links rather than following or deleting them. Missing output directories are created; missing canonical sources fail.

Unowned files and modified generated files cause a conflict rather than being overwritten. Preserve the changes, move the intended shared content to the canonical source, then remove/reconcile the conflicting generated copy and rerun sync. Do not erase the manifest to bypass conflict detection. Removing a canonical skill removes only its hash-matching generated files; unrelated neighbors remain, and empty directories may remain. There is no destructive directory replacement. Native JSON is syntax-validated if present; native TOML/JSONC is preserved without reserialization and should be validated with its provider. Unrelated files are never formatting targets of sync.

The immutable `tests/ai/fixtures/legacy.json` records the original six rules, six commands, skill, root instructions and two native runtime files as migration evidence, not active instructions. Tests compare entire migrated bodies after only documented path relocations and Markdown formatting, as well as original activation metadata. Config's `adopt` hashes permit only the exact audited legacy generated files to be replaced on first sync. Do not add changed files to that list to bypass ownership checks.

## Diagnose discovery

1. Run `pnpm ai:check`; resolve stale artifacts and ownership conflicts first. Confirm `.agents/skills` is a real directory and every skill has its own valid `SKILL.md`.
2. Launch the CLI from this checkout or a supported descendant. Confirm workspace trust without changing global trust/approval settings automatically.
3. Restart provider sessions after adding skills. In Codex use `/skills` or its app-server `skills/list` API; confirm the returned path is this checkout's canonical skill. In Claude inspect the skill selector/slash commands and `/agents`; its stream-JSON initialization lists discovered `skills`, `slash_commands` and `agents`.
4. In Cursor inspect skills under Agent settings and type `/`; check rules under project settings. Its CLI `agent --mode ask` may require an interactive workspace-trust decision before discovery.
5. In Gemini run `gemini skills list --all`, `/skills reload` and `/memory show`; verify `GEMINI.md` imports the common instructions. Skill activation may require consent.
6. In OpenCode V2 inspect the skill tool and command/agent selectors; confirm the version uses the documented V2 paths. Native/global overrides can change discovery precedence.
7. If a hook fails, inspect its native file and executable independently. Existing graphify hooks use `/Users/asstorer/.local/bin/graphify`; that host-specific installation must exist on another machine. Sync preserves these commands rather than silently changing security boundaries. It does not install graphify globally.

## Official contracts consulted

Consulted 2026-11-12; versions and support can change independently of this repository.

- [Agent Skills specification](https://agentskills.io/specification)
- [Cursor skills](https://cursor.com/docs/skills), [rules](https://cursor.com/docs/rules), [subagents](https://cursor.com/docs/subagents)
- [OpenAI Codex skills](https://developers.openai.com/codex/skills), [custom subagents](https://developers.openai.com/codex/subagents) (current documentation redirects to ChatGPT Learn)
- [Claude Code skills](https://code.claude.com/docs/en/skills), [subagents](https://code.claude.com/docs/en/sub-agents)
- [Gemini skills](https://geminicli.com/docs/cli/skills/), [custom commands](https://geminicli.com/docs/cli/custom-commands/), [context imports](https://geminicli.com/docs/cli/gemini-md/)
- [OpenCode V2 skills](https://opencode.ai/docs/skills/), [commands](https://opencode.ai/docs/commands/), [agents](https://opencode.ai/docs/agents/), [instructions](https://opencode.ai/docs/instructions/)
