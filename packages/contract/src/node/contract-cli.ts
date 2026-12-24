import { BUILTIN_CONVENTIONS } from "@apixa/core";
import { errorsOf, formatDiagnostic, type Diagnostic } from "../diagnostics.js";
import { formatOf, loadContractBytes } from "../load.js";
import { foreignView } from "../reader/extensions.js";
import { isClientName, validateContract } from "../generate/plan.js";

/**
 * What `apixa validate` and `apixa generate` touch outside memory. `exec` runs one program with an argument list and no
 * shell; it rejects when the program cannot be started (for example, it is not installed).
 */
export interface ContractCliIo {
  out(text: string): void;
  err(text: string): void;
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, text: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  exec(
    command: string,
    args: readonly string[],
    options: { env?: Record<string, string> },
  ): Promise<{ code: number }>;
}

/** Process exit codes, as `apixa export`: 0 done, 1 the contract or a tool failed, 2 the command line is wrong. */
export type ContractExitCode = 0 | 1 | 2;

/**
 * The OpenAPI Generator version `-b` runs. Changed only in a reviewed pull request that also runs the interoperability
 * gate G-4 (`scripts/verify-interop.mjs`); `--generator-version` overrides it for one run.
 */
export const DEFAULT_GENERATOR_VERSION = "7.28.0";

/** The backends `-b` accepts: each is an existing OpenAPI Generator generator Apixa runs and does not own. */
export const BACKENDS: Readonly<
  Record<
    string,
    { readonly generator: string; readonly beta: boolean; readonly description: string }
  >
> = Object.freeze({
  laravel: { generator: "php-laravel", beta: false, description: "Laravel (PHP) server" },
  express: {
    generator: "nodejs-express-server",
    beta: true,
    description: "Express (Node.js) server, beta",
  },
  fastapi: {
    generator: "python-fastapi",
    beta: true,
    description: "FastAPI (Python) server, beta",
  },
});

/** Backends asked for that have no reliable pinned tool, with the reason the command prints. */
const UNSUPPORTED_BACKENDS: Readonly<Record<string, string>> = Object.freeze({
  django: `OpenAPI Generator ${DEFAULT_GENERATOR_VERSION} has no Django server generator and no other reliable tool is known`,
});

const INSTALL_GENERATOR =
  "npm install -g @openapitools/openapi-generator-cli (it runs on Java 11 or later)";

export const VALIDATE_USAGE = [
  "usage: apixa validate <contract>... [--name <identifier>]",
  "",
  "Checks each .yaml, .yml or .json contract against the Apixa OpenAPI profile and prints its diagnostics.",
  "It checks the contract only: the packages that generate needs are not loaded or checked.",
  "",
  "options:",
  "  --name <identifier>       the client name generate will use (default: from the file name)",
  "  -h, --help                show this help",
].join("\n");

export const GENERATE_USAGE = [
  "usage: apixa generate <contract> [options]",
  "",
  "Reads a .yaml, .yml or .json contract and writes a typed apixa client: <name>.api.ts, its types and",
  "validators, and <name>.openapi.json (the contract without x-apixa and other extensions, for other tools).",
  "",
  "options:",
  "  -o, --out <dir>               where to write (default: ./generated)",
  "  --name <identifier>           lower-case name of the client (default: from the file name)",
  "  --allow-unbounded             accept unbounded strings, patterns and uniqueItems (off the secure profile)",
  `  -b, --backend <name>          also generate a backend from <name>.openapi.json into <dir>/<name>/: ${Object.keys(BACKENDS).join(", ")}`,
  `  --generator-version <x.y.z>   the OpenAPI Generator version for -b (default: ${DEFAULT_GENERATOR_VERSION})`,
  "  -h, --help                    show this help",
  "",
  "generate needs the optional packages ajv, ajv-formats, esbuild, openapi-typescript and typescript;",
  "-b needs OpenAPI Generator: " + INSTALL_GENERATOR + ".",
].join("\n");

interface Parsed {
  positional: string[];
  options: Map<string, string | true>;
  problem?: string;
}

/** Strict flags: an unknown option or a missing value is a usage error, never ignored. */
function parse(
  args: readonly string[],
  valueFlags: Readonly<Record<string, string>>,
  booleanFlags: Readonly<Record<string, string>>,
): Parsed {
  const positional: string[] = [];
  const options = new Map<string, string | true>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "-" || !arg.startsWith("-")) {
      positional.push(arg);
      continue;
    }
    const value = valueFlags[arg];
    const flag = booleanFlags[arg];
    if (value !== undefined) {
      const next = args[i + 1];
      if (next === undefined || next.startsWith("-"))
        return { positional, options, problem: `${arg} needs a value` };
      if (options.has(value)) return { positional, options, problem: `${arg} is given twice` };
      options.set(value, next);
      i++;
    } else if (flag !== undefined) options.set(flag, true);
    else return { positional, options, problem: `unknown option ${arg}` };
  }
  return { positional, options };
}

