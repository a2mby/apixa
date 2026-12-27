// The `apixa` command: `export`, `validate`, `generate` and `doctor`. This module runs when it is loaded, so it is only ever the
// entry of the published bin and is never imported by other code. It imports no generator: `generate` loads the
// generator and its optional peers (ajv, ajv-formats, esbuild, openapi-typescript, typescript) when it runs, so
// `apixa export` and `apixa validate` work without them.
import {
  GENERATE_USAGE,
  runGenerateCommand,
  runValidateCommand,
  VALIDATE_USAGE,
} from "./node/contract-cli.js";
import { DOCTOR_USAGE, runDoctorCommand } from "./node/doctor.js";
import { EXPORT_USAGE, runExportCommand } from "./node/export-cli.js";
import { nodeIo } from "./node/io.js";

const [command, ...rest] = process.argv.slice(2);
const io = nodeIo();

const HELP = [
  "usage: apixa <command>",
  "",
  "commands:",
  "  export     write a defineApi() client as an OpenAPI 3.1 document",
  "  validate   check OpenAPI contracts against the Apixa profile",
  "  generate   write a typed apixa client (and, with -b, a backend) from an OpenAPI contract",
  "  doctor     check a project that uses apixa: strict mode, peers, query keys and scopes",
  "",
  "Run apixa <command> --help for its options.",
  "",
  EXPORT_USAGE,
  "",
  VALIDATE_USAGE,
  "",
  GENERATE_USAGE,
  "",
  DOCTOR_USAGE,
].join("\n");

async function main(): Promise<number> {
  if (command === "export") return runExportCommand(rest, io);
  if (command === "validate") return runValidateCommand(rest, io);
  if (command === "generate") return runGenerateCommand(rest, io);
  if (command === "doctor") return runDoctorCommand(rest, io);
  const help = command === undefined || command === "-h" || command === "--help";
  (help ? io.out : io.err)(help ? `${HELP}\n` : `unknown command ${command}\n\n${HELP}\n`);
  return help ? 0 : 2;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (cause: unknown) => {
    const message = cause instanceof Error ? cause.message : String(cause);
    process.stderr.write(
      `apixa: ${/call stack/.test(message) ? "the input is nested too deeply" : message}\n`,
    );
    process.exitCode = 1;
  },
);
