import "../../packages/mocking/src/register.js";
import { ConfigError, defineApi } from "@apixa/core";
import { type User } from "@apixa/mocking/datasets";
import { describe, expect, it } from "vitest";

function products(slice: number | { start: number; end: number }) {
  return defineApi({
    baseURL: "https://api.example.com",
    resources: { products: { path: "/products", mock: "products-mock", slice } },
  }).products;
}

describe("mock slice", () => {
  it("slice: number takes the first N and clamps when N exceeds the dataset", async () => {
    expect(await products(5).getAll()).toHaveLength(5);
    expect(await products(10_000).getAll()).toHaveLength(100);
  });

  it("slice: { start, end } uses a half-open window", async () => {
    const rows = await products({ start: 2, end: 5 }).getAll();
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.id)).toEqual(["3", "4", "5"]);
  });

  it("slice: { start, end } follows Array.slice when end exceeds length", async () => {
    expect(await products({ start: 10, end: 10_000 }).getAll()).toHaveLength(90);
  });

  it("returns an empty list when the end precedes the start", async () => {
    await expect(products({ start: 10, end: 3 }).getAll()).resolves.toEqual([]);
  });

  it("supports negative indices and rejects a non-numeric slice", async () => {
    expect((await products({ start: -3, end: -1 }).getAll()).map((row) => row.id)).toEqual([
      "98",
      "99",
    ]);
    expect(() => products("first" as never)).toThrow(ConfigError);
    expect(() => products("first" as never)).toThrow(/must be a number or \{ start, end \}/);
  });

  it("rejects slice together with pagination", () => {
    expect(() =>
      defineApi({
        baseURL: "https://api.example.com",
        resources: {
          products: {
            path: "/products",
            mock: "products-mock",
            slice: 5,
            paginationConfig: true,
          },
        },
      }),
    ).toThrow(/slice.*pagination|pagination.*slice/i);
  });

  it("defineApi users-mock + slice: 100 yields 100 users", async () => {
    const api = defineApi({
      baseURL: "https://api.example.com",
      resources: {
        users: {
          path: "/users",
          mock: "users-mock",
          slice: 100,
        },
      },
    });
    const users = (await api.users.getAll()) as User[];
    expect(users).toHaveLength(100);
    expect(users[0]).toMatchObject({ id: "1", username: expect.any(String) });
  });
});
