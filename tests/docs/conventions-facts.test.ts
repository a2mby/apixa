import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Field-test probes F-049 and F-050 as tests: the type list in `docs/conventions.md` names only
 * types the package exports, and its Node floor is the published `engines` field.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const conventions = read("docs/conventions.md");
const snapshot = read("tests/facade/public-exports.snapshot.json");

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
});
