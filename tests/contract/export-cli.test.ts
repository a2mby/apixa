import { defineApi } from "@apixa/core";
import { loadModule, runExportCommand, type ExportCliIo } from "@apixa/contract/node";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeTransport } from "../helpers/fake-transport.js";

const Item = z.object({ id: z.string(), name: z.string().max(40) });
const NotFound = z.object({ missing: z.string().max(40) });
const client = defineApi({
  baseURL: "https://api.example.com",
  transport: createFakeTransport(() => ({ body: {} })),
  resources: {
    items: {
      path: "/items",
      schema: { response: Item, error: { 404: NotFound } },
      operations: { getAll: true, getById: true },
    },
  },
} as never);
const hazard = defineApi({
  baseURL: "https://api.example.com",
  transport: createFakeTransport(() => ({ body: {} })),
  response: { unwrap: "data" },
  resources: { items: { path: "/items", schema: { response: Item } } },
} as never);

/** An in-memory process: the files it reads, the files it writes and what it prints. */
function world(
  files: Record<string, string> = {},
  modules: Record<string, Record<string, unknown>> = {},
) {
  const written = new Map<string, string>();
  const made: string[] = [];
  const state = { out: "", err: "" };
  const io: ExportCliIo = {
    out: (text) => void (state.out += text),
    err: (text) => void (state.err += text),
    readFile: async (path) => {
      if (!(path in files)) throw new Error(`ENOENT: ${path}`);
      return new TextEncoder().encode(files[path]);
    },
    writeFile: async (path, text) => void written.set(path, text),
    mkdir: async (path) => void made.push(path),
    importModule: async (path) => {
      if (!(path in modules)) throw new Error(`cannot import ${path}`);
      return modules[path]!;
    },
  };
  return { io, written, made, state };
}

describe("apixa export: where the document goes", () => {
  it("writes openapi.json next to the input by default, with the per-status error schema", async () => {
    const w = world({}, { "src/api.ts": { default: client } });
    expect(await runExportCommand(["src/api.ts"], w.io)).toBe(0);
    expect([...w.written.keys()]).toEqual(["src/openapi.json"]);
    expect(w.made).toEqual(["src"]);
    const document = JSON.parse(w.written.get("src/openapi.json")!);
    expect(document.openapi).toBe("3.1.0");
    expect(document.paths["/items"].get).toBeDefined();
    expect(JSON.stringify(document)).toContain("missing");
    expect(w.state.out).toBe("exported src/openapi.json\n");
  });

  it("-o changes the path; --out is the same flag", async () => {
    for (const flag of ["-o", "--out"]) {
      const w = world({}, { "api.ts": { default: client } });
      expect(await runExportCommand(["api.ts", flag, "dist/contract.json"], w.io)).toBe(0);
      expect([...w.written.keys()]).toEqual(["dist/contract.json"]);
    }
  });

  it("-o - prints only the document on stdout; the status line and diagnostics go to stderr", async () => {
    const w = world({}, { "api.ts": { default: client } });
    expect(await runExportCommand(["api.ts", "-o", "-"], w.io)).toBe(0);
    expect(w.written.size).toBe(0);
    expect(JSON.parse(w.state.out).openapi).toBe("3.1.0");
    expect(w.state.err).toContain("APX301");
    expect(w.state.err.endsWith("exported to stdout\n")).toBe(true);
  });

  it("writes strings that YAML 1.1 reads as another type quoted, so every YAML reader gets the JSON data", async () => {
    const Flag = z.object({
      id: z.string(),
      yes: z.string().max(10),
      level: z.enum(["yes", "no", "on", "014", "2020-01-01", "null"]),
    });
    const flags = defineApi({
      baseURL: "https://api.example.com",
      transport: createFakeTransport(() => ({ body: {} })),
      resources: {
        flags: { path: "/flags", schema: { response: Flag }, operations: { getAll: true } },
      },
    } as never);
    const both = world({}, { "api.ts": { default: flags } });
    expect(await runExportCommand(["api.ts", "-o", "out/api.yaml"], both.io)).toBe(0);
    expect(await runExportCommand(["api.ts", "-o", "out/api.json"], both.io)).toBe(0);
    const text = both.written.get("out/api.yaml")!;
    for (const risky of ['"yes"', '"no"', '"on"', '"014"', '"2020-01-01"', '"null"'])
      expect(text, risky).toContain(risky);
    expect(text).not.toMatch(/^\s*yes:/m);
    const { parse } = await import("yaml");
    expect(parse(text, { version: "1.2", schema: "core" })).toEqual(
      JSON.parse(both.written.get("out/api.json")!),
    );
  });

  it("takes the format from the file name or --format, and never guesses", async () => {
    const yaml = world({}, { "api.ts": { default: client } });
    expect(await runExportCommand(["api.ts", "-o", "out/api.yaml"], yaml.io)).toBe(0);
    expect(yaml.written.get("out/api.yaml")).toMatch(/^openapi: 3\.1\.0/m);

    const flagged = world({}, { "api.ts": { default: client } });
    expect(await runExportCommand(["api.ts", "--format", "yaml"], flagged.io)).toBe(0);
    expect([...flagged.written.keys()]).toEqual(["openapi.yaml"]);

    const unknown = world({}, { "api.ts": { default: client } });
    expect(await runExportCommand(["api.ts", "-o", "out/contract.txt"], unknown.io)).toBe(2);
    expect(unknown.state.err).toContain("never guessed");
    const disagree = world({}, { "api.ts": { default: client } });
    expect(
      await runExportCommand(["api.ts", "-o", "x.json", "--format", "yaml"], disagree.io),
    ).toBe(2);
    expect(disagree.written.size).toBe(0);
  });
});

