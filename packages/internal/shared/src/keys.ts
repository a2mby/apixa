/** Hierarchical resource cache keys. Plain arrays only: no framework or query-library types. */
export type ResourceKeysInput = {
  queryKey: readonly unknown[];
  /** Resource client. Its identity follows `queryKey` (F-054). */
  resource?: object;
  scope?: readonly unknown[];
  /** Replace arguments, ids and queries in the keys with an opaque value (`isSensitiveKey`). */
  sensitive?: boolean;
};

export type ResourceKeys = {
  all: () => readonly unknown[];
  lists: () => readonly unknown[];
  list: (query?: unknown) => readonly unknown[];
  detail: (id: unknown, rest?: readonly unknown[]) => readonly unknown[];
  operation: (op: string, parts?: readonly unknown[]) => readonly unknown[];
  infinites: () => readonly unknown[];
  infinite: (op?: string, parts?: readonly unknown[]) => readonly unknown[];
  mutation: (op: string) => readonly unknown[];
};

/** What Core writes on every resource client. `key` is part of every query key of the resource. */
export type ResourceIdentity = { name: string; path: string; base?: string; key: string };

export function resourceIdentity(resource: object | undefined): ResourceIdentity | undefined {
  return (resource as { [key: symbol]: ResourceIdentity | undefined } | undefined)?.[
    Symbol.for("apixa.resource")
  ];
}

/**
 * Hierarchical keys, where `resource` is `"users:/users"`, or `"billing.users:/users"` in `defineApis()`:
 * `[...scope, ...queryKey, resource]`
 * `[...scope, ...queryKey, resource, "list", query?]`
 * `[...scope, ...queryKey, resource, "detail", id]`
 * `[...scope, ...queryKey, resource, "operation", op, ...args]`
 * `[...scope, ...queryKey, resource, "infinite", op, ...keyParts]` (InfiniteData, never shared with lists)
 * `[...scope, ...queryKey, resource, "mutation", op]`
 *
 * The resource comes after `queryKey`, so `invalidateQueries({ queryKey: ["users"] })` written by hand
 * still matches, while two resources with one `queryKey` never share an entry.
 *
 * With `sensitive`, everything after the kind is one opaque segment.
 */
export function createResourceKeys(input: ResourceKeysInput): ResourceKeys {
  const key = resourceIdentity(input.resource)?.key;
  const root: readonly unknown[] = [
    ...(input.scope ?? []),
    ...input.queryKey,
    ...(key === undefined ? [] : [key]),
  ];

  const segments = (parts: readonly unknown[]) => (input.sensitive ? [opaque(parts)] : parts);
  return {
    all: () => root,
    lists: () => [...root, "list"],
    list: (query) => [...root, "list", ...segments(query === undefined ? [] : [query])],
    detail: (id, rest = []) => [
      ...root,
      "detail",
      ...segments([id]),
      ...(rest.length === 0 ? [] : segments(rest)),
    ],
    operation: (op, parts = []) => [...root, "operation", op, ...segments(parts)],
    infinites: () => [...root, "infinite"],
    infinite: (op = "getAll", parts = []) => [...root, "infinite", op, ...segments(parts)],
    mutation: (op) => [...root, "mutation", op],
  };
}

const SENSITIVE = "apixa:sensitive:";
let seeds: Uint32Array | undefined;

/**
 * One segment that stands for `value` in a key: equal values give an equal segment in this process and
 * a different one in every other process, so a segment that leaves the page says nothing about the
 * value. Four 32-bit lanes with random seeds keep two values from sharing one cache entry by accident.
 */
function opaque(value: readonly unknown[]): string {
  seeds ??= crypto.getRandomValues(new Uint32Array(4));
  const text = stableText(value);
  const lanes = Array.from(seeds, (seed, lane) => {
    let hash = seed;
    for (let i = 0; i < text.length; i++) {
      hash = Math.imul(hash ^ text.charCodeAt(i), 0x9e3779b1 + lane * 0x3d4d51c2);
      hash ^= hash >>> 15;
    }
    hash = Math.imul(hash ^ text.length, 0x85ebca6b);
    return ((hash ^ (hash >>> 13)) >>> 0).toString(36);
  });
  return SENSITIVE + lanes.join("-");
}

/** JSON with sorted object keys, the equality TanStack uses for query keys. */
function stableText(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item !== null && typeof item === "object" && Object.getPrototypeOf(item) === Object.prototype
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, (item as Record<string, unknown>)[key]]),
        )
      : item,
  );
}

/** Whether a key was built with `sensitive`. The key carries the mark, so entries written by hand have it too. */
export function isSensitiveKey(queryKey: readonly unknown[]): boolean {
  return queryKey.some((part) => typeof part === "string" && part.startsWith(SENSITIVE));
}
