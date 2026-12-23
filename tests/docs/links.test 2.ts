import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Relative links in current documentation must resolve. Scope is the root docs a reader opens
 * (`README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`), everything under `docs/`, package `README.md`
 * files, and the active milestone `versions/v3.0.0/`.
 *
 * Old story entries and old milestone folders are history. `docs/story.md` says the links inside
 * an entry stay as written, including paths that have moved (`docs/guides/humans/`, `docs/audits/`,
 * and the rest). Those entries, and every `versions/` folder other than v3.0.0, are not checked
 * and are not rewritten. Only the story preamble (before the first `##` entry) is current navigation.
 *
 * Fenced and inline code are not links. External URLs and same-page `#anchors` are not files.
 * A `#heading` on a path that exists is not checked; this test only requires the file or directory.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const rootDocs = ["README.md", "CONTRIBUTING.md", "CHANGELOG.md"];

function markdownUnder(dir: string, predicate: (relativePath: string) => boolean): string[] {
  const absolute = join(root, dir);
  if (!existsSync(absolute)) return [];
  const found: string[] = [];
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && predicate(relative(root, path))) found.push(relative(root, path));
    }
  };
  visit(absolute);
  return found.sort();
}

const files = [
  ...rootDocs,
  ...markdownUnder("docs", (path) => path.endsWith(".md")),
  ...markdownUnder("packages", (path) => path.endsWith("README.md")),
  ...markdownUnder("versions/v3.0.0", (path) => path.endsWith(".md")),
].filter((path, index, all) => all.indexOf(path) === index);

type Link = { file: string; line: number; raw: string };

function linksIn(file: string): Link[] {
  const text = readFileSync(join(root, file), "utf8");
  const found: Link[] = [];
  let fenced = false;
  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    if (/^\s{0,3}(?:`{3,}|~{3,})/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    if (file === "docs/story.md" && /^## /.test(line)) break;
    const visible = line.replace(/`[^`]*`/g, "");
    for (const match of visible.matchAll(
      /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    )) {
      found.push({ file, line: index + 1, raw: match[1] ?? match[2]! });
    }
    const reference = /^\s{0,3}\[[^\]]+\]:\s+(\S+)/.exec(visible);
    if (reference) found.push({ file, line: index + 1, raw: reference[1]! });
  }
  return found;
}

function localPath(raw: string): string | null {
  const url = raw.trim().replace(/^<|>$/g, "");
  if (!url || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url)) return null;
  const path = url.split("#", 1)[0]!.split("?", 1)[0]!;
  if (!path || path.startsWith("/")) return null;
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function brokenLinks(): string[] {
  const broken: string[] = [];
  for (const file of files) {
    for (const link of linksIn(file)) {
      const path = localPath(link.raw);
      if (!path) continue;
      const target = resolve(dirname(join(root, file)), path);
      const fromRoot = relative(root, target);
      if (fromRoot.startsWith("..") || !existsSync(target)) {
        broken.push(`${link.file}:${link.line} -> ${link.raw}`);
      }
    }
  }
  return broken;
}

describe("active documentation links", () => {
  it("covers the active trees and not the historical milestone folders", () => {
    expect(files).toContain("README.md");
    expect(files).toContain("docs/README.md");
    expect(files).toContain("packages/react/README.md");
    expect(files).toContain("versions/v3.0.0/context.md");
    expect(files.some((file) => file.startsWith("versions/v1."))).toBe(false);
    expect(files.some((file) => file.startsWith("versions/v0."))).toBe(false);
  });

  it("resolves every relative link in current documentation", () => {
    expect(brokenLinks()).toEqual([]);
  });
});
