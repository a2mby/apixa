import { defineApi, MockStore } from "@apixa/core";
import { describe, expect, it } from "vitest";

/**
 * Identity policy for mocked `create` / `createMany`:
 *  - every existing id numeric (`1`)            -> generate numbers
 *  - every existing id a numeric string (`"1"`) -> generate strings
 *  - any other existing id (`"usr_a1"`)         -> the caller must supply the id
 * Generated ids never collide with existing ids or explicit ids in the same batch, are never reused
 * after a delete, and a failed `createMany` changes nothing.
 */
type Records = Record<string, unknown>[];
type Users = {
  create(body: Records[number]): Promise<Records[number]>;
  createMany(body: Records): Promise<Records>;
  getAll(): Promise<Records>;
  delete(id: string | number): Promise<void>;
};

function users(data: Records, idKey = "id"): Users {
  const api = defineApi({
    baseURL: "https://example.test",
    resources: {
      users: {
        path: "/users",
        idKey,
        mock: idKey === "id" ? data : { data, idKey },
      },
    },
  } as never) as never as { users: Users };
  return api.users;
}

const numbers = () => [
  { id: 1, name: "Adam" },
  { id: 2, name: "Sara" },
  { id: 3, name: "John" },
];
const strings = () => numbers().map((row) => ({ ...row, id: String(row.id) }));
const codes = () => [
  { id: "usr_a1", name: "Adam" },
  { id: "usr_b2", name: "Sara" },
];
const idsOf = async (api: Users, key = "id") => (await api.getAll()).map((row) => row[key]);

describe("numeric ids", () => {
  it("generates the next number", async () => {
    const api = users(numbers());
    expect(await api.create({ name: "David" })).toEqual({ id: 4, name: "David" });
    expect(await api.create({ name: "Mary" })).toEqual({ id: 5, name: "Mary" });
  });

  it("accepts an explicit id and rejects a duplicate", async () => {
    const api = users(numbers());
    expect(await api.create({ id: 10, name: "Ten" })).toEqual({ id: 10, name: "Ten" });
    await expect(api.create({ id: 2, name: "Dup" })).rejects.toMatchObject({
      code: "MOCK_DUPLICATE_ID",
    });
    expect(await idsOf(api)).toEqual([1, 2, 3, 10]);
  });

  it("never reuses an id: deleting the newest or the seeded maximum does not rewind", async () => {
    const api = users(numbers());
    await api.delete(3); // seeded maximum
    expect((await api.create({ name: "A" })).id).toBe(4);
    await api.delete(4); // generated maximum
    expect((await api.create({ name: "B" })).id).toBe(5);
  });

  it("skips an explicit id that sits ahead of the counter", async () => {
    const api = users(numbers());
    await api.create({ id: 5, name: "Explicit" });
    expect((await api.create({ name: "A" })).id).toBe(4);
    expect((await api.create({ name: "B" })).id).toBe(6);
  });

  it("works with a custom identity field", async () => {
    const api = users(
      [
        { uuid: 1, name: "Adam" },
        { uuid: 2, name: "Sara" },
      ],
      "uuid",
    );
    expect(await api.create({ name: "John" })).toEqual({ uuid: 3, name: "John" });
  });
});

describe("numeric-string ids", () => {
  it("generates the next id and keeps it a string", async () => {
    const api = users(strings());
    const created = await api.create({ name: "David" });
    expect(created).toEqual({ id: "4", name: "David" });
    expect(typeof created.id).toBe("string");
  });

  it("accepts an explicit id", async () => {
    const api = users(strings());
    expect(await api.create({ id: "9", name: "Nine" })).toEqual({ id: "9", name: "Nine" });
    expect((await api.create({ name: "Next" })).id).toBe("4");
  });

  it("works with a custom identity field", async () => {
    const api = users([{ uuid: "1" }, { uuid: "2" }], "uuid");
    expect(await api.create({ name: "John" })).toEqual({ uuid: "3", name: "John" });
  });
});

