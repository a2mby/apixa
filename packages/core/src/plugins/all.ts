import { PRESETS } from "../api/presets.js";
import type { Capabilities } from "./capabilities.js";
import { mockEngine } from "./mock.js";
import { transferEngine } from "./transfers.js";

/** Everything: what `defineApi()` and `defineApis()` of `apixa` register. */
export const ALL_CAPABILITIES: Capabilities = {
  mock: mockEngine,
  transfers: transferEngine,
  presets: PRESETS,
};
