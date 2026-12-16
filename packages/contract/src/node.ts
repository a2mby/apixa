// The Node-only entry of @apixa/contract: file reading, tool wrappers and the command layer.
// Pure modules (loader, reader, planner, exporter) live behind `index.ts` and never import Node built-ins.
export { generateClient } from "./node/generate.js";
export type { GenerateOptions, GeneratedFiles } from "./node/generate.js";
