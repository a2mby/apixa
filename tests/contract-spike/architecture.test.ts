// Test E: the architecture claims of the spike that can be checked mechanically.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BUILTIN_CONVENTIONS } from "../../packages/core/src/operation/conventions.js";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(join(repo, path), "utf8");
const contract = JSON.parse(read("tests/contract-spike/fixtures/store.apixa.json")) as unknown;

function* strings(node: unknown, path = ""): Generator<[string, string]> {
  if (typeof node === "string") yield [path, node];
  else if (Array.isArray(node))
    for (const [i, v] of node.entries()) yield* strings(v, `${path}/${i}`);
  else if (node && typeof node === "object")
    for (const [k, v] of Object.entries(node)) yield* strings(v, `${path}/${k}`);
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === "node_modules" || name === "dist" || name === "contract-spike") return [];
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe("Test E: universal semantics, standards reuse, no Core dependency", () => {
  it("Apixa's builtin operation names appear in the contract only as optional x-apixa hints", () => {
    const names = new Set(Object.keys(BUILTIN_CONVENTIONS));
    const hits = [...strings(contract)]
      .filter(([, value]) => names.has(value))
      .map(([path]) => path);
    expect(hits.length).toBeGreaterThan(0);
    for (const path of hits) expect(path).toMatch(/\/x-apixa\/builtin$/);
  });

  it("the contract model imports nothing: no TypeScript, validator or Apixa dependency", () => {
    expect(read("tests/contract-spike/contract.ts")).not.toMatch(/^\s*import\s/m);
    expect(Object.keys(contract as object).sort()).toEqual(
      ["components", "info", "openapi", "paths", "security", "servers", "tags", "x-apixa"].sort(),
    );
  });

  it("schemas are plain JSON Schema 2020-12 (the OpenAPI 3.1 dialect): no invented schema language", () => {
    const schemas = (
      contract as { components: { schemas: Record<string, Record<string, unknown>> } }
    ).components.schemas;
    const keywords = new Set(Object.values(schemas).flatMap((schema) => Object.keys(schema)));
    const allowed = new Set([
      "type",
      "enum",
      "properties",
      "required",
      "additionalProperties",
      "items",
      "prefixItems",
      "minItems",
      "maxItems",
      "format",
      "anyOf",
      "oneOf",
      "allOf",
      "$ref",
      "description",
    ]);
    expect([...keywords].filter((k) => !allowed.has(k))).toEqual([]);
  });

  it("Core and the root package keep zero runtime dependencies", () => {
    const core = JSON.parse(read("packages/core/package.json")) as Record<string, unknown>;
    const root = JSON.parse(read("package.json")) as Record<string, unknown>;
    expect(core["dependencies"]).toBeUndefined();
    expect(core["peerDependencies"]).toBeUndefined();
    expect(root["dependencies"]).toBeUndefined();
    // `yaml` is the one tool the published `apixa` may name, and only as an optional peer: `apixa export --format yaml`
    // loads it on demand (v3.3.0). The generator's tools (ajv, openapi-typescript) stay out of the root package.
    const peers = (root["peerDependencies"] ?? {}) as Record<string, string>;
    const peerMeta = (root["peerDependenciesMeta"] ?? {}) as Record<string, { optional?: boolean }>;
    expect(peerMeta["yaml"]?.optional).toBe(true);
    expect(
      Object.keys(peers).filter((name) => /^(ajv|ajv-formats|openapi-typescript)$/.test(name)),
    ).toEqual([]);
    const withoutYaml = {
      ...root,
      peerDependencies: { ...peers },
      peerDependenciesMeta: { ...peerMeta },
    };
    delete (withoutYaml.peerDependencies as Record<string, string>)["yaml"];
    delete (withoutYaml.peerDependenciesMeta as Record<string, unknown>)["yaml"];
    expect(JSON.stringify(withoutYaml)).not.toMatch(/"(ajv|ajv-formats|yaml|openapi-typescript)"/);
  });

  it("nothing in the product (packages/, src/) references the spike", () => {
    const offenders = ["packages", "src"]
      .flatMap((dir) => walk(join(repo, dir)))
      .filter((file) => /\.(ts|tsx|mjs|json)$/.test(file))
      .filter((file) => readFileSync(file, "utf8").includes("contract-spike"));
    expect(offenders).toEqual([]);
  });

  it("the generated Core config is plain data plus Standard Schema objects: no functions except validators", () => {
    const text = readFileSync(
      fileURLToPath(new URL("./generated/store.api.ts", import.meta.url)),
      "utf8",
    );
    expect(text).not.toMatch(/=>|\bfunction\b|\bnew\s/);
  });
});
