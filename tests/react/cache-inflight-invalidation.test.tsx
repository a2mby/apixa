/** @vitest-environment jsdom */
import { InfiniteQueryObserver, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import {
  syncCacheAfterCreate,
  syncCacheAfterDelete,
  syncCacheAfterUpdate,
} from "../../packages/react/src/cache.js";
import { createResourceKeys } from "../../packages/react/src/keys.js";
import { deferred, newClient } from "../helpers/query.js";

type User = { id: string; name: string };
type Page = { pages: User[][]; pageParams: number[] };

const ada: User = { id: "1", name: "Ada" };
const staleUser: User = { id: "1", name: "stale" };
const freshUser: User = { id: "2", name: "fresh" };
const cachedPage: Page = { pages: [[ada]], pageParams: [0] };
const keys = createResourceKeys({ queryKey: ["users"], resource: {} });

/**
 * Seed a successful entry, then start one inactive refetch and hold its response.
 * `prefetch*` does not mount an observer.
 */
async function prefetchHeld<T>(
  client: ReturnType<typeof newClient>,
  queryKey: readonly unknown[],
  cached: T,
  infinite: boolean,
) {
  client.setQueryData(queryKey, cached);
  const gate = deferred<T extends Page ? User[] : T>();
  const calls = { count: 0 };
  const pending = infinite
    ? client.prefetchInfiniteQuery({
        queryKey,
        initialPageParam: 0,
        queryFn: () => {
          calls.count += 1;
          return gate.promise as Promise<User[]>;
        },
      })
    : client.prefetchQuery({
        queryKey,
        queryFn: () => {
          calls.count += 1;
          return gate.promise as Promise<T>;
        },
      });
  await Promise.resolve();
  expect(client.getQueryState(queryKey)?.fetchStatus).toBe("fetching");
  expect(client.getQueryCache().find({ queryKey })?.getObserversCount()).toBe(0);
  expect(calls.count).toBe(1);
  return { gate, calls, pending };
}

async function settleStale<T>(
  pending: Promise<unknown>,
  gate: { resolve: (value: T) => void },
  value: T,
) {
  gate.resolve(value);
  await pending;
  await Promise.resolve();
}

describe("in-flight list fetches during advanced cache sync", () => {
  it.each(["create", "update", "delete"] as const)(
    "an inactive infinite fetch already running when syncCacheAfter%s runs cannot clear invalidation",
    async (name) => {
      const client = newClient();
      const held = await prefetchHeld(client, keys.infinite("getAll"), cachedPage, true);
      if (name === "create") await syncCacheAfterCreate(client, keys, { id: "2" });
      else if (name === "update")
        await syncCacheAfterUpdate(client, keys, { id: "1" }, { id: "1" });
      else await syncCacheAfterDelete(client, keys, "1");

      expect(held.calls.count).toBe(1);
      expect(client.getQueryState(keys.infinite("getAll"))?.fetchStatus).toBe("idle");
      expect(client.getQueryState(keys.infinite("getAll"))?.isInvalidated).toBe(true);

      await settleStale(held.pending, held.gate, [staleUser]);

      expect(client.getQueryData(keys.infinite("getAll"))).toEqual(cachedPage);
      expect(client.getQueryState(keys.infinite("getAll"))?.isInvalidated).toBe(true);
      expect(held.calls.count).toBe(1);
    },
  );

  it("an inactive list fetch has the same race and is stopped the same way", async () => {
    const client = newClient();
    const cached = [ada];
    const held = await prefetchHeld(client, keys.list(), cached, false);
    await syncCacheAfterCreate(client, keys, { id: "2" });

    expect(held.calls.count).toBe(1);
    expect(client.getQueryState(keys.list())?.isInvalidated).toBe(true);
    expect(client.getQueryState(keys.list())?.fetchStatus).toBe("idle");

    await settleStale(held.pending, held.gate, [staleUser]);

    expect(client.getQueryData(keys.list())).toEqual(cached);
    expect(client.getQueryState(keys.list())?.isInvalidated).toBe(true);
    expect(held.calls.count).toBe(1);
  });

  it("an idle inactive list is marked stale and is not fetched", async () => {
    const client = newClient();
    client.setQueryData(keys.list(), [ada]);
    client.setQueryData(keys.infinite("getAll"), cachedPage);
    await syncCacheAfterUpdate(client, keys, { name: "Grace" }, { id: "1" });

    expect(client.getQueryState(keys.list())?.isInvalidated).toBe(true);
    expect(client.getQueryState(keys.list())?.fetchStatus).toBe("idle");
    expect(client.getQueryData(keys.list())).toEqual([ada]);
    expect(client.getQueryState(keys.infinite("getAll"))?.isInvalidated).toBe(true);
    expect(client.getQueryState(keys.infinite("getAll"))?.fetchStatus).toBe("idle");
    expect(client.getQueryData(keys.infinite("getAll"))).toEqual(cachedPage);
    expect(client.getQueryData(keys.detail("1"))).toBeUndefined();
  });

  it("an in-flight detail fetch is not cancelled by list synchronization", async () => {
    const client = newClient();
    client.setQueryData(keys.detail("1"), ada);
    const gate = deferred<User>();
    const pending = client.prefetchQuery({
      queryKey: keys.detail("1"),
      queryFn: () => gate.promise,
    });
    await Promise.resolve();
    expect(client.getQueryState(keys.detail("1"))?.fetchStatus).toBe("fetching");

    await syncCacheAfterCreate(client, keys, { id: "9" }, (response) => ({
      id: response.id,
      entity: { id: response.id, name: "Lin" },
    }));

    expect(client.getQueryState(keys.detail("1"))?.fetchStatus).toBe("fetching");
    expect(client.getQueryState(keys.detail("1"))?.isInvalidated).toBe(false);
    expect(client.getQueryData(keys.detail("9"))).toEqual({ id: "9", name: "Lin" });

    gate.resolve({ id: "1", name: "from-detail" });
    await pending;
    expect(client.getQueryData(keys.detail("1"))).toEqual({ id: "1", name: "from-detail" });
  });

  it("an active infinite observer still refetches, and the pre-write response does not win", async () => {
    const client = newClient();
    const gates: Array<ReturnType<typeof deferred<User[]>>> = [];
    const observer = new InfiniteQueryObserver(client, {
      queryKey: keys.infinite("getAll"),
      initialPageParam: 0,
      getNextPageParam: () => undefined,
      queryFn: () => {
        const gate = deferred<User[]>();
        gates.push(gate);
        return gate.promise;
      },
    });
    const unsubscribe = observer.subscribe(() => undefined);
    try {
      expect(gates).toHaveLength(1);
      const initial = client.getQueryCache().find({ queryKey: keys.infinite("getAll") })!;
      gates[0]!.resolve([ada]);
      await initial.promise;
      expect(client.getQueryData(keys.infinite("getAll"))).toEqual(cachedPage);

      const refetching = observer.refetch();
      expect(gates).toHaveLength(2);
      const syncing = syncCacheAfterCreate(client, keys, { id: "2" });
      await flush();
      expect(gates).toHaveLength(3);
      expect(client.getQueryState(keys.infinite("getAll"))?.isInvalidated).toBe(true);

      gates[1]!.resolve([staleUser]);
      await flush();
      expect(client.getQueryData(keys.infinite("getAll"))).toEqual(cachedPage);
      expect(client.getQueryState(keys.infinite("getAll"))?.isInvalidated).toBe(true);

      gates[2]!.resolve([freshUser]);
      await syncing;
      await refetching;
      expect(client.getQueryData(keys.infinite("getAll"))).toEqual({
        pages: [[freshUser]],
        pageParams: [0],
      });
      expect(client.getQueryState(keys.infinite("getAll"))?.isInvalidated).toBe(false);
    } finally {
      unsubscribe();
    }
  });

  it("an active list observer still refetches, and the pre-write response does not win", async () => {
    const client = newClient();
    const gates: Array<ReturnType<typeof deferred<User[]>>> = [];
    const observer = new QueryObserver(client, {
      queryKey: keys.list(),
      queryFn: () => {
        const gate = deferred<User[]>();
        gates.push(gate);
        return gate.promise;
      },
    });
    const unsubscribe = observer.subscribe(() => undefined);
    try {
      expect(gates).toHaveLength(1);
      const initial = client.getQueryCache().find({ queryKey: keys.list() })!;
      gates[0]!.resolve([ada]);
      await initial.promise;
      expect(client.getQueryData(keys.list())).toEqual([ada]);

      const refetching = observer.refetch();
      expect(gates).toHaveLength(2);
      const syncing = syncCacheAfterDelete(client, keys, "1");
      await flush();
      expect(gates).toHaveLength(3);

      gates[1]!.resolve([staleUser]);
      await flush();
      expect(client.getQueryData(keys.list())).toEqual([ada]);
      expect(client.getQueryState(keys.list())?.isInvalidated).toBe(true);

      gates[2]!.resolve([freshUser]);
      await syncing;
      await refetching;
      expect(client.getQueryData(keys.list())).toEqual([freshUser]);
      expect(client.getQueryState(keys.list())?.isInvalidated).toBe(false);
    } finally {
      unsubscribe();
    }
  });
});

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}
