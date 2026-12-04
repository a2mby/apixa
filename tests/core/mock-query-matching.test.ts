import { defineApi, MockStore } from "@apixa/core";
import { describe, expect, it } from "vitest";

/**
 * Mock filters are exact matches on flat fields: concrete values compare as strings, an array is
 * "any of", a missing field never matches, and every key that is not an operation option
 * (paging keys, `id` / `id[]`) is an ordinary field. Generic lookups ignore backend-specific
 * `options.query`.
 */
type Row = Record<string, unknown>;
type Api = Record<
  | "getAll"
  | "findFirst"
  | "count"
  | "getBy"
  | "getById"
  | "exists"
  | "getMany"
  | "update"
  | "patch"
  | "create",
  (...args: any[]) => Promise<any>
>;

function users(data: Row[], idKey = "id"): Api {
  const api = defineApi({
    baseURL: "https://example.test",
    resources: {
      users: { path: "/users", idKey, mock: idKey === "id" ? data : { data, idKey } },
    },
  } as never) as never as { users: Api };
  return api.users;
}

const ids = (rows: Row[], key = "id") => rows.map((row) => row[key]);

describe("exact matching", () => {
  const people = () => [
    { id: 1, name: "Adam", age: 30, active: true },
    { id: 2, name: "Sara", age: 25, active: false },
    { id: 3, name: "Ada", age: 30, active: true },
  ];

  it("compares concrete values as strings, in both directions", async () => {
    const api = users(people());
    expect(ids(await api.getAll({ query: { age: "30" } }))).toEqual([1, 3]);
    expect(ids(await api.getAll({ query: { age: 30 } }))).toEqual([1, 3]);
    expect(ids(await api.getAll({ query: { active: "true" } }))).toEqual([1, 3]);
    expect(ids(await api.getAll({ query: { active: false } }))).toEqual([2]);
    expect(await api.count({ query: { age: "25" } })).toBe(1);
  });

  it("is case sensitive and never partial", async () => {
    const api = users(people());
    expect(await api.getAll({ query: { name: "adam" } })).toEqual([]);
    expect(await api.getAll({ query: { name: "Ad" } })).toEqual([]);
  });

  it("requires every condition and treats an array as any-of", async () => {
    const api = users(people());
    expect(ids(await api.getAll({ query: { age: 30, active: true } }))).toEqual([1, 3]);
    expect(ids(await api.getAll({ query: { age: 30, name: "Ada" } }))).toEqual([3]);
    expect(ids(await api.getAll({ query: { name: ["Adam", "Sara"] } }))).toEqual([1, 2]);
  });

  it("an empty array matches nothing", async () => {
    const api = users(people());
    expect(await api.getAll({ query: { name: [] } })).toEqual([]);
    expect(await api.count({ query: { name: [] } })).toBe(0);
    expect(await api.findFirst({ query: { name: [] } })).toBeNull();
  });

  it("an explicit null matches only a field that holds null", async () => {
    // On a store directly: how `null` query values are serialized for HTTP is not this layer's job.
    const store = new MockStore({
      label: "m",
      idKey: "id",
      load: () => [{ id: 1, note: null }, { id: 2 }, { id: 3, note: "x" }],
    });
    await store.ready();
    expect(store.list({ note: null }).map((row) => row.id)).toEqual([1]);
    expect(store.count({ note: null })).toBe(1);
    expect(store.findFirst({ note: null })?.id).toBe(1);
  });

  it('a missing field does not match the text "undefined"', async () => {
    const api = users([
      { id: 1, name: "A" },
      { id: 2, name: "B", nick: "undefined" },
      { id: 3, name: "C", nick: undefined },
    ]);
    expect(ids(await api.getAll({ query: { nick: "undefined" } }))).toEqual([2]);
    expect(await api.count({ query: { nick: "undefined" } })).toBe(1);
    expect((await api.findFirst({ query: { nick: "undefined" } })).id).toBe(2);
    expect((await api.getBy("nick", "undefined")).id).toBe(2);
  });

  it("getBy and the list filters agree on coercion and absence", async () => {
    const api = users(people());
    expect((await api.getBy("age", "25")).id).toBe(2);
    expect((await api.getBy("active", "true")).id).toBe(1);
    expect(await api.getBy("age", 99)).toBeNull();
    expect(await api.getBy("missing", "x")).toBeNull();
  });

  it("works the same on a store directly", async () => {
    const store = new MockStore({
      label: "m",
      idKey: "id",
      load: () => [{ id: 1 }, { id: 2, nick: "undefined" }],
    });
    await store.ready();
    expect(store.list({ nick: "undefined" }).map((row) => row.id)).toEqual([2]);
    expect(store.getBy("nick", "undefined")?.id).toBe(2);
  });
});

describe("unknown query keys are ordinary fields", () => {
  const rows = () => [
    { id: 1, name: "Adam", order: "active" },
    { id: 2, name: "Sara", order: "done" },
    { id: 3, name: "Lee", limit: 5 },
  ];

  it("filters on `order`, `sort` and `limit` as exact-match fields", async () => {
    const api = users(rows());
    expect(ids(await api.getAll({ query: { name: "Adam", order: "active" } }))).toEqual([1]);
    expect(ids(await api.getAll({ query: { order: "done" } }))).toEqual([2]);
    expect(ids(await api.getAll({ query: { limit: 5 } }))).toEqual([3]);
    // No row has a `sort` field, so nothing matches. It is not treated as an ordering request.
    expect(await api.getAll({ query: { sort: "name" } })).toEqual([]);
  });
});