describe("apixa export: finding the client", () => {
  it("uses the default export, then the export named api, then --export", async () => {
    for (const [exports, args] of [
      [{ default: client }, []],
      [{ api: client }, []],
      [{ default: client, api: hazard }, []],
      [{ users: client }, ["--export", "users"]],
    ] as const) {
      const w = world({}, { "api.ts": exports as Record<string, unknown> });
      expect(await runExportCommand(["api.ts", ...args], w.io), w.state.err).toBe(0);
    }
  });

  it("exits 2 when nothing is a client, and names what it looked at", async () => {
    const none = world({}, { "api.ts": { other: 1 } });
    expect(await runExportCommand(["api.ts"], none.io)).toBe(2);
    expect(none.state.err).toContain('the default export or "api"');
    const named = world({}, { "api.ts": { default: client } });
    expect(await runExportCommand(["api.ts", "--export", "nope"], named.io)).toBe(2);
    expect(named.state.err).toContain('"nope"');
  });

  it("exits 1 when the export is an object this copy of apixa did not build, and says why", async () => {
    const w = world({}, { "api.ts": { default: { not: "a client" } } });
    expect(await runExportCommand(["api.ts"], w.io)).toBe(1);
    expect(w.state.err).toContain("not a client built by this copy of apixa");
    expect(w.state.err).toContain("defineApis() collection");
    expect(w.written.size).toBe(0);
  });

  it("exits 1 with the loader's message when the file cannot be loaded", async () => {
    const w = world();
    expect(await runExportCommand(["missing.ts"], w.io)).toBe(1);
    expect(w.state.err).toBe("missing.ts: cannot import missing.ts\n");
  });
});

