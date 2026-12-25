import { buildClient } from "./api/client.js";
import type { defineApi as DefineApi } from "./api/define-api.js";
import type { ApixaPlugin, Capabilities } from "./plugins/capabilities.js";

export type { ApixaPlugin } from "./plugins/capabilities.js";

/**
 * `defineApi()` with the given capabilities. Same engine and types as `defineApi` of `apixa`; an option whose plugin is
 * missing is a `ConfigError` when the client is built.
 *
 * @example const defineApi = withPlugins(mock, strapi);
 */
export function withPlugins(...plugins: readonly ApixaPlugin[]): typeof DefineApi {
  const capabilities: Capabilities = Object.assign(
    {},
    ...plugins.map((plugin) => plugin.capabilities),
    { presets: Object.assign({}, ...plugins.map((plugin) => plugin.capabilities.presets)) },
  );
  const build = (config: unknown) => buildClient(config, capabilities);
  return ((...args: unknown[]) => (args.length === 0 ? build : build(args[0]))) as typeof DefineApi;
}

/** `defineApi()` without mocks, advanced transfers, file rules and pagination presets. Add them with {@link withPlugins}. */
export const defineApi: typeof DefineApi = /* @__PURE__ */ withPlugins();
