// The Node-only entry of @apixa/contract: file reading, tool wrappers and the command layer.
// Pure modules (loader, reader, planner, exporter) live behind `index.ts` and never import Node built-ins.
export { generateClient } from "./node/generate.js";
export type { GenerateOptions, GeneratedFiles } from "./node/generate.js";
export { runCli, EXTERNAL_GENERATORS } from "./node/cli.js";
export type { CliIo, ExitCode } from "./node/cli.js";
export { nodeIo, loadModule } from "./node/io.js";
export { runDoctorCommand, satisfies, DOCTOR_USAGE } from "./node/doctor.js";
export { runExportCommand, EXPORT_USAGE } from "./node/export-cli.js";
export type { ExportCliIo, ExportExitCode } from "./node/export-cli.js";
export {
  runValidateCommand,
  runGenerateCommand,
  BACKENDS,
  DEFAULT_GENERATOR_VERSION,
  VALIDATE_USAGE,
  GENERATE_USAGE,
} from "./node/contract-cli.js";
export type { ContractCliIo, ContractExitCode } from "./node/contract-cli.js";
