// Detects instructions that would let an agent merge a pull request, or otherwise go past opening
// one. It looks at what a workflow would *execute* (fenced shell blocks and inline commands), not at
// the word "merge", so documentation can still say that the owner merges.
import { readdir, readFile, lstat } from "node:fs/promises";
import { resolve } from "node:path";

const SHELL_LANGUAGES = new Set([
  "",
  "bash",
  "sh",
  "shell",
  "zsh",
  "console",
  "terminal",
  "shell-session",
  "fish",
  "powershell",
  "ps1",
  "cmd",
]);
const PROGRAMS = /^(gh|git|npm|npx|pnpm|corepack|node|graphify|curl|hub|vercel|netlify|wrangler)$/;

/** Fenced blocks of a Markdown document. Info strings other than shell (text, markdown, diff...) are prose. */
export function fences(markdown) {
  const blocks = [];
  let open = null;
  markdown.split("\n").forEach((line, index) => {
    const fence = line.match(/^\s*(`{3,}|~{3,})\s*([\w+-]*)/);
    if (!open && fence)
      open = {
        marker: fence[1][0],
        size: fence[1].length,
        lang: fence[2].toLowerCase(),
        line: index + 1,
        lines: [],
      };
    else if (
      open &&
      fence &&
      fence[1][0] === open.marker &&
      fence[1].length >= open.size &&
      !fence[2]
    ) {
      blocks.push(open);
      open = null;
    } else if (open) open.lines.push(line);
  });
  return blocks;
}

/** Splits shell text into simple commands: heredoc bodies dropped, continuations joined. */
export function shellCommands(lines) {
  const commands = [];
  let terminator = null;
  let pending = "";
  for (const raw of lines) {
    if (terminator) {
      if (raw.trim() === terminator) terminator = null;
      continue;
    }
    const heredoc = raw.match(/<<-?\s*['"]?([A-Za-z_]\w*)['"]?/);
    let line = heredoc ? raw.slice(0, heredoc.index).replace(/\$\(\s*cat\s*$/, "") : raw;
    if (heredoc) terminator = heredoc[1];
    if (/^\s*#/.test(line) && !pending) continue;
    pending += (pending ? " " : "") + line.replace(/\\\s*$/, "");
    if (/\\\s*$/.test(line)) continue;
    commands.push(...splitSegments(pending));
    pending = "";
  }
  if (pending) commands.push(...splitSegments(pending));
  return commands;
}

function splitSegments(text) {
  return text
    .split(/&&|\|\||;|\||\$\(|`|\n/)
    .map((segment) =>
      segment
        .trim()
        .replace(/^[()"']+/, "")
        .replace(/^\$\s+/, "")
        .replace(/^(?:[A-Za-z_]\w*=\S*\s+)+/, "")
        .replace(/\s+/g, " "),
    )
    .filter((segment) => /^[A-Za-z0-9_./~-]/.test(segment));
}

/** Commands in fenced shell blocks, in document order. */
export function fencedCommands(markdown) {
  return fences(markdown)
    .filter((block) => SHELL_LANGUAGES.has(block.lang))
    .flatMap((block) => shellCommands(block.lines));
}

/** Inline code spans that start with a known program. Fenced blocks are ignored. */
export function inlineCommands(markdown) {
  const withoutFences = markdown.split("\n").reduce(
    (state, line) => {
      const fence = /^\s*(`{3,}|~{3,})/.test(line);
      if (fence) state.inside = !state.inside;
      else if (!state.inside) state.lines.push(line);
      return state;
    },
    { inside: false, lines: [] },
  ).lines;
  const spans = [];
  for (const line of withoutFences)
    for (const match of line.matchAll(/`([^`\n]+)`/g)) spans.push(...splitSegments(match[1]));
  return spans.filter((command) => PROGRAMS.test(command.split(" ")[0]));
}

const GH_API = /^gh api\b/;
const RULES = [
  [/^gh pr (merge|close)\b/, "merges or closes a pull request"],
  [/^gh (pr|api)\b.*--auto\b/, "enables auto-merge"],
  [/^gh issue (close|delete|transfer)\b/, "closes or deletes an issue"],
  [/^hub (merge|pull-request.*--merge)/, "merges through hub"],
  [
    new RegExp(`${GH_API.source}.*(/pulls?/[^ ]*/merge|/merges\\b)`),
    "calls a GitHub merge endpoint",
  ],
  [
    new RegExp(`${GH_API.source}.*(mergePullRequest|enablePullRequestAutoMerge)`),
    "calls a merge mutation",
  ],
  [
    new RegExp(`${GH_API.source}.*\\s(-f|-F|--field|--raw-field)\\s+\\S*(auto_merge|merge_method)`),
    "sets a merge setting",
  ],
  [
    new RegExp(
      `${GH_API.source}.*(-X|--method)\\s+(PUT|DELETE)\\b.*(/pulls?/|/git/refs|/branches/)`,
    ),
    "mutates pull requests or refs through the API",
  ],
  [/^git merge(?![-\w])/, "runs git merge"],
  [/^git pull\b(?!.*--(ff-only|rebase))/, "pulls with an implicit merge"],
  [/^git push\b.*(?:^|[\s:/])main\b/, "pushes to main"],
  [/^git push\b.*(--delete|\s-d\b|\s:[\w./-]+)/, "deletes a remote branch"],
  [/^git push\b.*(--mirror|--all)\b/, "pushes every ref"],
  [/^git branch\b.*(\s-[dD]\b|--delete)/, "deletes a branch"],
  [/^git tag\b(?!.*(\s-l\b|--list))/, "creates a tag"],
  [/^gh release (create|edit|delete|upload)\b/, "changes a release"],
  [/^gh workflow run\b/, "dispatches a workflow"],
  [/^(vercel|netlify|wrangler)\b.*\b(deploy|publish)\b/, "deploys"],
];
const PUBLISH = [
  [/^(npm|pnpm|yarn) publish\b/, "publishes a package"],
  [/^npm (dist-tag|deprecate|unpublish|owner)\b/, "changes registry metadata"],
];

/** Reasons a single command is outside an agent's delivery boundary. `allowPublish` is for publish-library. */
export function violations(command, { allowPublish = false } = {}) {
  const found = RULES.filter(([pattern]) => pattern.test(command)).map(([, why]) => why);
  if (!allowPublish)
    found.push(...PUBLISH.filter(([pattern]) => pattern.test(command)).map(([, why]) => why));
  return found;
}

/** Identifiers of merge tools and merge automation that must not appear in agent-facing files. */
export const FORBIDDEN_TOKENS = [
  /pull_request_merge/,
  /merge_pull_request/,
  /mergePullRequest/,
  /enablePullRequestAutoMerge/,
  /gh pr merge/,
  /pulls\/[^\s"']*\/merge/,
  /enable-pull-request-automerge/,
  /pascalgn\/automerge-action/,
  /mergify/i,
  /kodiakhq/i,
  /merge_group/,
];

function decodeToml(text) {
  const strings = [];
  for (const match of text.matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
    try {
      strings.push(JSON.parse(`"${match[1]}"`));
    } catch {
      strings.push(match[1]);
    }
  }
  return strings.join("\n");
}

const SURFACE = [
  ".agents",
  ".ai/agents",
  ".ai/rules",
  ".ai/README.md",
  ".claude",
  ".cursor",
  ".codex",
  ".gemini",
  ".opencode",
  ".github",
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
];
// These two files carry the prohibition list itself, inside a text fence that is never executed.
const PROHIBITION_FILES = new Set([".ai/rules/apixa-delivery.md", "AGENTS.md"]);

async function walk(root, path, files) {
  let info;
  try {
    info = await lstat(resolve(root, path));
  } catch {
    return;
  }
  if (info.isDirectory())
    for (const name of (await readdir(resolve(root, path))).sort())
      await walk(root, `${path}/${name}`, files);
  else if (info.isFile()) files.push(path);
}

/** Every agent-facing file: canonical sources, provider outputs, native config and GitHub config. */
export async function agentSurface(root) {
  const files = [];
  for (const path of SURFACE) await walk(root, path, files);
  return files;
}

/** All delivery-boundary violations in the agent surface of `root`. An empty array means clean. */
export async function scanAgentSurface(root) {
  const found = [];
  for (const file of await agentSurface(root)) {
    const raw = await readFile(resolve(root, file), "utf8");
    const text = file.endsWith(".toml") ? decodeToml(raw) : raw;
    const options = { allowPublish: file.includes("publish-library") };
    for (const [kind, commands] of [
      ["fenced", fencedCommands(text)],
      ["inline", inlineCommands(text)],
    ])
      for (const command of commands)
        for (const why of violations(command, options))
          found.push(`${file}: ${kind} command ${why}: ${command}`);
    if (!PROHIBITION_FILES.has(file))
      for (const token of FORBIDDEN_TOKENS)
        if (token.test(raw) || token.test(text)) found.push(`${file}: contains ${token}`);
  }
  return found;
}
