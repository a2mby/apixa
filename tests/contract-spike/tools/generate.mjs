// SPIKE ONLY (Apixa v4 M1 Phase 1). Not a production generator, parser or CLI.
//
// Contract (OpenAPI 3.1 profile, JSON) -> artefacts, using existing tools wherever one exists:
//   1. <name>.types.ts       types       <- openapi-typescript (EXPERIMENTAL choice, see README: maintenance/TS 7 risk)
//   2. validators.mjs        validators  <- Ajv 2020-12 standalone code, bundled by esbuild (zero imports, no eval)
//      validators.d.mts                     typed from (1), so inference survives
//   3. <name>.api.ts         defineApi glue <- support/contract-plan.ts (pure, unit-tested)
//
// Every decision about the contract (what is valid, what maps where, what is rejected) lives in the two pure,
// dependency-free modules under ../support (contract-profile.ts, contract-plan.ts) so the repository tests run them
// without Ajv/esbuild/openapi-typescript. This file only does I/O and drives those three tools.
//
// Run from the repository root (it imports ../support/*.ts and core's conventions.ts by path; Node >= 22.18 strips types):
//   node generate.mjs --contract tests/contract-spike/fixtures/store.apixa.json --out tests/contract-spike/generated
// Options: --name <lowercase identifier> (default: the contract file name before ".contract")
//          --all-errors  DEVELOPMENT ONLY: report every validation error (Ajv allErrors). OFF by default: Ajv's own security guidance
//                        says not to enable it for untrusted data; see README "Ajv security".
//          --allow-unbounded  explicit, LOUD opt-out of the secure default (unbounded format/pattern/uniqueItems become
//                        warnings). Never use it for production generation.
// Dependencies are build-time only; see package.json next to this file. Then run prettier on the output.
import AjvDraft7 from "ajv";
import Ajv2020 from "ajv/dist/2020.js";
import standaloneCode from "ajv/dist/standalone/index.js";
import addFormats from "ajv-formats";
import { build } from "esbuild";
import openapiTS, { astToString } from "openapi-typescript";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const flag = (name) => process.argv.includes(name);

const contractPath = resolve(arg("--contract", "tests/contract-spike/fixtures/store.apixa.json"));
const outDir = resolve(arg("--out", "tests/contract-spike/generated"));
const name = arg("--name", basename(contractPath).replace(/\.apixa\.json$|\.json$/, ""));
const allErrors = flag("--all-errors");
const secure = !flag("--allow-unbounded"); // secure is the DEFAULT: unbounded expensive keywords are errors
if (flag("--secure")) console.error("note: --secure is now the default and the flag is ignored");
if (allErrors && process.env.NODE_ENV === "production")
  throw new Error("--all-errors is development-only and is refused when NODE_ENV=production");
if (allErrors)
  console.error(
    "WARNING: --all-errors is DEVELOPMENT ONLY (Ajv: never use allErrors with untrusted data)",
  );
if (!secure)
  console.error(
    "WARNING: --allow-unbounded bypasses the secure profile (APX084). Do not use it for production generation",
  );

const load = (rel) => import(pathToFileURL(resolve(rel)).href);
const { BUILTIN_CONVENTIONS } = await load("packages/core/src/operation/conventions.ts");
const { planContract, emitApiModule, schemaSet, validatorTypes, errorsOf, formatDiagnostic } =
  await load("tests/contract-spike/support/contract-plan.ts");

const doc = JSON.parse(readFileSync(contractPath, "utf8"));

const toPosix = (p) => p.split(sep).join(posix.sep);
const adapterImport = toPosix(
  relative(outDir, resolve("tests/contract-spike/support/standard-schema-adapter.js")),
);
const typesImport = `./${name}.types.js`;

