import { dirname, join } from "node:path";
import { errorsOf, formatDiagnostic, type Diagnostic } from "../diagnostics.js";
import { exportClient, type ExportOverlay } from "../export/export.js";
import { formatOf, loadContractBytes } from "../load.js";
import { loadYaml } from "../yaml.js";

/** What `apixa export` touches outside memory. A subset of the internal command layer's `CliIo`. */
export interface ExportCliIo {
  out(text: string): void;
  err(text: string): void;
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, text: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  /** Loads a module and returns its exports (used to find a `defineApi()` client). */
  importModule(path: string): Promise<Record<string, unknown>>;
}

/** Process exit codes: 0 done, 1 the file or the export has an error, 2 the command line is wrong. */
export type ExportExitCode = 0 | 1 | 2;

export const EXPORT_USAGE = [
  "usage: apixa export <file> [options]",
  "",
  "Loads <file>, finds its defineApi() client and writes it as an OpenAPI 3.1 document.",
  "The client is the default export, or the export named `api`.",
  "",
  "options:",
  "  -o, --out <path>          where to write (default: openapi.json next to <file>); `-o -` writes to stdout",
  "  --format <json|yaml>      output format (default: from the --out extension, otherwise json); yaml needs the optional `yaml` package",
  "  --export <name>           use this export as the client",
  "  --overlay <file>          .json or .yaml: info, security and operation metadata that Core does not know",
  "  --accept-wire-hazards     accept that unwrap, parse, validate and key transforms make the wire description inexact",
  "  -h, --help                show this help",
].join("\n");

const VALUE_FLAGS = new Set(["-o", "--out", "--format", "--export", "--overlay"]);
const BOOLEAN_FLAGS = new Set(["--accept-wire-hazards", "-h", "--help"]);

interface Parsed {
  file?: string;
  options: Map<string, string | true>;
  problem?: string;
}

function parse(args: readonly string[]): Parsed {
  const options = new Map<string, string | true>();
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    // A bare `-` is a value (`-o -`), never a flag.
    if (arg === "-" || !arg.startsWith("-")) {
      positional.push(arg);
      continue;
    }
    if (VALUE_FLAGS.has(arg)) {
      const value = args[i + 1];
      if (value === undefined || (value !== "-" && value.startsWith("-")))
        return { options, problem: `${arg} needs a value` };
      options.set(arg === "-o" ? "--out" : arg, value);
      i++;
    } else if (BOOLEAN_FLAGS.has(arg)) {
      options.set(arg === "-h" ? "--help" : arg, true);
    } else return { options, problem: `unknown option ${arg}` };
  }
  if (positional.length > 1) return { options, problem: `unexpected argument ${positional[1]}` };
  return { file: positional[0], options };
}

/** Diagnostics always go to stderr, so `-o -` leaves stdout as the document and nothing else. */
function report(io: ExportCliIo, diagnostics: readonly Diagnostic[], prefix = ""): void {
  for (const d of diagnostics) io.err(`${prefix}${formatDiagnostic(d)}\n`);
}

function usageError(io: ExportCliIo, message: string): ExportExitCode {
  io.err(`${message}\n\n${EXPORT_USAGE}\n`);
  return 2;
}

async function readOverlay(io: ExportCliIo, path: string): Promise<ExportOverlay | undefined> {
  const format = formatOf(path);
  if (!format) {
    io.err(`${path}: an overlay must be .yaml, .yml or .json\n`);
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
  report(io, loaded.diagnostics, `${path}: `);
  if (errorsOf(loaded.diagnostics).length > 0) return undefined;
  const data = loaded.data;
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    io.err(`${path}: an overlay must be an object\n`);
    return undefined;
  }
  return data as ExportOverlay;
}

/** Which module export holds the client: `--export <name>`, else the default export, else `api`. */
function pickClient(
  exports: Record<string, unknown>,
  named: string | undefined,
): { client?: object; looked: string } {
  const isClient = (value: unknown): value is object =>
    (typeof value === "object" && value !== null) || typeof value === "function";
  if (named !== undefined)
    return { client: isClient(exports[named]) ? exports[named] : undefined, looked: `"${named}"` };
  if (isClient(exports.default)) return { client: exports.default, looked: "the default export" };
  return {
    client: isClient(exports.api) ? exports.api : undefined,
    looked: 'the default export or "api"',
  };
}

