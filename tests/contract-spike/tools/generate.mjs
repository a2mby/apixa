// SPIKE ONLY (Apixa v4 M1 Phase 1). Not a production generator, parser or CLI.
//
// Contract (OpenAPI 3.1 profile, JSON) -> three artefacts, using existing tools wherever one exists:
//   1. generated/store.types.ts   types          <- openapi-typescript (existing tool; it reads the contract as plain OpenAPI)
//   2. generated/validators.mjs   validators     <- Ajv 2020-12 standalone code, bundled by esbuild (zero imports, no eval)
//      generated/validators.d.mts                   typed from (1), so inference survives
//   3. generated/store.api.ts     defineApi glue <- ~100 lines below: the only custom emission
//
// Run from the repository root (it reads packages/core/src/operation/conventions.ts to verify builtin hints):
//   node generate.mjs --contract tests/contract-spike/fixtures/store.contract.json --out tests/contract-spike/generated
// Dependencies are build-time only; see package.json next to this file. Then run `npm run format`.
import Ajv2020 from "ajv/dist/2020.js";
import standaloneCode from "ajv/dist/standalone/index.js";
import addFormats from "ajv-formats";
import { build } from "esbuild";
import openapiTS, { astToString } from "openapi-typescript";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const contractPath = resolve(
  arg("--contract", "tests/contract-spike/fixtures/store.contract.json"),
);
const outDir = resolve(arg("--out", "tests/contract-spike/generated"));
const conventionsUrl = pathToFileURL(resolve("packages/core/src/operation/conventions.ts")).href;
const { BUILTIN_CONVENTIONS } = await import(conventionsUrl);

const doc = JSON.parse(readFileSync(contractPath, "utf8"));
mkdirSync(outDir, { recursive: true });

// ---------------------------------------------------------------------------------------------
// Reading the contract (path-oriented; resource grouping comes ONLY from explicit x-apixa hints).
// ---------------------------------------------------------------------------------------------
const pointer = (ref) =>
  ref
    .slice(2)
    .split("/")
    .reduce((node, key) => node?.[key.replace(/~1/g, "/").replace(/~0/g, "~")], doc);
const resolveRef = (node) => (node && node.$ref ? resolveRef(pointer(node.$ref)) : node);
const schemaNameOf = (schema) => /^#\/components\/schemas\/([^/]+)$/.exec(schema?.$ref ?? "")?.[1];
const schemaId = (name) => `apixa-contract:/schemas/${name}`;
const rewriteRefs = (schema) =>
  JSON.parse(
    JSON.stringify(schema).replace(
      /"\$ref":"#\/components\/schemas\/([^"]+)"/g,
      (_, name) => `"$ref":"${schemaId(name)}"`,
    ),
  );
const toCorePath = (p) => p.replace(/\{([A-Za-z0-9_]+)\}/g, ":$1");
const JSON_TYPE = "application/json";
const jsonOf = (content) => content?.[JSON_TYPE]?.schema;

