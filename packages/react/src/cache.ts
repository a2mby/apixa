import type { QueryClient } from "@tanstack/react-query";
import type { ResourceKeyFactory } from "./types.js";

/** Explicitly map a response to a complete entity and its cache identity. */
export type CompleteEntityMapping<T> = (
  response: T,
) => { id: unknown; entity: unknown } | undefined;

/**
 * Lists and infinite lists are one invalidation. Details, custom reads, and other resources
 * are not included; callers still seed or invalidate a detail explicitly.
 */
function invalidateListsAndInfinites(client: QueryClient, keys: ResourceKeyFactory): Promise<void> {
  return Promise.all([
    client.invalidateQueries({ queryKey: keys.lists() }),
    client.invalidateQueries({ queryKey: keys.infinites() }),
  ]).then(() => undefined);
}

/** Invalidate lists and infinite lists. A caller may explicitly map a complete entity to seed its detail. */
export async function syncCacheAfterCreate<T>(
  client: QueryClient,
  keys: ResourceKeyFactory,
  data: T,
  mapEntity?: CompleteEntityMapping<T>,
): Promise<void> {
  const mapped = mapEntity?.(data);
  if (mapped && mapped.id != null) client.setQueryData(keys.detail(mapped.id), mapped.entity);
  await invalidateListsAndInfinites(client, keys);
}

/** Invalidate detail and lists (including infinite lists) unless the caller explicitly supplies a complete entity. */
export async function syncCacheAfterUpdate<T>(
  client: QueryClient,
  keys: ResourceKeyFactory,
  data: T,
  variables: { id: unknown },
  mapEntity?: CompleteEntityMapping<T>,
): Promise<void> {
  const mapped = mapEntity?.(data);
  if (mapped && mapped.id != null) {
    client.setQueryData(keys.detail(mapped.id), mapped.entity);
    if (variables.id != null && variables.id !== mapped.id) {
      await client.invalidateQueries({ queryKey: keys.detail(variables.id) });
    }
  } else if (variables.id != null) {
    await client.invalidateQueries({ queryKey: keys.detail(variables.id) });
  }
  await invalidateListsAndInfinites(client, keys);
}

/** Remove the deleted detail and invalidate lists and infinite lists. */
export async function syncCacheAfterDelete(
  client: QueryClient,
  keys: ResourceKeyFactory,
  id: unknown,
): Promise<void> {
  await client.removeQueries({ queryKey: keys.detail(id) });
  await invalidateListsAndInfinites(client, keys);
}