function print(
  io: Pick<ContractCliIo, "err" | "out">,
  diagnostics: readonly Diagnostic[],
  prefix = "",
): void {
  for (const d of diagnostics)
    (d.severity === "error" ? io.err : io.out)(`${prefix}${formatDiagnostic(d)}\n`);
}

function usageError(io: ContractCliIo, message: string, usage: string): ContractExitCode {
  io.err(`${message}\n\n${usage}\n`);
  return 2;
}

/** Reads one contract. The format comes from the extension, never from the contents. */
export async function readContract(
  io: Pick<ContractCliIo, "err" | "out" | "readFile">,
  path: string,
): Promise<unknown> {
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
  print(io, loaded.diagnostics, `${path}: `);
  return errorsOf(loaded.diagnostics).length > 0 ? undefined : loaded.data;
}

/** `apixa validate <contract>...`: profile diagnostics per file, `<file>: valid`, exit 1 when any file has an error. */
export async function runValidateCommand(
  args: readonly string[],
  io: ContractCliIo,
): Promise<ContractExitCode> {
  const { positional, options, problem } = parse(
    args,
    { "--name": "name" },
    { "-h": "help", "--help": "help" },
  );
  if (options.has("help")) return (io.out(`${VALIDATE_USAGE}\n`), 0);
  if (problem) return usageError(io, problem, VALIDATE_USAGE);
  if (positional.length === 0)
    return usageError(io, "validate needs at least one contract file", VALIDATE_USAGE);
  const named = options.get("name") as string | undefined;
  if (named !== undefined && !CLIENT_NAME.test(named))
    return usageError(io, badName(named), VALIDATE_USAGE);
  let failed = false;
  for (const file of positional) {
    const data = await readContract(io, file);
    if (data === undefined) {
      failed = true;
      continue;
    }
    const diagnostics = validateContract(data, {
      builtins: BUILTIN_CONVENTIONS,
      secure: true,
      name: named ?? nameFrom(file),
    });
    print(io, diagnostics);
    if (errorsOf(diagnostics).length > 0) failed = true;
    else io.out(`${file}: valid\n`);
  }
  return failed ? 1 : 0;
}

const CLIENT_NAME = /^[a-z][a-zA-Z0-9]*$/;
const badName = (name: string): string =>
  `--name must be an identifier that starts with a lower-case letter, not ${JSON.stringify(name)}`;

/**
 * The client name both commands take from a file name: `store.apixa.yaml` and `store.yaml` give `store`. A file name
 * such as `my-api.yaml` or `class.yaml` gives none: `generate` then asks for `--name`, `validate` has no name to check.
 */
function nameFrom(file: string): string | undefined {
  const base = file.split(/[\\/]/).pop() ?? "";
  const name = base.replace(/\.(apixa\.)?(ya?ml|json)$/i, "").toLowerCase();
  return CLIENT_NAME.test(name) && isClientName(name) ? name : undefined;
}

const STATUS_RANGE = /^[1-5]XX$/i;

/**
 * Backends whose pinned generator cannot handle a response status range, a known limit kept as an expected failure in
 * G-4: the command warns before it runs them. `express` handles ranges.
 */
const STATUS_RANGE_LIMITS: Readonly<Record<string, string>> = Object.freeze({
  laravel: "a PHP identifier",
  fastapi: "a Python dictionary key",
});

/** True when any operation declares a response status range such as `2XX`. */
function hasStatusRange(contract: unknown): boolean {
  const paths = (contract as { paths?: unknown } | null)?.paths;
  if (typeof paths !== "object" || paths === null) return false;
  for (const item of Object.values(paths as Record<string, unknown>)) {
    if (typeof item !== "object" || item === null) continue;
    for (const operation of Object.values(item as Record<string, unknown>)) {
      const responses = (operation as { responses?: unknown } | null)?.responses;
      if (typeof responses === "object" && responses !== null)
        if (Object.keys(responses).some((status) => STATUS_RANGE.test(status))) return true;
    }
  }
  return false;
}

/**
 * Runs the pinned OpenAPI Generator for one backend. The pin is set with `version-manager set` first (the npm wrapper
 * reads its JAR version from there), so a generation never runs on whatever version happens to be installed.
 */
async function runBackend(
  io: ContractCliIo,
  backend: string,
  openapi: string,
  out: string,
  version: string,
): Promise<ContractExitCode> {
  const { generator, beta } = BACKENDS[backend]!;
  if (beta)
    io.err(`${backend}: OpenAPI Generator marks ${generator} as beta; review the generated code\n`);
  const run = async (args: readonly string[]): Promise<number | undefined> => {
    try {
      return (await io.exec("openapi-generator-cli", args, {})).code;
    } catch (cause) {
      io.err(
        `${backend}: could not run openapi-generator-cli (${cause instanceof Error ? cause.message : String(cause)}). Install it: ${INSTALL_GENERATOR}\n`,
      );
      return undefined;
    }
  };
  const pinned = await run(["version-manager", "set", version]);
  if (pinned === undefined) return 1;
  if (pinned !== 0) {
    io.err(`${backend}: could not pin openapi-generator-cli to ${version} (exit ${pinned})\n`);
    return 1;
  }
  await io.mkdir(out);
  const code = await run(["generate", "-i", openapi, "-g", generator, "-o", out]);
  if (code === undefined) return 1;
  if (code !== 0) {
    io.err(`${backend}: openapi-generator-cli exited with ${code}\n`);
    return 1;
  }
  io.out(
    `generated the ${backend} backend in ${out} (OpenAPI Generator ${version}, ${generator})\n`,
  );
  return 0;
}