describe("generic lookups ignore backend-specific options.query", () => {
  const api = () =>
    users([
      { id: 1, name: "Adam" },
      { id: 2, name: "Sara" },
    ]);
  const backendOnly = { query: { include: "company", expand: "x", fields: "name" } } as never;

  it("getById, getBy, exists and getMany behave as if it were absent", async () => {
    const a = api();
    expect((await a.getById(1, backendOnly)).name).toBe("Adam");
    expect(await a.exists(1, backendOnly)).toBe(true);
    expect((await a.getBy("name", "Sara", backendOnly)).id).toBe(2);
    expect(ids(await a.getMany([2, 1], backendOnly))).toEqual([2, 1]);
  });

  it("does not use options.query as an extra filter, even for a real field", async () => {
    const a = api();
    const conflicting = { query: { name: "Sara" } } as never;
    expect((await a.getById(1, conflicting)).name).toBe("Adam");
    expect((await a.getBy("name", "Adam", conflicting)).id).toBe(1);
    expect(ids(await a.getMany([1, 2], conflicting))).toEqual([1, 2]);
  });

  it("filtering is what getAll, findFirst and count do with the same key", async () => {
    const a = api();
    expect(await a.getAll({ query: { include: "company" } })).toEqual([]);
    expect(await a.findFirst({ query: { include: "company" } })).toBeNull();
    expect(await a.count({ query: { include: "company" } })).toBe(0);
  });
});

describe("id aliases and a custom identity field", () => {
  const custom = () =>
    users(
      [
        { uuid: 1, name: "Adam" },
        { uuid: 2, name: "Sara" },
        { uuid: 3, name: "John" },
      ],
      "uuid",
    );
  const cases: [string, Row, number[]][] = [
    ["the id alias", { id: 1 }, [1]],
    ["the id[] alias", { "id[]": [2, 3] }, [2, 3]],
    ["an id list on the alias", { id: [1, 3] }, [1, 3]],
    ["the real field by name", { uuid: 1 }, [1]],
    ["a list on the real field", { uuid: [1, 3] }, [1, 3]],
    ["alias and real field that agree", { id: 1, uuid: 1 }, [1]],
    ["alias and real field that disagree", { id: 1, uuid: 2 }, []],
    ["id and id[] together (both must match)", { id: [1, 2], "id[]": [2, 3] }, [2]],
    ["an empty alias list", { id: [] }, []],
    ["an empty list on the real field", { uuid: [] }, []],
    ["a missing id", { id: 99 }, []],
    ["the alias plus an ordinary field", { id: [1, 2, 3], name: "Sara" }, [2]],
  ];

  it.each(cases)("custom idKey: %s", async (_label, query, expected) => {
    const api = custom();
    expect(ids(await api.getAll({ query }), "uuid")).toEqual(expected);
    expect(await api.count({ query })).toBe(expected.length);
    const first = await api.findFirst({ query });
    expect(first === null ? null : first.uuid).toBe(expected[0] ?? null);
  });

  it("default idKey: the alias is the field, with no duplicated or conflicting behavior", async () => {
    const api = users([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(ids(await api.getAll({ query: { id: 2 } }))).toEqual([2]);
    expect(ids(await api.getAll({ query: { id: [1, 2], "id[]": [2, 3] } }))).toEqual([2]);
    expect(ids(await api.getAll({ query: { id: [] } }))).toEqual([]);
    expect(await api.count({ query: { id: 99 } })).toBe(0);
  });
});

describe("update replaces and drops undefined; patch merges shallowly", () => {
  const rows = () => [
    { id: 1, name: "Adam", email: "a@x", profile: { city: "Rome", zip: "1" } },
    { id: 2, name: "Sara", email: "s@x" },
  ];

  it("update omits undefined-valued properties instead of storing them", async () => {
    const api = users(rows());
    const result = await api.update(1, { name: "Adam", email: undefined });
    expect(Object.hasOwn(result, "email")).toBe(false);
    const stored = await api.getById(1);
    expect(Object.keys(stored)).toEqual(["id", "name"]);
  });

  it("update still replaces the whole record and keeps the identity", async () => {
    const api = users(rows());
    expect(await api.update(2, { name: "New" })).toEqual({ id: 2, name: "New" });
    await expect(api.update(2, { id: 9, name: "x" })).rejects.toMatchObject({
      code: "MOCK_INVALID_INPUT",
    });
    expect(await api.update(2, { id: 2, name: "Same" })).toEqual({ id: 2, name: "Same" });
  });

  it("patch ignores undefined, keeps other fields and replaces nested objects whole", async () => {
    const api = users(rows());
    const result = await api.patch(1, { name: "B", email: undefined, profile: { city: "Oslo" } });
    expect(result).toEqual({ id: 1, name: "B", email: "a@x", profile: { city: "Oslo" } });
  });

  it("MockStore.update and patch agree about undefined", async () => {
    const store = new MockStore({ label: "m", idKey: "id", load: rows });
    await store.ready();
    expect(Object.hasOwn(store.update(1, { name: "A", email: undefined }), "email")).toBe(false);
    expect(store.patch(2, { email: undefined, name: "S" })).toEqual({
      id: 2,
      name: "S",
      email: "s@x",
    });
  });
});
