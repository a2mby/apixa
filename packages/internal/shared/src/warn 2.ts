/**
 * Development-only diagnostics for integrations. A warning never changes behavior and never
 * throws: it prints once per cause with `console.warn`, and only where `process.env.NODE_ENV` exists
 * and is not `"production"`. Core has its own copy of the two helpers (it cannot import this
 * package), and the code is small enough that they are kept side by side.
 */
const printed = new Set<string>();

function isDevelopment(): boolean {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env?.NODE_ENV;
  return env !== undefined && env !== "production";
}

function warnOnce(cause: string, message: string): void {
  if (printed.has(cause)) return;
  printed.add(cause);
  console.warn(`[apixa] ${message}`);
}

const MAX_TRACKED_KEYS = 1000;
/** Root key (scope + queryKey) → identity of the first resource that used it. */
const owners = new Map<string, string>();

/**
 * Warn when two different resources use one `queryKey`: they would share one cache entry and show
 * each other's data. A resource is identified by its name and path, so a client that is created
 * again (hot reload, a test) is still the same resource. Objects that are not Apixa resource clients
 * are ignored.
 */
export function checkQueryKeyOwner(
  resource: object,
  queryKey: readonly unknown[],
  scope?: readonly unknown[],
): void {
  if (!isDevelopment()) return;
  const identity = (resource as { [key: symbol]: unknown })[Symbol.for("apixa.resource")] as
    { name: string; path: string } | undefined;
  if (!identity) return;
  let root: string;
  try {
    root = JSON.stringify([scope ?? [], queryKey]);
  } catch {
    return;
  }
  const id = `${identity.name} (${identity.path})`;
  const owner = owners.get(root);
  if (owner === undefined) {
    if (owners.size < MAX_TRACKED_KEYS) owners.set(root, id);
    return;
  }
  if (owner === id) return;
  warnOnce(
    `query-key:${root}:${[owner, id].sort().join("|")}`,
    `The resources ${owner} and ${id} use the same queryKey ${JSON.stringify(queryKey)}, so they share one cache entry and show each other's data. Give each resource its own queryKey.`,
  );
}
