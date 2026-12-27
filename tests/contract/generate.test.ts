// The production generator end to end: contract data in, the files of a typed client out, compared with the committed
// output (so any change to generated code shows up in review), then type-checked by `tsc` and executed by the
// runtime tests in this folder. Run with UPDATE_GENERATED=1 to rewrite the committed files after an intended change.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import { describe, expect, it } from "vitest";
import { generateClient } from "@apixa/contract/node";

const here = dirname(fileURLToPath(import.meta.url));
const read = (name: string) =>
  JSON.parse(
    readFileSync(
      resolve(
        here,
        name === "acceptance" ? "fixtures" : "../contract-spike/fixtures",
        `${name}.apixa.json`,
      ),
      "utf8",
    ),
  );

async function pretty(file: string, text: string): Promise<string> {
  const config = (await resolveConfig(file)) ?? {};
  return format(text, { ...config, filepath: file });
}

describe.each(["store", "edge", "acceptance"] as const)("generateClient: %s", (name) => {
  it("matches the committed output file by file", async () => {
    const { files, diagnostics } = await generateClient(read(name), { name });
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect([...files.keys()].sort()).toEqual(
      [
        `${name}.api.ts`,
        `${name}.types.ts`,
        "standard-schema-adapter.ts",
        "validators.d.mts",
        "validators.mjs",
      ].sort(),
    );
    for (const [file, text] of files) {
      const target = resolve(here, "generated", name, file);
      const formatted = await pretty(target, text);
      if (process.env.UPDATE_GENERATED === "1") {
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, formatted);
      }
      expect(readFileSync(target, "utf8"), file).toBe(formatted);
    }
  });

  it("imports only the published package: no file names a private @apixa/ package", async () => {
    const { files } = await generateClient(read(name), { name });
    for (const [file, text] of files) expect(text, file).not.toContain("@apixa/");
    const api = files.get(`${name}.api.ts`)!;
    const specifiers = [...api.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    expect(specifiers.filter((s) => !s!.startsWith("./"))).toEqual(["apixa", "apixa"]);
    // The adapter is copied beside the client and must stand alone.
    expect(files.get("standard-schema-adapter.ts")).not.toMatch(/^\s*import\b/m);
  });

  it("is deterministic: two runs give byte-identical files", async () => {
    const a = await generateClient(read(name), { name });
    const b = await generateClient(read(name), { name });
    expect([...a.files]).toEqual([...b.files]);
  });
});

describe("generateClient: the three specification examples", () => {
  const example = (name: string) =>
    JSON.parse(
      readFileSync(resolve(here, `../../docs/contracts/examples/${name}.apixa.json`), "utf8"),
    );
  it.each(["minimal", "store", "advanced"] as const)(
    "%s generates without an error and with the files of a client",
    async (name) => {
      const { files, diagnostics } = await generateClient(example(name), { name });
      expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(files.get(`${name}.api.ts`)).toContain("defineApi");
      expect(files.get(`${name}.types.ts`)).toContain("export interface");
    },
  );
});

describe("generateClient: the profile is the gate", () => {
  it("returns the diagnostics and no file for a rejected contract", async () => {
    const doc = read("store");
    doc.openapi = "3.2.0";
    const { files, diagnostics } = await generateClient(doc, { name: "store" });
    expect(files.size).toBe(0);
    expect(diagnostics.map((d) => d.code)).toContain("APX001");
    expect(diagnostics.every((d) => typeof d.pointer === "string")).toBe(true);
  });

  it("generated validators contain no eval and no Function constructor", async () => {
    const { files } = await generateClient(read("edge"), { name: "edge" });
    const code = files.get("validators.mjs")!;
    expect(code).not.toMatch(/\beval\s*\(/);
    expect(code).not.toMatch(/new Function\s*\(/);
    expect(code).not.toMatch(/^import /m);
  });
});

describe("a name that every object has", () => {
  const names = Object.getOwnPropertyNames(Object.prototype).filter(
    (n) => !n.includes("_") && n !== "constructor",
  );
  it.each(names)("a resource named %s generates", async (name) => {
    const contract = read("store");
    const resources = contract["x-apixa"].resources;
    const [old] = Object.keys(resources);
    resources[name] = resources[old!];
    delete resources[old!];
    for (const item of Object.values<Record<string, any>>(contract.paths))
      for (const op of Object.values<any>(item))
        if (op?.["x-apixa"]?.resource === old) op["x-apixa"].resource = name;
    const { files, diagnostics } = await generateClient(contract, { name: "store" });
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(files.get("store.api.ts")).toContain(`${name}_: {`);
  });
});
