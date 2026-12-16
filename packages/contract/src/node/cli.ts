import { BUILTIN_CONVENTIONS } from "@apixa/core";
import { errorsOf, formatDiagnostic, type Diagnostic } from "../diagnostics.js";
import { exportClient, type ExportOverlay } from "../export/export.js";
import { formatOf, loadContractBytes } from "../load.js";
import { validateProfile } from "../reader/profile.js";
import { loadYaml } from "../yaml.js";
import { generateClient } from "./generate.js";

/** Everything the command layer touches outside memory, so each command runs against a fake in tests. */
export interface CliIo {
  out(text: string): void;
  err(text: string): void;
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, text: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  /** Runs one program with an argument list and no shell. */
  exec(
    command: string,
    args: readonly string[],
    options: { env?: Record<string, string> },
  ): Promise<{ code: number }>;
  /** Loads a JavaScript module and returns its exports (used to find a `defineApi()` client). */
  importModule(path: string): Promise<Record<string, unknown>>;
}

/** Process exit codes: 0 done, 1 the contract or the export has an error, 2 the command line is wrong. */
export type ExitCode = 0 | 1 | 2;

const USAGE = [
  "usage:",
  "  validate <contract.yaml|.yml|.json>...",
  "  generate <contract> --out <dir> [--name <identifier>] [--allow-unbounded]",
  "  export <module> --out <contract.yaml|.json> [--export <name>] [--overlay <file.json>] [--accept-wire-hazards]",
  "  external <generator> <contract> --out <dir> --generator-version <x.y.z>",
].join("\n");

/**
 * Generators Apixa wraps and does not own. Each entry is the program and arguments of the third-party tool; the caller
 * pins its version, and a generator that is not installed is the tool's own error, never silently replaced.
 */
export const EXTERNAL_GENERATORS: Record<
  string,
  { description: string; args: (contract: string, out: string) => string[] }
> = {
  "php-laravel": {
    description: "PHP Laravel server stubs (OpenAPI Generator `php-laravel`)",
    args: (contract, out) => ["generate", "-i", contract, "-g", "php-laravel", "-o", out],
  },
  php: {
    description: "PHP client (OpenAPI Generator `php`)",
    args: (contract, out) => ["generate", "-i", contract, "-g", "php", "-o", out],
  },
  python: {
    description: "Python client (OpenAPI Generator `python`)",
    args: (contract, out) => ["generate", "-i", contract, "-g", "python", "-o", out],
  },
};

function flags(args: readonly string[]): {
  positional: string[];
  options: Map<string, string | true>;
} {
  const positional: string[] = [];
  const options = new Map<string, string | true>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const next = args[i + 1];
    if (next !== undefined && !next.startsWith("--") && !BOOLEAN.has(arg)) {
      options.set(arg, next);
      i++;
    } else options.set(arg, true);
  }
  return { positional, options };
}
const BOOLEAN = new Set(["--allow-unbounded", "--accept-wire-hazards"]);

function print(io: CliIo, diagnostics: readonly Diagnostic[]): void {
  for (const d of diagnostics)
    (d.severity === "error" ? io.err : io.out)(`${formatDiagnostic(d)}\n`);
}

async function readContract(io: CliIo, path: string) {
  const format = formatOf(path);
  if (!format) {
    io.err(
      `${path}: a contract must be .yaml, .yml or .json (the format is never guessed from the contents)\n`,
    );
    return undefined;
  }
  let bytes: Uint8Array;
  try {
    bytes = await io.readFile(path);
  } catch (cause) {
    io.err(`${path}: ${cause instanceof Error ? cause.message : String(cause)}\n`);
    return undefined;
  }
  const loaded = await loadContractBytes(bytes, format);
  print(
    io,
    loaded.diagnostics.map((d) => ({ ...d, message: `${path}: ${d.message}` })),
  );
  return errorsOf(loaded.diagnostics).length > 0 ? undefined : loaded.data;
}

async function validate(io: CliIo, files: string[]): Promise<ExitCode> {
  if (files.length === 0) return (io.err(`${USAGE}\n`), 2);
  let failed = false;
  for (const file of files) {
    const data = await readContract(io, file);
    if (!data) {
      failed = true;
      continue;
    }
    const diagnostics = validateProfile(data, { builtins: BUILTIN_CONVENTIONS, secure: true });
    print(io, diagnostics);
    if (errorsOf(diagnostics).length > 0) failed = true;
    else io.out(`${file}: valid\n`);
  }
  return failed ? 1 : 0;
}

