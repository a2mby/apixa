import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BUILTIN_CONVENTIONS } from "@apixa/core";
import { diagnostic, errorsOf, type Diagnostic } from "../diagnostics.js";
import { emitApiModule, planContract, schemaSet, validatorTypes } from "../generate/plan.js";
import { foreignView, splitContract } from "../reader/extensions.js";
import { applyViews } from "../reader/views.js";

export interface GenerateOptions {
  /** A lower-case identifier: `store` gives `StoreApi`, `storeConfig` and `store`. */
  name: string;
  /** An explicit, loud opt-out of the secure profile (unbounded formats, patterns and `uniqueItems`). */
  allowUnbounded?: boolean;
}

export interface GeneratedFiles {
  /** File name (relative to the output folder) to its text. */
  readonly files: ReadonlyMap<string, string>;
  readonly diagnostics: readonly Diagnostic[];
}

const here = dirname(fileURLToPath(import.meta.url));

/**
 * The adapter source is emitted next to the client, so a generated client depends only on `apixa`. It is read from the
 * source layout, the private package's build (`dist/adapter.ts`) or the published package (`dist/generate/adapter.ts`,
 * next to the chunk or the entry that runs this code).
 */
async function adapterSource(): Promise<string> {
  for (const candidate of [
    "../generate/adapter.ts",
    "../adapter.ts",
    "./adapter.ts",
    "./generate/adapter.ts",
  ]) {
    try {
      return await readFile(resolve(here, candidate), "utf8");
    } catch {
      /* try the next place: source layout, then the built layout */
    }
  }
  throw new Error("the adapter source (adapter.ts) was not found next to the package");
}

/** Node's error for a package (or a file of it) that is not there, also when a loader wraps it. */
function isNotFound(cause: unknown): boolean {
  if (!(cause instanceof Error)) return false;
  const { code } = cause as { code?: unknown };
  return (
    code === "ERR_MODULE_NOT_FOUND" ||
    code === "MODULE_NOT_FOUND" ||
    /^Cannot find (package|module) /.test(cause.message) ||
    isNotFound(cause.cause)
  );
}

/** The version of TypeScript that `openapi-typescript` loads, or `undefined` when it cannot be read. */
function typescriptVersion(): string | undefined {
  try {
    const peer = createRequire(import.meta.url).resolve("openapi-typescript");
    return (createRequire(peer)("typescript/package.json") as { version: string }).version;
  } catch {
    return undefined;
  }
}

/** Why an installed peer does not load. The known cause: TypeScript 7 has no JavaScript API for `openapi-typescript`. */
function loadProblem(name: string): string {
  const version = name === "openapi-typescript" ? typescriptVersion() : undefined;
  return version === undefined || version.startsWith("5.")
    ? ""
    : `. It needs TypeScript 5 and finds ${version}: run generate where TypeScript 5 is installed; the generated client itself compiles with TypeScript 7`;
}

/** A tool this step needs is an optional peer: one that is missing or does not load is a diagnostic, never a crash. */
async function need<T>(
  name: string,
  load: () => Promise<T>,
  diagnostics: Diagnostic[],
): Promise<T | undefined> {
  try {
    return await load();
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    diagnostics.push(
      isNotFound(cause)
        ? diagnostic("APX200", `generating needs the optional peer "${name}" (${reason})`)
        : diagnostic(
            "APX203",
            `the optional peer "${name}" is installed but cannot be loaded (${reason})${loadProblem(name)}`,
          ),
    );
    return undefined;
  }
}

/**
 * Contract data to the files of a typed client: profile gate, plan, types (`openapi-typescript`), validators (Ajv 2020-12
 * standalone code, bundled by esbuild so the artifact has no imports and no `Function` constructor), the `defineApi()`
 * module and the adapter. Nothing is written to disk and nothing runs unless the profile has no error: a rejected
 * contract leaves no trace.
 */