describe("non-numeric ids", () => {
  it("accepts an explicit id", async () => {
    const api = users(codes());
    expect(await api.create({ id: "usr_c3", name: "John" })).toEqual({
      id: "usr_c3",
      name: "John",
    });
  });

  it("rejects a missing id with an actionable message and changes nothing", async () => {
    const api = users(codes());
    const error = await api.create({ name: "John" }).catch((e: unknown) => e as Error);
    expect(error).toMatchObject({ code: "MOCK_INVALID_INPUT" });
    expect((error as Error).message).toMatch(/cannot generate "id" automatically/);
    expect((error as Error).message).toMatch(/every existing id is numeric/);
    expect((error as Error).message).toMatch(/Provide an explicit "id"/);
    expect(await idsOf(api)).toEqual(["usr_a1", "usr_b2"]);
  });

  it("names the configured identity field", async () => {
    const api = users([{ uuid: "u_1" }, { uuid: "u_2" }], "uuid");
    await expect(api.create({ name: "John" })).rejects.toThrow(/Provide an explicit "uuid"/);
    expect(await api.create({ uuid: "u_3" })).toEqual({ uuid: "u_3" });
  });

  it("treats data with even one non-numeric id as non-numeric", async () => {
    const api = users([{ id: "1" }, { id: "2" }, { id: "legacy-x" }]);
    await expect(api.create({ name: "John" })).rejects.toMatchObject({
      code: "MOCK_INVALID_INPUT",
    });
  });

  it("does not generate numbers past the safe integer range", async () => {
    const api = users([{ id: "9007199254740993" }]);
    await expect(api.create({ name: "John" })).rejects.toMatchObject({
      code: "MOCK_INVALID_INPUT",
    });
  });
});

describe("leading-zero ids are not numeric", () => {
  it('require explicit ids, because "001" may be a code rather than a number', async () => {
    const api = users([{ id: "001" }, { id: "002" }]);
    await expect(api.create({ name: "A" })).rejects.toMatchObject({ code: "MOCK_INVALID_INPUT" });
    expect((await api.create({ id: "003" })).id).toBe("003");
  });

  it("make a dataset non-numeric even when only one id has a leading zero", async () => {
    const api = users([{ id: "1" }, { id: "02" }]);
    await expect(api.create({ name: "A" })).rejects.toMatchObject({ code: "MOCK_INVALID_INPUT" });
  });

  it("still treat 0 and plain integers as numeric", async () => {
    const api = users([{ id: "0" }, { id: "1" }]);
    expect((await api.create({ name: "A" })).id).toBe("2");
  });
});

describe("mixed numeric and numeric-string seeds", () => {
  it("generate the type of the first record", async () => {
    expect((await users([{ id: 1 }, { id: "2" }]).create({})).id).toBe(3);
    expect((await users([{ id: "1" }, { id: 2 }]).create({})).id).toBe("3");
  });
});

