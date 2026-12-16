// The `apixa` command. One command today: `apixa export <file>`. This module runs when it is loaded, so it is only ever
// the entry of the published bin and is never imported by other code. It imports the export command alone, never the
// generator, which needs optional peers (ajv, esbuild, openapi-typescript) that `apixa export` does not.
import { EXPORT_USAGE, runExportCommand } from "./node/export-cli.js";
import { nodeIo } from "./node/io.js";

const [command, ...rest] = process.argv.slice(2);
const io = nodeIo();

async function main(): Promise<number> {
  if (command === "export") return runExportCommand(rest, io);
  const help = command === undefined || command === "-h" || command === "--help";
  const text = `usage: apixa <command>\n\ncommands:\n  export   write a defineApi() client as an OpenAPI 3.1 document\n\n${EXPORT_USAGE}\n`;
  (help ? io.out : io.err)(help ? text : `unknown command ${command}\n\n${text}`);
  return help ? 0 : 2;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (cause: unknown) => {
    process.stderr.write(`apixa: ${cause instanceof Error ? cause.message : String(cause)}\n`);
    process.exitCode = 1;
  },
);
