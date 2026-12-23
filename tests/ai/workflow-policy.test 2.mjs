import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readdir, readFile, rm, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { synchronize, frontmatter, digest } from "../../.ai/scripts/sync.mjs";
import {
  fencedCommands,
  inlineCommands,
  scanAgentSurface,
  violations,
  FORBIDDEN_TOKENS,
} from "./helpers/workflow-policy.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (root, path) => readFile(resolve(root, path), "utf8");
const exists = (root, path) =>
  stat(resolve(root, path)).then(
    () => true,
    () => false,
  );

const SKILLS = ["create-issues", "frontend-engineering", "publish-library", "ship-changes"];
const ROLES = ["architect", "implementer", "reviewer", "tester"];
const RETIRED = [
  "apixa-workflow",
  "check-structure",
  "git-push",
  "implement-version",
  "plan-change",
  "start-version",
];

async function fixture(t) {
  const root = await mkdtemp(resolve(tmpdir(), "apixa-policy-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const path of [".ai", ".agents", ".github", ".claude", ".codex"])
    await cp(resolve(repo, path), resolve(root, path), { recursive: true });
  // Sync formats Markdown with the root Prettier configuration, so the fixture needs it.
  for (const path of ["AGENTS.md", "CLAUDE.md", "GEMINI.md", ".prettierrc.json", ".prettierignore"])
    await cp(resolve(repo, path), resolve(root, path));
  return root;
}

// Sync never removes directories, so retired skills can leave empty folders behind. Ignore those.
async function populated(root, path) {
  const names = [];
  for (const entry of await readdir(resolve(root, path), { withFileTypes: true }))
    if (
      !entry.isDirectory() ||
      (await readdir(resolve(root, path, entry.name), { recursive: true })).length > 0
    )
      names.push(entry.name);
  return names.sort();
}

async function treeDigest(root, dirs) {
  const out = {};
  async function visit(path) {
    for (const entry of (await readdir(resolve(root, path), { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const file = `${path}/${entry.name}`;
      if (entry.isDirectory()) await visit(file);
      else out[file] = digest(await readFile(resolve(root, file)));
    }
  }
  for (const dir of dirs) {
    if (!(await exists(root, dir))) continue;
    if ((await stat(resolve(root, dir))).isDirectory()) await visit(dir);
    else out[dir] = digest(await readFile(resolve(root, dir)));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// The detector itself: positive and negative samples.
// ---------------------------------------------------------------------------------------------

test("detector flags executable merge-capable operations", () => {
  for (const command of [
    "gh pr merge 12 --squash --delete-branch",
    "gh pr merge --auto",
    "gh pr close 3",
    "gh issue close 4",
    "gh api repos/a2mby/apixa/pulls/9/merge -X PUT",
    "gh api graphql -f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'",
    "gh api graphql -f query='mutation { enablePullRequestAutoMerge(input: {}) }'",
    "git merge origin/main",
    "git pull origin main",
    "git push origin HEAD:main",
    "git push origin main",
    "git push origin --delete task/1-x",
    "git push origin :task/1-x",
    "git branch -D task/1-x",
    "git tag v3.0.0",
    "gh release create v3.0.0",
    "npm publish ./apixa.tgz",
    "vercel deploy --prod",
  ])
    assert.ok(violations(command).length > 0, command);
});

test("detector allows delivery up to opening a pull request", () => {
  for (const command of [
    "git fetch origin",
    "git switch -c task/158-x origin/main",
    "git rebase origin/main",
    "git pull --ff-only origin main",
    "git add -- docs/a.md",
    "git commit -m 'docs: x'",
    "git push -u origin HEAD",
    "git push --force-with-lease origin HEAD",
    "git merge-base origin/main HEAD",
    "git tag --list",
    "gh pr create --repo a2mby/apixa --base main --head task/1-x --title x",
    "gh pr view 12 --json state",
    "gh issue create --repo a2mby/apixa --title x",
    "gh api repos/a2mby/apixa --jq .allow_auto_merge",
  ])
    assert.deepEqual(violations(command), [], command);
  assert.deepEqual(violations("npm publish ./apixa.tgz", { allowPublish: true }), []);
  assert.ok(violations("gh pr merge 1", { allowPublish: true }).length > 0);
});

test("detector reads fenced shell, skips heredoc bodies and prose, and sees inline commands", () => {
  const document = [
    "The owner runs gh pr merge when ready. Agents never merge.",
    "",
    "```text",
    "gh pr merge, with any flag",
    "```",
    "",
    "```markdown",
    "Run `gh pr merge` here.",
    "```",
    "",
    "```bash",
    "gh pr create --title t --body \"$(cat <<'EOF'",
    "gh pr merge 1",
    "EOF",
    ')"',
    "git push -u origin HEAD \\",
    "  && git rebase origin/main",
    "```",
    "",
    "Use `git merge origin/main` or `npm run format`.",
  ].join("\n");
  const fenced = fencedCommands(document);
  assert.ok(fenced.some((command) => command.startsWith("gh pr create")));
  assert.ok(fenced.includes("git rebase origin/main"));
  assert.ok(!fenced.some((command) => command.includes("gh pr merge")));
  assert.deepEqual(inlineCommands(document), ["git merge origin/main", "npm run format"]);
  assert.ok(fenced.flatMap((command) => violations(command)).length === 0);
  assert.ok(inlineCommands(document).flatMap((command) => violations(command)).length > 0);
});

// ---------------------------------------------------------------------------------------------
// The repository.
// ---------------------------------------------------------------------------------------------

test("only the intended workflow skills and roles exist", async () => {
  assert.deepEqual((await readdir(resolve(repo, ".agents/skills"))).sort(), SKILLS);
  assert.deepEqual(
    (await readdir(resolve(repo, ".ai/agents"))).map((name) => name.replace(/\.md$/, "")).sort(),
    ROLES,
  );
  const rules = (await readdir(resolve(repo, ".ai/rules"))).sort();
  assert.ok(rules.includes("apixa-delivery.md"));
  assert.ok(!rules.includes("apixa-git-push-format.md"));
  for (const name of SKILLS) {
    const definition = frontmatter(await read(repo, `.agents/skills/${name}/SKILL.md`));
    assert.equal(definition.metadata.name, name);
    assert.ok(definition.metadata.description.length > 20);
  }
});

test("canonical sources and every provider output are synchronized", async () => {
  await synchronize(repo, { check: true });
  for (const name of SKILLS) {
    const canonical = await treeDigest(repo, [`.agents/skills/${name}`]);
    const claude = await treeDigest(repo, [`.claude/skills/${name}`]);
    assert.deepEqual(
      Object.values(claude),
      Object.values(canonical),
      `${name}: Claude copy must equal the canonical directory`,
    );
    assert.ok(await exists(repo, `.cursor/commands/${name}.md`), name);
    assert.ok(await exists(repo, `.gemini/commands/${name}.toml`), name);
    assert.ok(await exists(repo, `.opencode/commands/${name}.md`), name);
  }
  assert.deepEqual(await populated(repo, ".claude/skills"), SKILLS);
  assert.deepEqual(
    (await readdir(resolve(repo, ".cursor/commands"))).sort(),
    SKILLS.map((name) => `${name}.md`),
  );
  assert.deepEqual(
    (await readdir(resolve(repo, ".opencode/commands"))).sort(),
    SKILLS.map((name) => `${name}.md`),
  );
  assert.deepEqual(
    (await readdir(resolve(repo, ".gemini/commands"))).sort(),
    [...SKILLS.map((name) => `${name}.toml`), ...ROLES.map((name) => `role-${name}.toml`)].sort(),
  );
});

test("deleted workflow names are not referenced by instructions, docs or generated files", async () => {
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: repo, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
  // History, frozen milestones, migration evidence, and the tests that name the retired workflows.
  const history =
    /^(docs\/story\.md|CHANGELOG\.md|versions\/|tests\/ai\/fixtures\/|tests\/ai\/(sync|workflow-policy)\.test\.mjs$|pnpm-lock\.yaml|docs\/decisions\/|graphify-out\/|packages\/|src\/|datasets\/)/;
  const names = new RegExp(`(^|[^\\w-])(${RETIRED.join("|")}|apixa-git-push-format)([^\\w-]|$)`);
  const offenders = [];
  for (const file of tracked) {
    if (history.test(file) || !/\.(md|mdc|json|toml|mjs|ya?ml|sh)$/.test(file)) continue;
    if (!(await exists(repo, file))) continue;
    if (names.test(await read(repo, file))) offenders.push(file);
  }
  assert.deepEqual(offenders, []);
});

test("no workflow, role, rule, provider output, native permission or GitHub config can merge", async () => {
  assert.deepEqual(await scanAgentSurface(repo), []);
  for (const file of [".claude/settings.json", ".codex/hooks.json"]) {
    const config = JSON.parse(await read(repo, file));
    const text = JSON.stringify(config);
    assert.ok(!/pr\s+merge|\/merge\b|pull_request_merge|merge_pull_request/.test(text), file);
  }
  for (const file of (await readdir(resolve(repo, ".github"), { recursive: true })).filter((name) =>
    /\.ya?ml$/.test(name),
  )) {
    const text = await read(repo, `.github/${file}`);
    for (const token of FORBIDDEN_TOKENS) assert.ok(!token.test(text), `${file} ${token}`);
    assert.ok(!/auto[-_]?merge/i.test(text), `${file} configures auto-merge`);
  }
});

test("the detector fails when a merge instruction is injected into a skill, role or CI file", async (t) => {
  const cases = [
    [".agents/skills/ship-changes/SKILL.md", "\n```bash\ngh pr merge 1 --squash\n```\n"],
    [".agents/skills/ship-changes/SKILL.md", "\nThen run `git push origin HEAD:main`.\n"],
    [
      ".agents/skills/create-issues/SKILL.md",
      "\n```sh\ngh api repos/a2mby/apixa/pulls/1/merge -X PUT\n```\n",
    ],
    [".agents/skills/publish-library/SKILL.md", "\n```bash\ngh pr merge --auto 3\n```\n"],
    [".ai/agents/implementer.md", "\nCall the pull_request_merge tool.\n"],
    [
      ".github/workflows/ci.yml",
      "\n      - run: gh pr merge --auto --squash ${{ github.event.number }}\n",
    ],
  ];
  for (const [file, addition] of cases) {
    const root = await fixture(t);
    await writeFile(resolve(root, file), (await read(root, file)) + addition);
    const found = await scanAgentSurface(root);
    assert.ok(found.length > 0, `${file} + ${addition.trim()} must be rejected`);
  }
  // A canonical edit is also not distributed silently: generated copies go stale until synced.
  const root = await fixture(t);
  await writeFile(
    resolve(root, ".agents/skills/ship-changes/SKILL.md"),
    (await read(root, ".agents/skills/ship-changes/SKILL.md")) + "\n```bash\ngh pr merge 1\n```\n",
  );
  await assert.rejects(synchronize(root, { check: true }), /stale/);
});

test("the delivery rule states the no-merge policy in canonical instructions and AGENTS.md", async () => {
  const rule = frontmatter(await read(repo, ".ai/rules/apixa-delivery.md"));
  assert.equal(rule.metadata.alwaysApply, true);
  assert.match(rule.body, /No agent or skill ever merges a pull request/);
  assert.match(await read(repo, "AGENTS.md"), /No agent or skill ever merges a pull request/);
  assert.match(await read(repo, "AGENTS.md"), /no agent or skill ever merges a pull request/);
  assert.match(rule.body, /Then they stop and report/);
});

test("ship-changes ends after the pull request and only targets main", async () => {
  const text = await read(repo, ".agents/skills/ship-changes/SKILL.md");
  const commands = fencedCommands(text);
  const creates = commands
    .map((command, index) => [command, index])
    .filter(([command]) => command.startsWith("gh pr create"));
  assert.ok(creates.length > 0);
  for (const [command] of creates) assert.match(command, /--base main\b/);
  const last = creates.at(-1)[1];
  const readOnly =
    /^(git (status|log|diff|branch --show-current)|gh pr (view|checks|list)|gh issue view)\b/;
  for (const command of commands.slice(last + 1)) assert.match(command, readOnly, command);
  const headings = [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
  assert.equal(headings.at(-1), "Stop after the pull request");
  assert.ok(text.indexOf("## Stop after the pull request") > text.lastIndexOf("gh pr create"));
  for (const command of commands) assert.deepEqual(violations(command), [], command);
  for (const command of inlineCommands(text)) assert.deepEqual(violations(command), [], command);
  // Both documented modes exist, and Mode B never stages everything blindly.
  assert.match(text, /^## Mode A: requested work$/m);
  assert.match(text, /^## Mode B: existing changes$/m);
  assert.ok(!commands.some((command) => /^git add (-A|--all|\.)(\s|$)/.test(command)));
});

test("create-issues can only read, run tests and create issues", async () => {
  const files = [
    ".agents/skills/create-issues/SKILL.md",
    ".agents/skills/create-issues/references/structure-audit.md",
  ];
  const allowed = [
    /^gh issue (create|list|view)\b/,
    /^gh (search issues|label list|auth status|repo view)\b/,
    /^git (status|log|diff|show|grep|ls-files|ls-tree|blame|rev-parse|fetch|branch --show-current)\b/,
    /^graphify (query|path|explain)\b/,
    /^(corepack )?pnpm (test|typecheck|ai:check|check:architecture|check:api)\b/,
  ];
  for (const file of files) {
    const text = await read(repo, file);
    for (const command of [...fencedCommands(text), ...inlineCommands(text)])
      assert.ok(
        allowed.some((pattern) => pattern.test(command)),
        `${file}: ${command}`,
      );
  }
  const skill = await read(repo, files[0]);
  const commands = fencedCommands(skill);
  assert.ok(commands.some((command) => command.startsWith("gh issue create")));
  assert.ok(
    !commands.some((command) => /^(git (add|commit|push|switch|checkout)|gh pr)/.test(command)),
  );
  assert.match(skill, /^## Boundaries$/m);
  assert.match(
    skill,
    /Never: edit a tracked file, create a branch, stage, commit, push, open a pull request/,
  );
});

test("publish-library never merges and stops when prerequisites are not owner-merged", async () => {
  const text = await read(repo, ".agents/skills/publish-library/SKILL.md");
  for (const command of [...fencedCommands(text), ...inlineCommands(text)])
    assert.deepEqual(violations(command, { allowPublish: true }), [], command);
  assert.ok(!/ship-changes\/SKILL|git-push/.test(text));
  assert.ok(!/\bgit (add|commit|push)\b/.test(text), "publish-library must not write to main");
  const step = text.match(/^2\. \*\*Require owner-merged prerequisites:\*\*.*$/m)?.[0] ?? "";
  assert.match(step, /\*\*stop\*\*/);
  assert.match(step, /Do not merge/);
  assert.match(step, /gh pr list/);
  assert.ok(text.indexOf("Require owner-merged prerequisites") < text.indexOf("npm publish"));
  assert.match(text, /never merges, pushes to `main`, or edits tracked files/);
});

test("provider synchronization is deterministic and preserves native configuration", async (t) => {
  const outputs = [".claude", ".cursor", ".codex", ".gemini", ".opencode", ".ai/generated.json"];
  const snapshots = [];
  for (let run = 0; run < 2; run += 1) {
    const root = await fixture(t);
    await rm(resolve(root, ".ai/generated.json"));
    for (const dir of [".claude/skills", ".claude/agents", ".codex/agents"])
      await rm(resolve(root, dir), { recursive: true, force: true });
    for (const dir of [".cursor", ".gemini", ".opencode"])
      await rm(resolve(root, dir), { recursive: true, force: true });
    const native = {
      ".claude/settings.json": await read(repo, ".claude/settings.json"),
      ".codex/hooks.json": await read(repo, ".codex/hooks.json"),
    };
    await synchronize(root);
    for (const [path, text] of Object.entries(native)) assert.equal(await read(root, path), text);
    snapshots.push(await treeDigest(root, outputs));
  }
  assert.deepEqual(snapshots[0], snapshots[1]);
  // And equals what is committed, so a fresh `pnpm ai:sync` is a no-op.
  assert.deepEqual(snapshots[0], await treeDigest(repo, outputs));
});

test("mutation check: policy scan covers a nested skill directory", async (t) => {
  const root = await fixture(t);
  await mkdir(resolve(root, ".agents/skills/create-issues/references"), { recursive: true });
  await writeFile(
    resolve(root, ".agents/skills/create-issues/references/extra.md"),
    "```bash\ngh pr merge 5\n```\n",
  );
  assert.ok((await scanAgentSurface(root)).some((line) => line.includes("references/extra.md")));
});
