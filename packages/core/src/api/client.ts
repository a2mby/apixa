import { ConfigError } from "../errors/index.js";
import type { AuthOptions } from "../types/auth.js";
import { createAuthHooks } from "./auth.js";
import { parseBaseURL } from "../http/url.js";
import type { MockFileStorage, MockStore } from "../mock/index.js";
import type { Capabilities } from "../plugins/capabilities.js";
import type { ClientRuntime } from "../request/index.js";
import { createFetchTransport } from "../transport/fetch.js";
import type { Transport } from "../types/transport.js";
import { rememberDescription, type ResourceDescription } from "./describe.js";
import { createResourceClient } from "./resource-client.js";
import {
  mergeSerialization,
  rememberSettings,
  resolveScopeSettings,
  type ResolvedScope,
} from "./settings.js";
import { inheritErrorSchemas } from "../schema/index.js";
import { validateResource, validateRoot } from "./validate.js";

/** Mock state of one mocked resource: its records and the client's shared file store. */
export interface MockEntry {
  store: MockStore;
  resource: string;
  files: MockFileStorage;
}

/** Mock state per built client / resource client — scoped, garbage-collected with the client. */
export const mockEntries = new WeakMap<object, readonly MockEntry[]>();

/**
 * The single client-construction engine behind `defineApi()` and `defineApis()`. Validates
 * everything, resolves every operation once, and returns a frozen client. No network calls and
 * no dataset loading happen here.
 */
export function buildClient(
  config: unknown,
  capabilities: Capabilities,
  collection?: ResolvedScope,
  /** Name of this client in `defineApis()`. */
  clientName?: string,
): Record<string, Record<string, unknown>> {
  validateRoot(config);
  const apiScope = resolveScopeSettings("defineApi config", config, "api");
  const serialization = mergeSerialization(collection?.serialization, apiScope.serialization);
  const base = parseBaseURL(config.baseURL);
  const runtime: ClientRuntime = {
    base,
    transport: (config.transport as Transport | undefined) ?? createFetchTransport(),
    queryArrayFormat: serialization.queryArrayFormat ?? "repeat",
    query: serialization.query,
    querySerializer: serialization.querySerializer,
    capabilities,
    next: config.edition === "next",
    name: clientName,
  };
  const authLayer = config.auth
    ? { authHooks: createAuthHooks(config.auth as AuthOptions) }
    : undefined;
  const baseLayers = [authLayer, collection?.layer, apiScope.layer].filter(
    (layer): layer is NonNullable<typeof layer> => layer !== undefined,
  );

  const rootError = inheritErrorSchemas(
    undefined,
    (config.schema as { error?: unknown } | undefined)?.error,
  );
  const client: Record<string, Record<string, unknown>> = {};
  const all: MockEntry[] = [];
  const described: Record<string, ResourceDescription> = {};
  for (const [name, definition] of Object.entries(config.resources)) {
    validateResource(name, definition, capabilities, runtime.next);
    const built = createResourceClient(runtime, {
      name,
      definition,
      baseLayers,
      rootError,
      serialization,
    });
    const resource = Object.freeze(built.client);
    rememberSettings(resource, built.inspection);
    described[name] = built.description;
    if (built.store) {
      const entry = { store: built.store, resource: name, files: runtime.files! };
      mockEntries.set(resource, [entry]);
      all.push(entry);
    }
    client[name] = resource;
  }
  const frozen = Object.freeze(client);
  mockEntries.set(frozen, all);
  rememberDescription(frozen, () =>
    Object.freeze({
      version: 1 as const,
      baseURL: base.origin ? `${base.origin}${base.path}` : base.raw,
      ...(runtime.next ? { edition: "next" as const } : {}),
      ...(config.auth ? { auth: true as const } : {}),
      queryArrayFormat: runtime.queryArrayFormat,
      resources: Object.freeze(described),
    }),
  );
  return frozen;
}

function entriesOf(target: object, who: string): readonly MockEntry[] {
  const alias = (target as Record<symbol, object>)[Symbol.for("@apixa/mock-target")];
  const found = mockEntries.get(alias ?? target);
  if (!found || (found.length === 0 && !Object.isFrozen(target))) {
    throw new ConfigError(
      `${who} expects a mocked resource (api.users) or a client created by defineApi().`,
    );
  }
  return found;
}

/**
 * Reset mocked records to their seeded state and drop the files their writes stored. Pass one
 * mocked resource (`api.users`) or a whole client (`api`). Live resources are unaffected.
 */
export function resetMockState(target: object): void {
  for (const { store, files, resource } of entriesOf(target, "resetMock()")) {
    store.reset();
    // The store coordinates reference-aware cleanup through its file lifecycle hook.
    if (!store.resetFiles) files.clear(resource);
  }
}

/** The virtual file store behind a mocked resource or client (`undefined` when nothing is mocked). */
export function mockFileStorage(target: object): MockFileStorage | undefined {
  return entriesOf(target, "mockFiles()")[0]?.files;
}