/**
 * `apixa generate <contract>`: the typed client, `<name>.openapi.json`, and with `-b` a backend generated from that
 * file. The generator's tools are optional peers loaded here and nowhere else; a backend tool never sees a document the
 * profile rejects, and never sees Apixa's extensions.
 */
export async function runGenerateCommand(
  args: readonly string[],
  io: ContractCliIo,
): Promise<ContractExitCode> {
  const { positional, options, problem } = parse(
    args,
    {
      "-o": "out",
      "--out": "out",
      "--name": "name",
      "-b": "backend",
      "--backend": "backend",
      "--generator-version": "generator-version",
    },
    { "--allow-unbounded": "allow-unbounded", "-h": "help", "--help": "help" },
  );
  if (options.has("help")) return (io.out(`${GENERATE_USAGE}\n`), 0);
  if (problem) return usageError(io, problem, GENERATE_USAGE);
  const [file, extra] = positional;
  if (file === undefined) return usageError(io, "generate needs the contract file", GENERATE_USAGE);
  if (extra !== undefined) return usageError(io, `unexpected argument ${extra}`, GENERATE_USAGE);

  const backend = options.get("backend") as string | undefined;
  if (backend !== undefined && !Object.hasOwn(BACKENDS, backend)) {
    const supported = `supported backends: ${Object.keys(BACKENDS).join(", ")}`;
    const reason = Object.hasOwn(UNSUPPORTED_BACKENDS, backend)
      ? UNSUPPORTED_BACKENDS[backend]
      : undefined;
    return usageError(
      io,
      reason
        ? `-b ${backend} is not supported: ${reason}; ${supported}`
        : `unknown backend ${backend}; ${supported}`,
      GENERATE_USAGE,
    );
  }
  const versionOption = options.get("generator-version") as string | undefined;
  if (versionOption !== undefined && backend === undefined)
    return usageError(io, "--generator-version applies only with -b <backend>", GENERATE_USAGE);
  if (versionOption !== undefined && !/^\d+\.\d+\.\d+$/.test(versionOption))
    return usageError(
      io,
      `--generator-version must be an exact x.y.z version, not ${versionOption}: a generator is always pinned`,
      GENERATE_USAGE,
    );
  const named = options.get("name") as string | undefined;
  const name = named ?? nameFrom(file);
  if (name === undefined || !CLIENT_NAME.test(name))
    return usageError(
      io,
      name !== undefined
        ? badName(name)
        : `cannot make a client name from ${JSON.stringify(file)}; pass --name <identifier>`,
      GENERATE_USAGE,
    );
  const out =
    ((options.get("out") as string | undefined) ?? "generated").replace(/[\\/]+$/, "") || ".";

  const data = await readContract(io, file);
  if (data === undefined) return 1;

  // Loaded only here: `apixa export` and `apixa validate` never load the generator or its optional peers.
  const { generateClient } = await import("./generate.js");
  const { files, diagnostics } = await generateClient(data, {
    name,
    allowUnbounded: options.has("allow-unbounded"),
  });
  print(io, diagnostics);
  if (errorsOf(diagnostics).length > 0 || files.size === 0) {
    if (diagnostics.some((d) => d.code === "APX200"))
      io.err(
        "install the optional packages generate needs: npm install -D ajv ajv-formats esbuild openapi-typescript typescript\n",
      );
    return 1;
  }
  const openapi = `${out}/${name}.openapi.json`;
  await io.mkdir(out);
  for (const [fileName, text] of files) await io.writeFile(`${out}/${fileName}`, text);
  await io.writeFile(openapi, `${JSON.stringify(foreignView(data), null, 2)}\n`);
  io.out(`generated ${files.size + 1} files in ${out}\n`);

  if (backend === undefined) return 0;
  const rangeLimit = STATUS_RANGE_LIMITS[backend];
  if (rangeLimit !== undefined && hasStatusRange(data))
    io.err(
      `${backend}: ${BACKENDS[backend]!.generator} ${DEFAULT_GENERATOR_VERSION} writes a status range such as 2XX into ${rangeLimit} that does not parse; use exact statuses in the contract or fix the generated file\n`,
    );
  return runBackend(
    io,
    backend,
    openapi,
    `${out}/${backend}`,
    versionOption ?? DEFAULT_GENERATOR_VERSION,
  );
}
