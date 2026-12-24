import { runAdvanced, validateAdvanced } from "../transfer/advanced.js";
import { streamLimit, validateRequestFiles } from "../validation/check.js";
import { assertLimits, assertRules, resolveFieldRules } from "../validation/rules.js";
import type { ApixaPlugin } from "./capabilities.js";

/** @internal */
export const transferEngine = {
  runAdvanced,
  validateAdvanced,
  validateRequestFiles,
  streamLimit,
  assertRules,
  assertLimits,
  resolveFieldRules,
};

/** Advanced transfers (`transfer`) and file rules (`fileFields` with rules, `fileLimits`). */
export const transfers: ApixaPlugin = {
  name: "transfers",
  capabilities: { transfers: transferEngine },
};
