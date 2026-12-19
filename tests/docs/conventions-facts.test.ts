import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Field-test probes F-049 to F-052 as tests: the type list in `docs/conventions.md` names only
 * types the package exports, its Node floor is the published `engines` field, every exported error
 * class has a row in the errors guide, and `docs/context.md` names the current milestone and no
 * implemented feature as planned.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const conventions = read("docs/conventions.md");
const snapshot = read("tests/facade/public-exports.snapshot.json");
const context = read("docs/context.md");

describe("conventions.md facts", () => {
  it("imports only exported pagination types from apixa (F-049)", () => {
    const start = conventions.indexOf("Import the types from `apixa`:");
    // up to the sentence that names the removed v2 types
    const end = conventions.indexOf("The v2 `Page`", start);
    const names = [...conventions.slice(start, end).matchAll(/`([A-Z]\w+)(?:<T>)?`/g)].map(
      (m) => m[1]!,
    );
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(names.length).toBeGreaterThan(10);
    for (const name of names) expect(snapshot, name).toContain(`"${name}"`);
  });

  it("states the Node floor of the published package (F-050)", () => {
    const engines = JSON.parse(read("package.json")).engines.node as string;
    expect(conventions).toContain(`- Node: \`${engines}\``);
  });

  it("gives every exported error class a row in the errors guide (F-051)", () => {
    const exports = JSON.parse(snapshot) as Record<string, { values?: string[] }>;
    const classes = new Set(
      Object.values(exports).flatMap(({ values = [] }) =>
        values.filter((name) => /^[A-Z]\w*Error$/.test(name) && name !== "ApiError"),
      ),
    );
    const rows = read("docs/guides/features/errors.md")
      .split("\n")
      .filter((line) => line.startsWith("|"));
    expect(classes.size).toBeGreaterThan(10);
    for (const name of classes) {
      expect(
        rows.some((row) => row.includes(`| \`${name}\``)),
        name,
      ).toBe(true);
    }
  });

  it("lists schema validation as implemented and names the current milestone (F-052)", () => {
    expect(context).not.toMatch(/schema validation \(planned\)/i);
    expect(context).not.toMatch(/v0\.1\.0 \.\.\. v1\.8\.1/);
    const current = /## Current\s+\*\*\[(v\d+\.\d+\.\d+)\]/.exec(read("versions/README.md"))?.[1];
    expect(current).toBeDefined();
    expect(context).toContain(`**Current milestone:** [${current}]`);
    const objective = context.slice(context.indexOf("## 11. Immediate Objective"));
    expect(objective).toContain(`The active milestone is [${current}]`);
  });
});
