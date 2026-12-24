import {
  defaultShouldDehydrateQuery,
  dehydrate as dehydrateTanStack,
  type DehydratedState,
  type DehydrateOptions,
} from "@tanstack/react-query";
import { isSensitiveKey } from "@apixa/internal-shared";
import type { QueryClient } from "./query-client.js";

export type { DehydratedState, DehydrateOptions };

/** Do not walk past this depth. A cycle is skipped, not thrown. */
const DEHYDRATE_WALK_DEPTH = 16;

function isBinaryLeaf(value: object): boolean {
  return (
    (typeof Blob !== "undefined" && value instanceof Blob) ||
    value instanceof ArrayBuffer ||
    (typeof SharedArrayBuffer !== "undefined" && value instanceof SharedArrayBuffer) ||
    (typeof ReadableStream !== "undefined" && value instanceof ReadableStream) ||
    (typeof FormData !== "undefined" && value instanceof FormData) ||
    ArrayBuffer.isView(value)
  );
}

/**
 * Data that must not be handed to a Server -> Client boundary: a stream is single-use (serializing
 * it consumes it), and a `Blob` / `File` / `ArrayBuffer` / typed array / `FormData` copies bytes
 * into the page payload or collapses to `{}` (a `SharedArrayBuffer` always does). Nested values
 * count. The client fetches such queries itself; everything else is dehydrated exactly as before.
 */
function isBinary(value: unknown): boolean {
  const seen = new Set<object>();
  const walk = (current: unknown, depth: number): boolean => {
    if (current === null || typeof current !== "object") return false;
    if (isBinaryLeaf(current)) return true;
    if (depth > DEHYDRATE_WALK_DEPTH || seen.has(current)) return false;
    seen.add(current);
    for (const child of Array.isArray(current) ? current : Object.values(current)) {
      if (walk(child, depth + 1)) return true;
    }
    return false;
  };
  return walk(value, 0);
}

/**
 * Serialize a (typically request-scoped) client's cache for `ApixaHydrationBoundary`. A query is
 * left out when it is `sensitive`, or when its data is, or contains, a blob, binary view, `ArrayBuffer`,
 * `FormData`, or stream.
 * A `shouldDehydrateQuery` option still applies on top (both must agree).
 */
export function dehydrate(client: QueryClient, options?: DehydrateOptions): DehydratedState {
  const shouldDehydrateQuery = options?.shouldDehydrateQuery ?? defaultShouldDehydrateQuery;
  return dehydrateTanStack(client, {
    ...options,
    shouldDehydrateQuery: (query) =>
      shouldDehydrateQuery(query) && !isSensitiveKey(query.queryKey) && !isBinary(query.state.data),
  });
}