// ---------------------------------------------------------------------------------------------
// 0. Profile validation + plan. Any error stops generation: nothing is dropped silently.
// ---------------------------------------------------------------------------------------------
const { diagnostics, plan } = planContract(doc, {
  name,
  builtins: BUILTIN_CONVENTIONS,
  secure,
  adapterImport: adapterImport.startsWith(".") ? adapterImport : `./${adapterImport}`,
  typesImport,
});
for (const d of diagnostics) console.error(formatDiagnostic(d));
if (errorsOf(diagnostics).length || !plan) {
  console.error(`\n${errorsOf(diagnostics).length} profile error(s): nothing generated.`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true }); // only after the profile gate: a rejected contract leaves no trace

// ---------------------------------------------------------------------------------------------
// 1. Types: an existing tool reads the contract AS PLAIN OPENAPI (no wrapper needed).
// ---------------------------------------------------------------------------------------------
const types = astToString(await openapiTS(doc));
writeFileSync(
  `${outDir}/${name}.types.ts`,
  `// GENERATED by tools/generate.mjs (openapi-typescript) from the contract. Do not edit.\n${types}`,
);

// ---------------------------------------------------------------------------------------------
// 2. Ajv 2020-12 standalone validators.
//    allErrors false (Ajv default; --all-errors opts in), ownProperties true (inherited properties never satisfy
//    `required`/`properties`: the validated value is what JSON.stringify would send), strict everything, no mutation.
// ---------------------------------------------------------------------------------------------
const { schemas, exportsMap } = schemaSet(doc, plan);
const ajv = new Ajv2020({
  allErrors,
  ownProperties: true,
  strict: true,
  strictTypes: true,
  strictTuples: true,
  strictRequired: false,
  allowUnionTypes: true, // `type: ["string", "integer"]` is legal JSON Schema; strictTypes alone would reject it
  multipleOfPrecision: 8,
  schemas,
  code: { source: true, esm: true, optimize: 1 },
});
addFormats(ajv, { mode: "full" });
// OpenAPI-only annotation keywords: they never affect validation, Ajv strict mode just has to know them.
for (const keyword of ["example", "discriminator", "xml", "externalDocs"])
  ajv.addKeyword({ keyword });
for (const option of ["coerceTypes", "useDefaults", "removeAdditional"]) {
  if (ajv.opts[option] !== undefined && ajv.opts[option] !== false) {
    throw new Error(`Ajv option "${option}" mutates validated data; refusing to generate`);
  }
}
if (secure) {
  // Cross-check the profile's APX084 rules against Ajv's own security meta-schema.
  const checker = new AjvDraft7({ strictTypes: false, strict: false }); // the secure meta-schema is draft-07
  const { default: secureMeta } = await import("ajv/lib/refs/json-schema-secure.json", {
    with: { type: "json" },
  });
  const isSecure = checker.compile(secureMeta);
  for (const schema of schemas) {
    if (!isSecure(schema)) {
      throw new Error(
        `Ajv's json-schema-secure meta-schema rejects ${schema.$id}: ` +
          `${JSON.stringify(isSecure.errors?.slice(0, 3))}`,
      );
    }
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
writeFileSync(
  `${outDir}/validators.d.mts`,
  [
    "// GENERATED by tools/generate.mjs from the contract. Do not edit.",
    `import type { AjvLikeValidate } from ${JSON.stringify(adapterImport.startsWith(".") ? adapterImport : `./${adapterImport}`)};`,
    `import type { components, operations } from ${JSON.stringify(typesImport)};`,
    ...validatorTypes(plan).map(([n, t]) => `export const ${n}: AjvLikeValidate<${t}>;`),
    "",
  ].join("\n"),
);

// ---------------------------------------------------------------------------------------------
// 3. The defineApi module.
// ---------------------------------------------------------------------------------------------
writeFileSync(
  `${outDir}/${name}.api.ts`,
  emitApiModule(plan, {
    name,
    adapterImport: adapterImport.startsWith(".") ? adapterImport : `./${adapterImport}`,
    typesImport,
  }),
);
console.log(
  `generated ${Object.keys(exportsMap).length} validators (allErrors=${allErrors}), types and the ${name} config in ${outDir}` +
    (plan.warnings.length
      ? ` (${plan.warnings.length} warning(s) recorded in contractWarnings)`
      : ""),
);
