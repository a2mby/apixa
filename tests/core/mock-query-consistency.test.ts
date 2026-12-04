import { defineApi, MockStore } from "@apixa/core";
import { describe, expect, it } from "vitest";

const records = () => [
  { id: 1, role: "admin", name: "Ada" },
  { id: 2, role: "user", name: "Bob" },
  { id: 3, role: "admin", name: "Cy" },
  { id: 4, role: "user", name: "Dee" },
];

const api = () =>
  defineApi({
    baseURL: "https://example.test",
    resources: { users: { path: "/users", mock: records() } },
  }).users;

/** `getAll`, `findFirst` and `count` must agree on every built-in filter, ids included. */
describe("built-in filters agree across getAll, findFirst and count", () => {
  const cases: [string, Record<string, unknown>, number[]][] = [
    ["no filter", {}, [1, 2, 3, 4]],
    ["a single id", { id: 3 }, [3]],
    ["an id list", { id: [1, 3] }, [1, 3]],
    ["the id[] form", { "id[]": [1, 3] }, [1, 3]],
    ["an id and a matching field", { id: [3, 4], role: "admin" }, [3]],
    ["an id and a conflicting field", { id: 2, role: "admin" }, []],
    ["a missing id", { id: 99 }, []],
    ["an empty id list", { id: [] }, []],
    ["a field only", { role: "user" }, [2, 4]],
    ["a partial value (exact match only)", { name: "A" }, []],
  ];

  it.each(cases)("through the client: %s", async (_label, query, expected) => {
    const users = api();
    const all = await users.getAll({ query } as never);
    expect((all as { id: number }[]).map((row) => row.id)).toEqual(expected);
    expect(await users.count({ query } as never)).toBe(expected.length);
    const first = await users.findFirst({ query } as never);
    expect(first === null ? null : (first as { id: number }).id).toBe(expected[0] ?? null);
  });

  it.each(cases)("on the store: %s", async (_label, query, expected) => {
    const store = new MockStore({ label: "m", idKey: "id", load: records });
    await store.ready();
    expect(store.list(query).map((row) => row.id)).toEqual(expected);
    expect(store.count(query)).toBe(expected.length);
    expect(store.findFirst(query)?.id ?? null).toBe(expected[0] ?? null);
  });

  it("returns a copy from findFirst, never a live row", async () => {
    const store = new MockStore({ label: "m", idKey: "id", load: records });
    await store.ready();
    const row = store.findFirst({ id: 3 })!;
    row.name = "changed";
    expect(store.get(3).name).toBe("Cy");
  });

  it("ignores paging keys when counting or finding", async () => {
    const users = api();
    expect(await users.count({ query: { id: [1, 3], page: 5, pageSize: 1 } } as never)).toBe(2);
  });
});
