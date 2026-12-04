import { defineApi, MockFileStorage, MockStore } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { mockEntries } from "../../packages/core/src/api/client.js";
import { createFakeTransport } from "../helpers/fake-transport.js";

/**
 * How `defineApi()` builds inline mocked resources: one Core `MockStore` per resource, a new
 * store and file store per client, seed and providers left until first use, live resources left
 * on HTTP.
 */
const baseURL = "https://example.test";

const storesOf = (client: object) => mockEntries.get(client) ?? [];

describe("mock resource construction", () => {
  it("builds one Core MockStore and attaches the client file store", async () => {
    const api = defineApi({
      baseURL,
      resources: {
        users: { path: "/users", idKey: "uuid", mock: [{ uuid: "a", name: "Ada" }] },
      },
    });

    const entries = storesOf(api);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ resource: "users" });
    expect(entries[0]!.store).toBeInstanceOf(MockStore);
    expect(entries[0]!.store.idKey).toBe("uuid");
    expect(entries[0]!.files).toBeInstanceOf(MockFileStorage);
    expect(storesOf(api.users)[0]?.store).toBe(entries[0]!.store);
    expect(await api.users.getById("a")).toEqual({ uuid: "a", name: "Ada" });
  });
});

describe("live resource construction", () => {
  it("leaves a resource without mock on HTTP, including beside a mocked resource", async () => {
    const hits: string[] = [];
    const api = defineApi({
      baseURL,
      transport: createFakeTransport((request) => {
        hits.push(request.url);
        return { body: [{ id: 7, title: "remote" }] };
      }),
      resources: {
        users: { path: "/users", mock: [{ id: 1, name: "Ada" }] },
        posts: { path: "/posts" },
      },
    });

    expect(storesOf(api).map((entry) => entry.resource)).toEqual(["users"]);
    expect(mockEntries.get(api.posts)).toBeUndefined();
    expect(await api.users.getAll()).toEqual([{ id: 1, name: "Ada" }]);
    expect(hits).toEqual([]);
    expect(await api.posts.getAll()).toEqual([{ id: 7, title: "remote" }]);
    expect(hits).toEqual(["https://example.test/posts"]);
  });
});

describe("two mocked resources in one API", () => {
  it("gives each resource its own store and shares one file store", async () => {
    const usersSeed: { id: number; name: string }[] = [{ id: 1, name: "Ada" }];
    const postsSeed: { id: number; title: string }[] = [{ id: 1, title: "Hello" }];
    const api = defineApi({
      baseURL,
      resources: {
        users: { path: "/users", mock: usersSeed },
        posts: { path: "/posts", mock: postsSeed },
      },
    });

    const [users, posts] = storesOf(api);
    expect(storesOf(api).map((entry) => entry.resource)).toEqual(["users", "posts"]);
    expect(users!.store).not.toBe(posts!.store);
    expect(users!.files).toBe(posts!.files);
    await api.users.patch(1, { name: "Ada Lovelace" });
    expect(await api.posts.getById(1)).toEqual({ id: 1, title: "Hello" });
    expect((await api.users.getById(1)).name).toBe("Ada Lovelace");
  });
});

describe("two API clients using the same original data array", () => {
  it("snapshots the array per client and keeps later edits and writes apart", async () => {
    const rows: { id: number; name: string }[] = [
      { id: 1, name: "Ada" },
      { id: 2, name: "Grace" },
    ];
    const config = {
      baseURL,
      resources: { users: { path: "/users", mock: rows } },
    };
    const first = defineApi(config);
    const second = defineApi(config);

    expect(storesOf(first)[0]!.store).not.toBe(storesOf(second)[0]!.store);
    expect(storesOf(first)[0]!.files).not.toBe(storesOf(second)[0]!.files);

    rows[0]!.name = "Changed";
    rows.push({ id: 3, name: "Bea" });
    await first.users.patch(1, { name: "First" });

    expect((await first.users.getById(1)).name).toBe("First");
    expect(await first.users.count()).toBe(2);
    expect((await second.users.getById(1)).name).toBe("Ada");
    expect(await second.users.count()).toBe(2);
    expect(rows[0]!.name).toBe("Changed");
  });
});

describe("lazy initialization", () => {
  it("does not load a provider until that resource is used", async () => {
    const calls = { users: 0, posts: 0 };
    const api = defineApi({
      baseURL,
      resources: {
        users: {
          path: "/users",
          mock: () => {
            calls.users += 1;
            return [{ id: 1, name: "Ada" }];
          },
        },
        posts: {
          path: "/posts",
          mock: async () => {
            calls.posts += 1;
            return [{ id: 1, title: "Hello" }];
          },
        },
      },
    });

    expect(calls).toEqual({ users: 0, posts: 0 });
    expect(storesOf(api)).toHaveLength(2);
    expect(await api.users.getAll()).toEqual([{ id: 1, name: "Ada" }]);
    expect(calls).toEqual({ users: 1, posts: 0 });
    expect(await api.posts.count()).toBe(1);
    expect(calls).toEqual({ users: 1, posts: 1 });
  });
});

describe("seed configuration", () => {
  it("applies the seed window on first use and does not call the provider before that", async () => {
    let calls = 0;
    const api = defineApi({
      baseURL,
      resources: {
        users: {
          path: "/users",
          mock: {
            data: () => {
              calls += 1;
              return [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
            },
            seed: { offset: 1, limit: 2 },
          },
        },
      },
    });

    expect(calls).toBe(0);
    expect((await api.users.getAll()).map((row) => row.id)).toEqual([2, 3]);
    expect(calls).toBe(1);
    expect(await api.users.count()).toBe(2);
    expect(calls).toBe(1);
  });
});

describe("store isolation", () => {
  it("keeps writes on the store that received them", async () => {
    const rows: { id: number; name: string }[] = [{ id: 1, name: "Ada" }];
    const api = defineApi({
      baseURL,
      resources: {
        users: { path: "/users", mock: rows },
        members: { path: "/members", mock: rows },
      },
    });

    const [users, members] = storesOf(api);
    expect(users!.store).not.toBe(members!.store);
    await api.users.create({ name: "Grace" });
    expect(await api.users.count()).toBe(2);
    expect(await api.members.count()).toBe(1);
    expect(rows).toEqual([{ id: 1, name: "Ada" }]);
  });
});
