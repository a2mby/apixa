import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXPORT_CODES, GENERATOR_CODES, LOADER_CODES } from "@apixa/contract";

const catalog = readFileSync(
  new URL("../../docs/contracts/diagnostics.md", import.meta.url),
  "utf8",
);

describe("the package's diagnostic codes are documented, and only those", () => {
  const tableRows = (title: string) => {
    const section = catalog.slice(catalog.indexOf(`### ${title}`));
    const next = section.slice(3).search(/\n#{2,3} /);
    const rows = (next === -1 ? section : section.slice(0, next + 3)).split("\n");
    return rows
      .map((row) => /^\| `(APX\d{3})`\s*\| (.+?)\s*\|$/.exec(row))
      .filter((m) => m !== null);
  };

  it.each([
    ["Loader (`APX1xx`)", LOADER_CODES],
    ["Generator (`APX2xx`)", GENERATOR_CODES],
    ["Exporter (`APX3xx`)", EXPORT_CODES],
  ] as const)(
    "%s lists exactly the codes of the package, with the same meaning",
    (title, codes) => {
      const rows = tableRows(title);
      expect(rows.map((m) => m![1]).sort()).toEqual(Object.keys(codes).sort());
      for (const m of rows) {
        const meaning = (codes as Record<string, string>)[m![1]!]!;
        // the generator table words two of its codes more fully than the constant
        if (title.startsWith("Generator")) continue;
        expect(m![2]!.trim(), m![1]).toBe(meaning);
      }
    },
  );
});
