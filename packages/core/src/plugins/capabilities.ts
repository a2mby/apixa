import { ConfigError } from "../errors/index.js";
import type { PresetTable } from "../api/pagination.js";
import type { mockEngine } from "./mock.js";
import type { transferEngine } from "./transfers.js";

/** What a client can do beyond plain requests. `apixa` registers all of it, `apixa/lite` what it is given. */
export interface Capabilities {
  readonly mock?: typeof mockEngine;
  readonly transfers?: typeof transferEngine;
  readonly presets?: PresetTable;
}

/** A capability for `withPlugins()` of `apixa/lite`. Opaque: use the ones `apixa/plugins/*` exports. */
export interface ApixaPlugin {
  readonly name: string;
  /** @internal */
  readonly capabilities: Capabilities;
}

/** The capability an option needs, or a `ConfigError` that names the plugin to add. */
export function requireCapability<K extends "mock" | "transfers">(
  capabilities: Capabilities,
  key: K,
  where: string,
): NonNullable<Capabilities[K]> {
  const found = capabilities[key];
  if (!found)
    throw new ConfigError(
      `${where} needs a plugin: import { ${key} } from "apixa/plugins/${key}" and build the client with withPlugins(${key}) of "apixa/lite".`,
    );
  return found;
}
