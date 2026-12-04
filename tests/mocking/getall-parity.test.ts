import "../../packages/mocking/src/register.js";
import { defineApi, resetMock } from "@apixa/core";
import { describe, expect, it } from "vitest";

const baseURL = "https://x.dev";

/** Named `users-mock` through inline `defineApi`. Each builder keeps its own list type. */
function users(slice?: { start: number; end: number }) {
  return defineApi({
    baseURL,
    resources: { users: { path: "/users", mock: "users-mock", ...(slice ? { slice } : {}) } },
  }).users;
}

function pageUsers() {
  return defineApi({
    baseURL,
    resources: { users: { path: "/users", mock: "users-mock", paginationConfig: "page" } },
  }).users;
}

function cursorUsers() {
  return defineApi({
    baseURL,
    resources: { users: { path: "/users", mock: "users-mock", paginationConfig: "cursor" } },
  }).users;
}

describe("named dataset getAll through defineApi", () => {
  it("returns the dataset list and applies field, id, and array filters", async () => {
    const api = users();
    expect(await api.getAll()).toHaveLength(100);
    const byCompany = await api.getAll({ query: { companyId: "1" } });
    expect(byCompany.length).toBeGreaterThan(0);
    expect(byCompany.every((row) => row.companyId === "1")).toBe(true);
    expect((await api.getAll({ query: { id: ["3", "1"] } })).map((row) => row.id).sort()).toEqual([
      "1",
      "3",
    ]);
    expect(
      (await api.getAll({ query: { companyId: ["1", "2"] } })).every((row) =>
        ["1", "2"].includes(row.companyId),
      ),
    ).toBe(true);
    expect(await api.getAll({ query: { companyId: "no-such" } })).toEqual([]);
  });

  it("page pagination returns the envelope, including an empty out-of-range page", async () => {
    const api = pageUsers();
    const first = await api.getAll();
    expect(Object.keys(first).sort()).toEqual(["data", "page", "pageSize", "total"]);
    expect(first).toMatchObject({ page: 1, total: 100 });
    const page = await api.getAll({ query: { page: 2, pageSize: 10 } });
    expect(page).toMatchObject({ page: 2, pageSize: 10, total: 100 });
    expect(page.data).toHaveLength(10);
    const past = await api.getAll({ query: { page: 11, pageSize: 10 } });
    expect(past.data).toEqual([]);
    expect(past.total).toBe(100);
    const filtered = await api.getAll({ query: { companyId: "1", pageSize: 3 } });
    expect(filtered.total).toBeGreaterThan(0);
    expect(filtered.data.length).toBeLessThanOrEqual(3);
    expect(filtered.data.every((row) => row.companyId === "1")).toBe(true);
    const empty = await api.getAll({ query: { companyId: "no-such" } });
    expect(empty.data).toEqual([]);
    expect(empty.total).toBe(0);
  });

  it("cursor pagination walks the dataset", async () => {
    const api = cursorUsers();
    const first = await api.getAll({ query: { pageSize: 30 } });
    expect(first.data).toHaveLength(30);
    expect(first.nextCursor).toBe("30");
    const second = await api.getAll({ query: { cursor: "30", pageSize: 30 } });
    expect(second.data).toHaveLength(30);
    expect(second.nextCursor).toBe("60");
    const last = await api.getAll({ query: { cursor: "90", pageSize: 30 } });
    expect(last.data).toHaveLength(10);
    expect(last.nextCursor).toBeNull();
  });

  it("invalid paging values fail with VALIDATION", async () => {
    const api = pageUsers();
    for (const query of [{ page: 0 }, { pageSize: -1 }, { page: "x" }]) {
      await expect(api.getAll({ query } as never)).rejects.toMatchObject({ code: "VALIDATION" });
    }
  });

  it("slice caps the list result only; count, lookups and writes ignore it", async () => {
    const api = users({ start: 2, end: 5 });
    expect((await api.getAll()).map((row) => row.id)).toEqual(["3", "4", "5"]);
    expect(await api.count()).toBe(100);
    expect((await api.getById("50")).id).toBe("50");
    const created = await api.create({ name: "n", email: "e", username: "u", companyId: "1" });
    expect(created.id).toBe("101");
    expect((await api.getAll()).map((row) => row.id)).toEqual(["3", "4", "5"]);
  });

  it("count, getAll and findFirst agree on the same query", async () => {
    const api = users();
    const listed = await api.getAll({ query: { companyId: "1" } });
    expect(await api.count({ query: { companyId: "1" } })).toBe(listed.length);
    const named = await api.getAll({ query: { name: "an" } });
    expect(await api.count({ query: { name: "an" } })).toBe(named.length);
    expect(await api.findFirst({ query: { name: "an" } })).toEqual(named[0] ?? null);
    const first = await api.findFirst({ query: { companyId: "2" } });
    expect(first).toMatchObject({ companyId: "2" });
    expect(await api.count({ query: { companyId: "2" } })).toBeGreaterThan(0);
  });

  it("reset restores the seeded dataset", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: { users: { path: "/users", mock: "users-mock" } },
    });
    await api.users.delete("1");
    expect(await api.users.count()).toBe(99);
    resetMock(api.users);
    expect(await api.users.count()).toBe(100);
    expect((await api.users.getById("1")).id).toBe("1");
  });
});