const operations = [];
for (const [path, item] of Object.entries(doc.paths)) {
  for (const method of ["get", "put", "post", "delete", "patch"]) {
    const op = item[method];
    if (!op) continue;
    const hint = op["x-apixa"];
    if (!hint?.resource) {
      throw new Error(
        `${method.toUpperCase()} ${path}: x-apixa.resource is required (the generator never guesses resources)`,
      );
    }
    const params = [...(item.parameters ?? []), ...(op.parameters ?? [])].map(resolveRef);
    const responses = Object.entries(op.responses).map(([status, r]) => [status, resolveRef(r)]);
    operations.push({
      method: method.toUpperCase(),
      path,
      op,
      hint,
      params,
      body: jsonOf(resolveRef(op.requestBody)?.content),
      success: responses.find(([s]) => /^2\d\d$/.test(s) && jsonOf(r(s).content)) ?? null,
      errors: responses.filter(([s]) => !/^2\d\d$/.test(s) && jsonOf(r(s).content)),
    });
    function r(status) {
      return resolveRef(op.responses[status]);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// 1. Named JSON Schemas -> exports. Component schemas are exported as they are; per-operation views
//    (query object, inline responses, error unions) are derived and named after the operationId.
// ---------------------------------------------------------------------------------------------
const schemas = [];
const exportsMap = {}; // export name -> $id
const typeOf = {}; // export name -> TypeScript type expression (from openapi-typescript)
for (const [name, schema] of Object.entries(doc.components.schemas)) {
  schemas.push({ ...rewriteRefs(schema), $id: schemaId(name) });
  exportsMap[name] = schemaId(name);
  typeOf[name] = `components["schemas"]["${name}"]`;
}
const derive = (name, schema, type) => {
  if (exportsMap[name]) throw new Error(`duplicate export ${name}`);
  schemas.push({ ...rewriteRefs(schema), $id: schemaId(name) });
  exportsMap[name] = schemaId(name);
  typeOf[name] = type;
  return name;
};
/** A schema that is exactly a component `$ref` reuses that export; anything else becomes a derived export. */
const exportFor = (schema, derivedName, type) =>
  schemaNameOf(schema) ?? derive(derivedName, schema, type);

for (const o of operations) {
  const id = o.op.operationId;
  const query = o.params.filter((p) => p.in === "query");
  if (query.length) {
    const required = query.filter((p) => p.required).map((p) => p.name);
    o.queryExport = derive(
      `${id}_query`,
      {
        type: "object",
        properties: Object.fromEntries(query.map((p) => [p.name, p.schema])),
        ...(required.length ? { required } : {}),
      },
      `NonNullable<operations["${id}"]["parameters"]["query"]>`,
    );
  }
  if (o.body) {
    o.bodyExport = exportFor(
      o.body,
      `${id}_body`,
      `operations["${id}"]["requestBody"]["content"]["${JSON_TYPE}"]`,
    );
  }
  if (o.success) {
    const [status, resp] = o.success;
    o.responseSchema = jsonOf(resp.content);
    o.responseExport = exportFor(
      o.responseSchema,
      `${id}_response`,
      `operations["${id}"]["responses"][${status}]["content"]["${JSON_TYPE}"]`,
    );
  }
}

// One `schema.error` per resource (Core has a single error validator): the union of its error bodies.
const byResource = {};
for (const o of operations) (byResource[o.hint.resource] ??= []).push(o);
for (const [resource, ops] of Object.entries(byResource)) {
  const names = new Set();
  for (const o of ops) {
    for (const [, resp] of o.errors) {
      const n = schemaNameOf(jsonOf(resp.content));
      if (n) names.add(n);
    }
  }
  const list = [...names].sort();
  if (list.length === 1) byResource[resource].errorExport = list[0];
  else if (list.length > 1) {
    byResource[resource].errorExport = derive(
      `${resource}_error`,
      { anyOf: list.map((n) => ({ $ref: `#/components/schemas/${n}` })) },
      list.map((n) => typeOf[n]).join(" | "),
    );
  }
}

// ---------------------------------------------------------------------------------------------
// 3. Types: an existing tool reads the contract AS PLAIN OPENAPI (no wrapper needed).
// ---------------------------------------------------------------------------------------------
const types = astToString(await openapiTS(doc));
writeFileSync(
  `${outDir}/store.types.ts`,
  `// GENERATED by tools/generate.mjs (openapi-typescript) from the contract. Do not edit.\n${types}`,
);

// ---------------------------------------------------------------------------------------------
// 4. The defineApi module (the only custom emission). Rules:
//    - a builtin is emitted ONLY for an explicit x-apixa.builtin hint, verified against BUILTIN_CONVENTIONS;
//    - everything else is a custom declarative operation (method + path + schema);
//    - `preset: []` always: without it Core enables all 13 builtins;
//    - `{id}` -> `:id`; contract metadata (summary, deprecated, security) goes to a sidecar, never into Core config.
// ---------------------------------------------------------------------------------------------
const schemaVar = (n) =>
  `${n.charAt(0).toUpperCase()}${n.slice(1)}Schema`.replace(/_(\w)/g, (_, c) => c.toUpperCase());
const resources = doc["x-apixa"].resources;
const L = [];
const w = (s = "") => L.push(s);
w("/* GENERATED by tools/generate.mjs from the contract (Phase 1 spike). DO NOT EDIT. */");
w('import { defineApi } from "@apixa/core";');
w('import type { ApiRootConfig } from "@apixa/core";');
w('import { fromJsonSchemaValidator } from "../support/standard-schema-adapter.js";');
w('import * as V from "./validators.mjs";');
w('import type { components } from "./store.types.js";');
w();
w('type S = components["schemas"];');
for (const name of Object.keys(doc.components.schemas)) w(`export type ${name} = S["${name}"];`);
w();
// Declare every schema constant first (stable order), then the config.
const declared = [];
const decl = (exportName, options) => {
  declared.push([exportName, options]);
  return schemaVar(exportName);
};

const entityOf = (ops) => {
  const getById = ops.find((o) => o.hint.builtin === "getById");
  return getById?.success ? schemaNameOf(getById.responseSchema) : undefined;
};

const resourceLines = [];
const meta = [];
for (const [resource, ops] of Object.entries(byResource)) {
  const base = resources[resource]?.path;
  if (!base) throw new Error(`x-apixa.resources.${resource}.path is missing`);
  const entity = entityOf(ops);
  const lines = [];
  lines.push(`    ${resource}: {`);
  lines.push(`      path: ${JSON.stringify(base)},`);
  const rs = [];
  if (entity) rs.push(`response: ${decl(entity)}`);
  if (ops.errorExport) rs.push(`error: ${decl(ops.errorExport)}`);
  if (rs.length) lines.push(`      schema: { ${rs.join(", ")} },`);
  lines.push("      operations: {");
  lines.push("        preset: [],");
  for (const o of ops) {
    const rel = toCorePath(o.path.slice(base.length));
    if (!o.path.startsWith(base))
      throw new Error(`${o.op.operationId}: ${o.path} is outside ${resource} (${base})`);
    const schema = [];
    if (o.queryExport) schema.push(`query: ${decl(o.queryExport, "{ optional: true }")}`);
    if (o.bodyExport) schema.push(`body: ${decl(o.bodyExport)}`);
    if (o.responseExport) {
      const isEntity = o.responseExport === entity;
      const isEntityList =
        o.responseSchema?.type === "array" &&
        schemaNameOf(o.responseSchema.items) === entity &&
        entity !== undefined;
      if (!(o.hint.builtin && (isEntity || isEntityList)))
        schema.push(`response: ${decl(o.responseExport)}`);
    }
    const idempotent =
      o.method !== "GET" &&
      o.params.some((p) => p.in === "header" && p.name.toLowerCase() === "idempotency-key");
    const props = [];
    let name;
    if (o.hint.builtin) {
      const convention = BUILTIN_CONVENTIONS[o.hint.builtin];
      if (!convention || convention.method !== o.method || convention.path !== rel) {
        throw new Error(
          `${o.op.operationId}: x-apixa.builtin "${o.hint.builtin}" does not match ${o.method} ${o.path} ` +
            `(Core expects ${convention?.method} ${base}${convention?.path})`,
        );
      }
      name = o.hint.builtin;
    } else {
      name = o.hint.name ?? o.op.operationId;
      props.push(`method: ${JSON.stringify(o.method)}`, `path: ${JSON.stringify(rel)}`);
    }
    if (/^(__proto__|constructor|prototype|preset)$/.test(name))
      throw new Error(`unsafe or reserved operation name "${name}"`);
    if (idempotent) props.push("idempotency: true");
    if (schema.length) props.push(`schema: { ${schema.join(", ")} }`);
    lines.push(
      `        ${name}: ${o.hint.builtin && !props.length ? "true" : `{ ${props.join(", ")} }`},`,
    );
    const effective = o.op.security ?? doc.security ?? [];
    meta.push(
      `  ${JSON.stringify(`${resource}.${name}`)}: { operationId: ${JSON.stringify(o.op.operationId)}, ` +
        `summary: ${JSON.stringify(o.op.summary ?? null)}, deprecated: ${o.op.deprecated === true}, ` +
        `security: ${JSON.stringify(effective.map((r) => Object.keys(r)))} },`,
    );
  }
  lines.push("      },");
  lines.push("    },");
  resourceLines.push(...lines);
}

// Schema constants (deduplicated, deterministic).
const seen = new Set();
for (const [exportName, options] of declared) {
  const variable = schemaVar(exportName);
  if (seen.has(variable)) continue;
  seen.add(variable);
  w(
    `export const ${variable} = fromJsonSchemaValidator(V.${exportName}${options ? `, ${options}` : ""});`,
  );
}
w();
w("/** Entity map for `defineApi<StoreApi>()`. */");
w("export interface StoreApi {");
for (const [resource, ops] of Object.entries(byResource)) {
  const entity = entityOf(ops);
  if (entity) w(`  ${resource}: ${entity};`);
}
w("}");
w();
w(
  "/** Literal config. `as const` keeps literal inference; `satisfies` checks it at the emission site. */",
);
w("export const storeConfig = {");
const server = doc.servers?.[0]?.url;
if (!server || /\{/.test(server))
  throw new Error("servers[0].url must be a concrete URL (server variables are not supported)");
w(`  baseURL: ${JSON.stringify(server)},`);
w("  resources: {");
L.push(...resourceLines);
w("  },");
w("} as const satisfies ApiRootConfig;");
w();
w(
  "/** Contract metadata Core has no config key for (descriptions, deprecation, security requirements). */",
);
w("export const operationMeta = {");
L.push(...meta);
w("} as const;");
w();
w("export const store = defineApi<StoreApi>()(storeConfig);");
// Only derived views that the config really uses are compiled (an array-of-entity response is already
// covered by the resource-level entity schema, so it needs no validator of its own).
const needed = new Set(declared.map(([name]) => name));
for (const name of Object.keys(exportsMap)) {
  if (!doc.components.schemas[name] && !needed.has(name)) {
    delete exportsMap[name];
    schemas.splice(
      schemas.findIndex((x) => x.$id === schemaId(name)),
      1,
    );
  }
}

// ---------------------------------------------------------------------------------------------
// 2. Ajv 2020-12 standalone validators (settings proven in the spike; see tests/contract-spike/README.md).
// ---------------------------------------------------------------------------------------------
const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  strictTypes: true,
  strictTuples: true,
  strictRequired: false,
  allowUnionTypes: true, // `type: ["string", "integer"]` is legal JSON Schema; strictTypes alone would reject it
  multipleOfPrecision: 8,
  schemas,
  code: { source: true, esm: true, optimize: 1 },
});
addFormats(ajv, { mode: "full", formats: ["email", "uuid", "date-time", "date", "uri"] });
for (const option of ["coerceTypes", "useDefaults", "removeAdditional"]) {
  if (ajv.opts[option] !== undefined && ajv.opts[option] !== false) {
    throw new Error(`Ajv option "${option}" mutates validated data; refusing to generate`);
  }
}
const raw = standaloneCode(ajv, exportsMap);
// `esm: true` only changes the export syntax: the raw module still require()s ajv/dist/runtime/* and ajv-formats.
// Bundling once makes the committed artefact self-contained (no imports, no Function constructor).
// resolveDir = this directory, where ajv and ajv-formats are installed.
await build({
  stdin: {
    contents: raw,
    resolveDir: fileURLToPath(new URL(".", import.meta.url)),
    sourcefile: "validators.raw.mjs",
    loader: "js",
  },
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2020",
  outfile: `${outDir}/validators.mjs`,
  logLevel: "error",
});
// esbuild annotates inlined modules with machine-specific relative paths: keep the output reproducible.
writeFileSync(
  `${outDir}/validators.mjs`,
  readFileSync(`${outDir}/validators.mjs`, "utf8")
    .replace(/^\/\/ .*validators\.raw\.mjs$/gm, "// Ajv standalone output (validators)")
    .replace(/^\/\/ .*node_modules\/(.+)$/gm, "// node_modules/$1")
    .replace(/"[^"\n]*node_modules\/([^"\n]+)"/g, '"node_modules/$1"'),
);
const names = Object.keys(exportsMap);
writeFileSync(
  `${outDir}/validators.d.mts`,
  [
    "// GENERATED by tools/generate.mjs from the contract. Do not edit.",
    'import type { AjvLikeValidate } from "../support/standard-schema-adapter.js";',
    'import type { components, operations } from "./store.types.js";',
    ...names.map((n) => `export const ${n}: AjvLikeValidate<${typeOf[n]}>;`),
    "",
  ].join("\n"),
);

writeFileSync(`${outDir}/store.api.ts`, L.join("\n") + "\n");
console.log(
  `generated ${names.length} validators, types and ${resourceLines.length} config lines in ${outDir}`,
);