describe("empty datasets take their strategy from the first explicit id", () => {
  it("a numeric first id generates numbers afterwards", async () => {
    const api = users([]);
    await api.create({ id: 5 });
    expect((await api.create({ name: "B" })).id).toBe(1);
  });

  it("a numeric-string first id generates strings afterwards", async () => {
    const api = users([]);
    await api.create({ id: "5" });
    expect((await api.create({ name: "B" })).id).toBe("1");
  });

  it("a non-numeric first id requires explicit ids afterwards", async () => {
    const api = users([]);
    await api.create({ id: "usr_a1" });
    await expect(api.create({ name: "B" })).rejects.toMatchObject({ code: "MOCK_INVALID_INPUT" });
    expect((await api.create({ id: "usr_b2" })).id).toBe("usr_b2");
  });

  it("a leading-zero first id counts as non-numeric", async () => {
    const api = users([]);
    await api.create({ id: "001" });
    await expect(api.create({ name: "B" })).rejects.toMatchObject({ code: "MOCK_INVALID_INPUT" });
  });

  it("an id-less create before any strategy exists is rejected with an explanation", async () => {
    const api = users([]);
    const error = await api.create({ name: "A" }).catch((e: unknown) => e as Error);
    expect(error).toMatchObject({ code: "MOCK_INVALID_INPUT" });
    expect((error as Error).message).toMatch(/no records to infer the id type from/);
    expect((error as Error).message).toMatch(/Provide an explicit "id" on the first record/);
    expect(await api.getAll()).toEqual([]);
  });

  it("a rejected create does not establish a strategy", async () => {
    const api = users([]);
    await expect(api.create({ id: "", name: "bad" })).rejects.toMatchObject({
      code: "MOCK_INVALID_INPUT",
    });
    await expect(api.create({ name: "A" })).rejects.toThrow(/no records to infer/);
    await api.create({ id: 5 });
    expect((await api.create({ name: "B" })).id).toBe(1);
  });

  it("uses the configured identity field", async () => {
    const api = users([], "uuid");
    await expect(api.create({ name: "A" })).rejects.toThrow(/Provide an explicit "uuid"/);
    await api.create({ uuid: "7" });
    expect(await api.create({ name: "B" })).toEqual({ uuid: "1", name: "B" });
  });

  it("the strategy survives deleting every record", async () => {
    const api = users([]);
    const created = await api.create({ id: "usr_a1" });
    await api.delete(created.id as string);
    await expect(api.create({ name: "B" })).rejects.toMatchObject({ code: "MOCK_INVALID_INPUT" });
  });

  it("createMany takes the strategy from the batch's first explicit id", async () => {
    const strings = users([]);
    const result = await strings.createMany([{ name: "A" }, { id: "7", name: "B" }, { name: "C" }]);
    expect(result.map((row) => row.id)).toEqual(["1", "7", "2"]);
    const codes = users([]);
    await expect(codes.createMany([{ id: "usr_a1" }, { name: "B" }])).rejects.toThrow(
      /createMany\[1\] has no "id"/,
    );
    await expect(users([]).createMany([{ name: "A" }, { id: "usr_b2" }])).rejects.toThrow(
      /createMany\[0\] has no "id"/,
    );
  });

  it("a failed createMany does not establish the strategy", async () => {
    const api = users([]);
    await expect(api.createMany([{ id: "usr_a1" }, { name: "B" }])).rejects.toBeDefined();
    // Had the failed batch fixed "explicit ids only", this create would now need a non-numeric rule.
    await expect(api.create({ name: "C" })).rejects.toThrow(/no records to infer/);
    await api.create({ id: 5 });
    expect((await api.create({ name: "D" })).id).toBe(1);
  });

  it("createMany with no explicit id on an empty dataset is rejected, but an empty batch is fine", async () => {
    const api = users([]);
    await expect(api.createMany([{ name: "A" }, { name: "B" }])).rejects.toThrow(
      /createMany has no explicit "id"/,
    );
    expect(await api.createMany([])).toEqual([]);
    await expect(api.create({ name: "C" })).rejects.toThrow(/no records to infer/);
    expect(await api.getAll()).toEqual([]);
  });

  it("a successful createMany on an empty dataset establishes the strategy for later creates", async () => {
    const api = users([]);
    await api.createMany([{ name: "A", id: 10 }]);
    expect((await api.create({ name: "B" })).id).toBe(1);
    const codes = users([]);
    await codes.createMany([{ id: "usr_a1" }]);
    await expect(codes.create({ name: "B" })).rejects.toThrow(/every existing id is numeric/);
  });
});

