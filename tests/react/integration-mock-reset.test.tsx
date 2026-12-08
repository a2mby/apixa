/** @vitest-environment jsdom */
import { defineApi, mockFiles, resetMock } from "@apixa/core";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createResourceQueryOptions } from "../../packages/react/src/advanced.js";
import { useResourceMutation } from "../../packages/react/src/use-resource-mutation.js";
import { useResourceQuery } from "../../packages/react/src/use-resource-query.js";
import { newClient, wrap } from "../helpers/query.js";

/**
 * Reset contract between Mocking and TanStack Query. The two are independent stores and neither
 * resets the other:
 *
 * - `resetMock(api)` restores records and virtual files. It does not touch any `QueryClient`, so
 *   cached data (including `mock-file://` references whose files are gone) stays visible and is
 *   not marked stale until something refetches it.
 * - `queryClient.clear()` (or `resetQueries` / `removeQueries`) empties the cache. It never touches
 *   mock records or files.
 * - To reset both: `resetMock` first, then reset the queries. In the other order an active query
 *   refetches the old mock state before the reset lands.
 */

afterEach(cleanup);

type Photo = { id: number; title: string; file?: string | null };

function makeApi() {
  return defineApi<{ photos: Photo }>()({
    baseURL: "https://api.example.test",
    resources: {
      photos: {
        path: "/photos",
        fileFields: ["file"],
        mock: [{ id: 1, title: "Seed", file: null }],
      },
    },
  });
}

const png = () => new File([new Uint8Array(4)], "p.png", { type: "image/png" });

describe("resetMock and the TanStack cache are independent", () => {
  it("resetMock leaves cached data visible and fresh, including references to deleted files", async () => {
    const api = makeApi();
    const client = newClient();
    const created = await api.photos.create({ title: "Uploaded", file: png() });
    const list = createResourceQueryOptions(api.photos, { queryKey: ["photos"] });
    await client.fetchQuery(list);

    resetMock(api);

    expect(await api.photos.getAll()).toEqual([{ id: 1, title: "Seed", file: null }]);
    expect(mockFiles(api).size).toBe(0);
    // The cache still shows the pre-reset rows, is not invalidated, and holds a dead reference.
    const cached = client.getQueryData(list.queryKey);
    expect(cached).toHaveLength(2);
    expect(client.getQueryState(list.queryKey)?.isInvalidated).toBe(false);
    expect(cached?.find((p) => p.id === created.id)?.file).toBe(created.file);
    expect(mockFiles(api).get(created.file!)).toBeUndefined();
    // Within staleTime, a read is served from the cache, not from the reset store.
    expect(await client.fetchQuery({ ...list, staleTime: Infinity })).toHaveLength(2);
  });

  it("QueryClient.clear never touches mock records or virtual files", async () => {
    const api = makeApi();
    const client = newClient();
    await api.photos.create({ title: "Kept", file: png() });
    await client.fetchQuery(createResourceQueryOptions(api.photos, { queryKey: ["photos"] }));
    client.clear();
    expect(client.getQueryCache().getAll()).toHaveLength(0);
    expect(await api.photos.getAll()).toHaveLength(2);
    expect(mockFiles(api).size).toBe(1);
  });
});

describe("Scenario D: reset and reuse", () => {
  it("documented procedure: resetMock, then reset the resource's queries; the next read is the seed", async () => {
    const api = makeApi();
    const client = newClient();
    const { result } = renderHook(
      () => ({
        list: useResourceQuery(api.photos, { queryKey: ["photos"] }),
        photos: useResourceMutation(api.photos, { queryKey: ["photos"] }),
      }),
      { wrapper: wrap(client) },
    );
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    await act(async () => {
      await result.current.photos.create({ title: "Populated", file: png() });
    });
    await waitFor(() => expect(result.current.list.data).toHaveLength(2));

    resetMock(api);
    expect(result.current.list.data).toHaveLength(2); // stale until the cache is reset too

    await act(async () => {
      await client.resetQueries({ queryKey: ["photos"] });
    });
    await waitFor(() =>
      expect(result.current.list.data).toEqual([{ id: 1, title: "Seed", file: null }]),
    );
    expect(mockFiles(api).size).toBe(0);

    // Reuse: new writes start from the seed again.
    await act(async () => {
      await result.current.photos.create({ title: "Again", file: png() });
    });
    await waitFor(() => expect(result.current.list.data).toHaveLength(2));
    expect(result.current.list.data?.[1]?.id).toBe(2);
    expect(mockFiles(api).size).toBe(1);
  });

  it("between tests: resetMock plus clear (or a new QueryClient) starts both from scratch", async () => {
    const api = makeApi();
    const client = newClient();
    await api.photos.create({ title: "Old", file: png() });
    const list = createResourceQueryOptions(api.photos, { queryKey: ["photos"] });
    await client.fetchQuery(list);
    resetMock(api);
    client.clear();
    expect(await client.fetchQuery(list)).toEqual([{ id: 1, title: "Seed", file: null }]);
  });

  it("order matters: resetting the queries before resetMock refetches the old mock state", async () => {
    const api = makeApi();
    const client = newClient();
    const { result } = renderHook(() => useResourceQuery(api.photos, { queryKey: ["photos"] }), {
      wrapper: wrap(client),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await api.photos.create({ title: "Old", file: png() });
    await act(async () => {
      await client.resetQueries({ queryKey: ["photos"] });
    });
    resetMock(api);
    await waitFor(() => expect(result.current.isFetching).toBe(false));
    expect(result.current.data).toHaveLength(2); // the refetch ran against the pre-reset store
    expect(await api.photos.getAll()).toHaveLength(1);
  });
});