/**
 * `apixa export <file>`: load a module, find its `defineApi()` client, export it and write the OpenAPI document.
 * Contract problems are diagnostics with an exit code of 1; a wrong command line is 2.
 */
export async function runExportCommand(
  args: readonly string[],
  io: ExportCliIo,
): Promise<ExportExitCode> {
  const { file, options, problem } = parse(args);
  if (options.has("--help")) return (io.out(`${EXPORT_USAGE}\n`), 0);
  if (problem) return usageError(io, problem);
  if (file === undefined) return usageError(io, "export needs the file that defines the client");

  const requested = options.get("--format");
  if (requested !== undefined && requested !== "json" && requested !== "yaml")
    return usageError(io, `--format must be json or yaml, not ${String(requested)}`);

  const explicitOut = options.get("--out");
  const toStdout = explicitOut === "-";
  const fromExtension =
    typeof explicitOut === "string" && !toStdout
      ? /\.json$/i.test(explicitOut)
        ? "json"
        : /\.ya?ml$/i.test(explicitOut)
          ? "yaml"
          : undefined
      : undefined;
  if (typeof explicitOut === "string" && !toStdout && !fromExtension && !requested)
    return usageError(
      io,
      `${explicitOut}: the format is never guessed; end the name in .json, .yaml or .yml, or pass --format`,
    );
  if (requested && fromExtension && requested !== fromExtension)
    return usageError(io, `--format ${requested} does not match the ${fromExtension} file name`);
  const format = (requested ?? fromExtension ?? "json") as "json" | "yaml";
  const out = toStdout
    ? "-"
    : typeof explicitOut === "string"
      ? explicitOut
      : join(dirname(file), format === "yaml" ? "openapi.yaml" : "openapi.json");

  let yaml: Awaited<ReturnType<typeof loadYaml>>;
  if (format === "yaml") {
    yaml = await loadYaml();
    if (!yaml) {
      io.err('writing YAML needs the optional package "yaml": install it, or use --format json\n');
      return 1;
    }
  }

  let overlay: ExportOverlay = {};
  const overlayPath = options.get("--overlay");
  if (typeof overlayPath === "string") {
    const loaded = await readOverlay(io, overlayPath);
    if (!loaded) return 1;
    overlay = loaded;
  }
  if (options.has("--accept-wire-hazards")) overlay = { ...overlay, acceptWireHazards: true };

  let exports: Record<string, unknown>;
  try {
    exports = await io.importModule(file);
  } catch (cause) {
    io.err(`${file}: ${cause instanceof Error ? cause.message : String(cause)}\n`);
    return 1;
  }
  const namedOption = options.get("--export");
  const { client, looked } = pickClient(
    exports,
    typeof namedOption === "string" ? namedOption : undefined,
  );
  if (!client) {
    io.err(
      `${file}: ${looked} is not a defineApi() client; export it as the default export, as "api", or name it with --export\n`,
    );
    return 2;
  }

  let result: ReturnType<typeof exportClient>;
  try {
    result = exportClient(client, overlay);
  } catch (cause) {
    // Core says only that this is not a client it built. The usual cause for a real client is a second copy of
    // `apixa` (the command from one install, the file importing another), each with its own registry.
    io.err(
      `${file}: ${looked} is not a client built by this copy of apixa (${cause instanceof Error ? cause.message : String(cause)}). ` +
        "Run the apixa that the file imports (for example `npx apixa` inside the project, not a global install), and export one client, not a defineApis() collection.\n",
    );
    return 1;
  }
  report(io, result.diagnostics);
  if (!result.document) return 1;

  const text =
    format === "json"
      ? `${JSON.stringify(result.document, null, 2)}\n`
      : // The YAML 1.1 schema decides which strings to quote: `yes`, `no`, `on`, `014` and `2020-01-01` are written
        // quoted, so a YAML 1.1 reader (PyYAML) and a YAML 1.2 reader get the same strings as the JSON twin.
        yaml!.stringify(result.document, {
          version: "1.2",
          schema: "yaml-1.1",
          sortMapEntries: true,
        });
  if (toStdout) {
    io.out(text);
    io.err("exported to stdout\n");
    return 0;
  }
  await io.mkdir(dirname(out));
  await io.writeFile(out, text);
  io.out(`exported ${out}\n`);
  return 0;
}