describe("createMany", () => {
  it("inserts explicit ids as given", async () => {
    const api = users(numbers());
    const result = await api.createMany([
      { id: 7, name: "A" },
      { id: 8, name: "B" },
    ]);
    expect(result.map((row) => row.id)).toEqual([7, 8]);
  });

  it("generates sequential numbers for records without ids", async () => {
    const api = users(numbers().slice(0, 2));
    const result = await api.createMany([{ name: "A" }, { name: "B" }]);
    expect(result.map((row) => row.id)).toEqual([3, 4]);
  });

  it("mixes explicit and missing ids in a numeric dataset", async () => {
    const api = users(numbers().slice(0, 2));
    const result = await api.createMany([
      { id: 3, name: "John" },
      { name: "David" },
      { name: "Mary" },
    ]);
    expect(result).toEqual([
      { id: 3, name: "John" },
      { id: 4, name: "David" },
      { id: 5, name: "Mary" },
    ]);
  });

  it("generated ids skip an explicit id that comes later in the same batch", async () => {
    const api = users(numbers().slice(0, 2));
    const result = await api.createMany([{ name: "A" }, { name: "B" }, { id: 4, name: "C" }]);
    expect(result.map((row) => [row.name, row.id])).toEqual([
      ["A", 3],
      ["B", 5],
      ["C", 4],
    ]);
    expect(await idsOf(api)).toEqual([1, 2, 3, 5, 4]);
  });

  it("mixes explicit and missing ids in a numeric-string dataset, keeping strings", async () => {
    const api = users(strings().slice(0, 2));
    const result = await api.createMany([{ name: "A" }, { id: "3", name: "John" }, { name: "B" }]);
    expect(result.map((row) => row.id)).toEqual(["4", "3", "5"]);
  });

  it("works with a custom identity field", async () => {
    const api = users([{ uuid: 1 }, { uuid: 2 }], "uuid");
    const result = await api.createMany([{ name: "A" }, { uuid: 3 }]);
    expect(result.map((row) => row.uuid)).toEqual([4, 3]);
  });

  it("accepts a non-numeric dataset when every record has an id", async () => {
    const api = users(codes());
    const result = await api.createMany([{ id: "usr_c3" }, { id: "usr_d4" }]);
    expect(result.map((row) => row.id)).toEqual(["usr_c3", "usr_d4"]);
  });

  it("rejects missing ids in a non-numeric dataset, naming the record, and inserts nothing", async () => {
    const api = users(codes());
    const error = await api
      .createMany([{ id: "usr_c3", name: "John" }, { name: "David" }])
      .catch((e: unknown) => e as Error);
    expect(error).toMatchObject({ code: "MOCK_INVALID_INPUT" });
    expect((error as Error).message).toMatch(/createMany\[1\] has no "id"/);
    expect((error as Error).message).toMatch(/Provide an explicit "id" for every record/);
    expect(await idsOf(api)).toEqual(["usr_a1", "usr_b2"]);
    // Nothing leaked: the same explicit id is still free.
    expect((await api.create({ id: "usr_c3" })).id).toBe("usr_c3");
  });

  it("rejects an id repeated inside the batch and inserts nothing", async () => {
    const api = users(numbers());
    await expect(api.createMany([{ name: "A" }, { id: 8 }, { id: 8 }])).rejects.toMatchObject({
      code: "MOCK_DUPLICATE_ID",
    });
    expect(await idsOf(api)).toEqual([1, 2, 3]);
  });

  it("rejects an id that already exists and inserts nothing", async () => {
    const api = users(numbers());
    await expect(api.createMany([{ name: "A" }, { id: 2 }])).rejects.toMatchObject({
      code: "MOCK_DUPLICATE_ID",
    });
    expect(await idsOf(api)).toEqual([1, 2, 3]);
  });

  it("a failed batch does not advance the id counter", async () => {
    const api = users(numbers());
    await api.createMany([{ name: "A" }, { name: "B" }, { id: 1 }]).catch(() => undefined);
    expect((await api.create({ name: "Next" })).id).toBe(4);
  });
});

describe("MockStore directly", () => {
  const store = (data: Records) => new MockStore({ label: "m", idKey: "id", load: () => data });

  it("createMany leaves rows and ids untouched on failure", async () => {
    const s = store(codes());
    await s.ready();
    expect(() => s.createMany([{ id: "x" }, {}])).toThrow(/createMany\[1\]/);
    expect(s.list().map((row) => row.id)).toEqual(["usr_a1", "usr_b2"]);
  });

  it("create reports MOCK_INVALID_INPUT for non-numeric data", async () => {
    const s = store(codes());
    await s.ready();
    expect(() => s.create({ name: "x" })).toThrow(/Provide an explicit "id"/);
  });
});