describe("apixa export: the export itself", () => {
  it("exits 1 and writes nothing for an export error, and accepts wire hazards on request", async () => {
    const w = world({}, { "api.ts": { default: hazard } });
    expect(await runExportCommand(["api.ts"], w.io)).toBe(1);
    expect(w.state.err).toContain("APX303");
    expect(w.written.size).toBe(0);
    const accepted = world({}, { "api.ts": { default: hazard } });
    expect(await runExportCommand(["api.ts", "--accept-wire-hazards"], accepted.io)).toBe(0);
  });

  it("reads an overlay and puts its info in the document", async () => {
    const overlay = JSON.stringify({ info: { title: "Items API", version: "2.0.0" } });
    const w = world({ "overlay.json": overlay }, { "api.ts": { default: client } });
    expect(await runExportCommand(["api.ts", "--overlay", "overlay.json"], w.io)).toBe(0);
    expect(JSON.parse(w.written.get("openapi.json")!).info).toMatchObject({ title: "Items API" });
    const missing = world({}, { "api.ts": { default: client } });
    expect(await runExportCommand(["api.ts", "--overlay", "nope.json"], missing.io)).toBe(1);
    const wrongType = world({ "overlay.txt": "x" }, { "api.ts": { default: client } });
    expect(await runExportCommand(["api.ts", "--overlay", "overlay.txt"], wrongType.io)).toBe(1);
  });
});

describe("apixa export: the command line", () => {
  it("prints help and exits 0", async () => {
    for (const flag of ["--help", "-h"]) {
      const w = world();
      expect(await runExportCommand([flag], w.io)).toBe(0);
      expect(w.state.out).toContain("usage: apixa export <file>");
    }
  });

  it("exits 2 for a missing file, an unknown flag, a missing value or a second file", async () => {
    for (const args of [
      [],
      ["api.ts", "--nope"],
      ["api.ts", "-o"],
      ["api.ts", "--format", "toml"],
      ["a.ts", "b.ts"],
    ]) {
      const w = world({}, { "api.ts": { default: client } });
      expect(await runExportCommand(args, w.io), args.join(" ")).toBe(2);
      expect(w.written.size).toBe(0);
      expect(w.state.err).toContain("usage: apixa export");
    }
  });
});

describe("loadModule", () => {
  const original = Object.getOwnPropertyDescriptor(process.features, "typescript");
  afterEach(() => {
    if (original) Object.defineProperty(process.features, "typescript", original);
  });

  it("says what to do when this Node cannot strip types", async () => {
    Object.defineProperty(process.features, "typescript", { value: false, configurable: true });
    await expect(loadModule("api.ts")).rejects.toThrow(/Node 22\.18 or later/);
    await expect(loadModule("api.mts")).rejects.toThrow(/type stripping/);
  });

  it("loads a JavaScript file and reports a missing package with advice", async () => {
    const dir = mkdtempSync(join(tmpdir(), "apixa-load-"));
    try {
      writeFileSync(join(dir, "ok.mjs"), "export default { answer: 42 };\n");
      writeFileSync(join(dir, "broken.mjs"), 'import "apixa-no-such-package";\n');
      expect((await loadModule(join(dir, "ok.mjs"))).default).toEqual({ answer: 42 });
      await expect(loadModule(join(dir, "broken.mjs"))).rejects.toThrow(
        /Install the project's dependencies/,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("resolves the relative imports TypeScript projects write", async () => {
    const dir = mkdtempSync(join(tmpdir(), "apixa-load-"));
    try {
      mkdirSync(join(dir, "models"));
      writeFileSync(join(dir, "a.ts"), "export const a: number = 1;\n");
      writeFileSync(join(dir, "b.ts"), "export const b: number = 2;\n");
      writeFileSync(
        join(dir, "models/index.ts"),
        'import { a } from "../a";\nexport const c = a + 2;\n',
      );
      writeFileSync(
        join(dir, "api.ts"),
        'import { a } from "./a";\nimport { b } from "./b.js";\nimport { c } from "./models";\nexport default [a, b, c];\n',
      );
      writeFileSync(join(dir, "missing.ts"), 'import "./nope";\n');
      expect((await loadModule(join(dir, "api.ts"))).default).toEqual([1, 2, 3]);
      await expect(loadModule(join(dir, "missing.ts"))).rejects.toThrow(
        /nope[\s\S]*Check the relative import/,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