async function generate(
  io: CliIo,
  [file]: string[],
  options: Map<string, string | true>,
): Promise<ExitCode> {
  const out = options.get("--out");
  if (!file || typeof out !== "string") return (io.err(`${USAGE}\n`), 2);
  const data = await readContract(io, file);
  if (!data) return 1;
  const given = options.get("--name");
  const name =
    typeof given === "string"
      ? given
      : (file.split("/").pop() ?? "api").replace(/\.(apixa\.)?(ya?ml|json)$/i, "").toLowerCase();
  const { files, diagnostics } = await generateClient(data, {
    name,
    allowUnbounded: options.has("--allow-unbounded"),
  });
  print(io, diagnostics);
  if (errorsOf(diagnostics).length > 0 || files.size === 0) return 1;
  await io.mkdir(out);
  for (const [fileName, text] of files) await io.writeFile(`${out}/${fileName}`, text);
  io.out(`generated ${files.size} files in ${out}\n`);
  return 0;
}

async function serialize(path: string, document: unknown): Promise<string> {
  if (/\.json$/i.test(path)) return `${JSON.stringify(document, null, 2)}\n`;
  const yaml = await loadYaml();
  if (!yaml) throw new Error('writing YAML needs the optional peer "yaml"; use a .json output');
  return yaml.stringify(document, { version: "1.2", schema: "core", sortMapEntries: true });
}

async function exportCommand(
  io: CliIo,
  [file]: string[],
  options: Map<string, string | true>,
): Promise<ExitCode> {
  const out = options.get("--out");
  if (!file || typeof out !== "string") return (io.err(`${USAGE}\n`), 2);
  let overlay: ExportOverlay = {};
  const overlayPath = options.get("--overlay");
  if (typeof overlayPath === "string") {
    const loaded = await readContract(io, overlayPath);
    if (!loaded) return 1;
    overlay = loaded as ExportOverlay;
  }
  if (options.has("--accept-wire-hazards")) overlay = { ...overlay, acceptWireHazards: true };
  const exports = await io.importModule(file);
  const named = options.get("--export");
  const client = (typeof named === "string" ? exports[named] : (exports.default ?? exports.api)) as
    object | undefined;
  if (!client || typeof client !== "object") {
    io.err(
      `${file}: export a defineApi() client as the default export, as "api", or name it with --export\n`,
    );
    return 2;
  }
  const { document, diagnostics } = exportClient(client, overlay);
  print(io, diagnostics);
  if (!document) return 1;
  await io.writeFile(out, await serialize(out, document));
  io.out(`exported ${out}\n`);
  return 0;
}

async function external(
  io: CliIo,
  [generator, file]: string[],
  options: Map<string, string | true>,
): Promise<ExitCode> {
  const out = options.get("--out");
  const version = options.get("--generator-version");
  const known = generator ? EXTERNAL_GENERATORS[generator] : undefined;
  if (!known || !file || typeof out !== "string") {
    io.err(`${USAGE}\nknown generators: ${Object.keys(EXTERNAL_GENERATORS).join(", ")}\n`);
    return 2;
  }
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version)) {
    io.err(
      "--generator-version <x.y.z> is required: a generator is always pinned, never floating\n",
    );
    return 2;
  }
  // the contract is validated first: a third-party tool never sees a document the profile rejects
  const data = await readContract(io, file);
  if (!data) return 1;
  const diagnostics = validateProfile(data, { builtins: BUILTIN_CONVENTIONS, secure: true });
  print(io, diagnostics);
  if (errorsOf(diagnostics).length > 0) return 1;
  // The npm wrapper pins its JAR with `version-manager set` (OPENAPI_GENERATOR_VERSION belongs to the separate bash
  // launcher script), so the pin is set first and the generation never runs on whatever version happens to be installed.
  const pin = await io.exec("openapi-generator-cli", ["version-manager", "set", version], {});
  if (pin.code !== 0) {
    io.err(`${generator}: could not pin openapi-generator-cli to ${version} (exit ${pin.code})\n`);
    return 1;
  }
  const { code } = await io.exec("openapi-generator-cli", known.args(file, out), {});
  if (code !== 0) io.err(`${generator}: openapi-generator-cli exited with ${code}\n`);
  return code === 0 ? 0 : 1;
}

/** Runs one command. An internal function: Apixa publishes no `bin` yet. */
export async function runCli(argv: readonly string[], io: CliIo): Promise<ExitCode> {
  const [command, ...rest] = argv;
  const { positional, options } = flags(rest);
  switch (command) {
    case "validate":
      return validate(io, positional);
    case "generate":
      return generate(io, positional, options);
    case "export":
      return exportCommand(io, positional, options);
    case "external":
      return external(io, positional, options);
    default:
      io.err(`${USAGE}\n`);
      return 2;
  }
}