export async function generateClient(
  contract: unknown,
  options: GenerateOptions,
): Promise<GeneratedFiles> {
  const { name } = options;
  const secure = options.allowUnbounded !== true;
  const diagnostics: Diagnostic[] = [];
  const planned = planContract(contract, {
    name,
    builtins: BUILTIN_CONVENTIONS,
    secure,
    adapterImport: "./standard-schema-adapter.js",
    typesImport: `./${name}.types.js`,
  });
  diagnostics.push(...planned.diagnostics);
  if (errorsOf(diagnostics).length > 0 || !planned.plan) return { files: new Map(), diagnostics };
  const plan = planned.plan;
  // Types and validators read the contract without extensions and `$schema`: Ajv strict mode fails on both (EXT-6, SCH-23).
  const view = applyViews(splitContract(contract).view);

  const [openapiTS, ajvModule, standalone, formats, esbuild] = await Promise.all([
    need("openapi-typescript", () => import("openapi-typescript"), diagnostics),
    need("ajv", () => import("ajv/dist/2020.js"), diagnostics),
    need("ajv", () => import("ajv/dist/standalone/index.js"), diagnostics),
    need("ajv-formats", () => import("ajv-formats"), diagnostics),
    need("esbuild", () => import("esbuild"), diagnostics),
  ]);
  if (!openapiTS || !ajvModule || !standalone || !formats || !esbuild)
    return { files: new Map(), diagnostics };

  const files = new Map<string, string>();

  // 1. Types: an existing tool reads the contract AS PLAIN OPENAPI.
  // A schema a tool refuses is a diagnostic, never a raw exception. `validate` runs no tool, so it cannot report it.
  const refused = (what: string, cause: unknown): GeneratedFiles => ({
    files: new Map(),
    diagnostics: [
      ...diagnostics,
      diagnostic("APX202", `${what}: ${cause instanceof Error ? cause.message : String(cause)}`),
    ],
  });
  let types: string;
  try {
    // Without `x-apixa`: the tool needs none of it, and fails on a resource named `valueOf`.
    types = openapiTS.astToString(await openapiTS.default(foreignView(view) as never));
  } catch (cause) {
    return refused("openapi-typescript cannot read the contract", cause);
  }
  files.set(
    `${name}.types.ts`,
    `// GENERATED by apixa generate (openapi-typescript). Do not edit.\n${types}`,
  );

  // 2. Validators. First-error by default; ownProperties so inherited members never satisfy `required`; strict;
  //    nothing that mutates the validated data.
  const { schemas, exportsMap } = schemaSet(view, plan);
  const Ajv2020 = ajvModule.default as unknown as new (options: Record<string, unknown>) => {
    opts: Record<string, unknown>;
    addKeyword(definition: { keyword: string }): unknown;
  };
  let ajv: InstanceType<typeof Ajv2020>;
  try {
    ajv = new Ajv2020({
      // first error only (Ajv's default): `allErrors` is not offered until ADR 013 D-1 to D-4 are decided
      allErrors: false,
      ownProperties: true,
      strict: true,
      strictTypes: true,
      strictTuples: true,
      // Valid JSON Schema (both schemas apply), and the check would run the contract's patterns here.
      allowMatchingProperties: true,
      strictRequired: false,
      allowUnionTypes: true,
      multipleOfPrecision: 8,
      schemas,
      code: { source: true, esm: true, optimize: 1 },
    });
  } catch (cause) {
    return refused("Ajv cannot read a schema", cause);
  }
  (formats.default as unknown as (instance: unknown, options: { mode: string }) => void)(ajv, {
    mode: "full",
  });
  for (const keyword of ["example", "discriminator", "xml", "externalDocs"])
    ajv.addKeyword({ keyword });
  for (const option of ["coerceTypes", "useDefaults", "removeAdditional"]) {
    if (ajv.opts[option] !== undefined && ajv.opts[option] !== false)
      throw new Error(`Ajv option "${option}" mutates validated data; refusing to generate`);
  }
  if (secure) {
    // Cross-check the profile's APX084 rules against Ajv's own security meta-schema (a draft-07 document).
    const AjvDraft7 = await need("ajv", () => import("ajv"), diagnostics);
    if (!AjvDraft7) return { files: new Map(), diagnostics };
    const checker = new (
      AjvDraft7.default as unknown as new (options: object) => {
        compile(schema: unknown): ((data: unknown) => boolean) & { errors?: unknown[] | null };
      }
    )({ strictTypes: false, strict: false });
    const isSecure = checker.compile(
      createRequire(import.meta.url)("ajv/lib/refs/json-schema-secure.json"),
    );
    for (const schema of schemas) {
      if (!isSecure(schema))
        diagnostics.push(
          diagnostic(
            "APX201",
            `Ajv's secure meta-schema rejects ${String((schema as { $id?: string }).$id)}: ${JSON.stringify(isSecure.errors?.slice(0, 2))}`,
          ),
        );
    }
    if (errorsOf(diagnostics).length > 0) return { files: new Map(), diagnostics };
  }
  let raw: string;
  try {
    raw = (standalone.default as unknown as (instance: unknown, map: unknown) => string)(
      ajv,
      exportsMap,
    );
  } catch (cause) {
    return refused("Ajv cannot compile a schema", cause);
  }
  // `esm: true` only changes the export syntax: the raw module still require()s ajv/dist/runtime/* and ajv-formats.
  // Bundling once makes the artifact self-contained.
  const bundled = await esbuild.build({
    stdin: { contents: raw, resolveDir: here, sourcefile: "validators.raw.mjs", loader: "js" },
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2020",
    write: false,
    logLevel: "error",
  });
  const text = bundled.outputFiles?.[0]?.text ?? "";
  files.set(
    "validators.mjs",
    text
      .replace(/^\/\/ .*validators\.raw\.mjs$/gm, "// Ajv standalone output (validators)")
      .replace(/^\/\/ .*node_modules\/(.+)$/gm, "// node_modules/$1")
      .replace(/"[^"\n]*node_modules\/([^"\n]+)"/g, '"node_modules/$1"'),
  );
  files.set(
    "validators.d.mts",
    [
      "// GENERATED by apixa generate. Do not edit.",
      `import type { AjvLikeValidate } from "./standard-schema-adapter.js";`,
      `import type { components, operations } from ${JSON.stringify(`./${name}.types.js`)};`,
      ...validatorTypes(plan).map(([n, t]) => `export const ${n}: AjvLikeValidate<${t}>;`),
      "",
    ].join("\n"),
  );

  // 3. The defineApi() module and the adapter it imports.
  files.set(
    `${name}.api.ts`,
    emitApiModule(plan, {
      name,
      adapterImport: "./standard-schema-adapter.js",
      typesImport: `./${name}.types.js`,
    }),
  );
  files.set("standard-schema-adapter.ts", await adapterSource());
  return { files, diagnostics };
}
