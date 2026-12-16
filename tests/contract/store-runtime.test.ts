import { defineApi, isStandardSchema } from "@apixa/core";
import type { TransportRequest } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";
import { storeConfig, UserSchema } from "./generated/store/store.api.js";
import type { StoreApi } from "./generated/store/store.api.js";

const user = { id: 7, email: "a@b.c", name: "Ada", deletedAt: null, role: "admin" };

function makeClient() {
  const calls: TransportRequest[] = [];
  const transport = createFakeTransport((request) => {
    calls.push(request);
    const path = new URL(request.url).pathname;
    if (path.startsWith("/categories/")) {
      return { body: { id: 1, name: "root", children: [{ id: 2, name: "leaf", children: [] }] } };
    }
    if (path.endsWith("/archive")) {
      return { body: { archivedAt: "2024-01-01T00:00:00Z", user } };
    }
    if (request.method === "DELETE") return { status: 204 };
    if (path === "/users" && request.method === "GET") return { body: [user] };
    return { body: user };
  });
  // The generated config composes with ordinary root options.
  const api = defineApi<StoreApi>()({ ...storeConfig, transport });
  return { api, calls };
}

describe("generated Store config runs on the existing Core", () => {
  it("builds through Core's own runtime validation and exposes only the contract operations", () => {
    const { api } = makeClient();
    expect(Object.keys(api.users).sort()).toEqual([
      "archive",
      "create",
      "delete",
      "getAll",
      "getById",
      "update",
    ]);
    expect(isStandardSchema(UserSchema)).toBe(true);
  });

  it("maps every contract operation to the right HTTP request", async () => {
    const { api, calls } = makeClient();
    await api.users.getAll({ query: { limit: 5, search: "a" } });
    await api.users.getById(7);
    await api.users.create({ email: "a@b.c", name: "Ada", role: "admin" });
    await api.users.update(7, { nickname: "ada" });
    await api.users.delete(7);
    await api.users.archive({ reason: "spam" }, { params: { id: 7 } });
    const tree = await api.categories.getById(1);
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "GET https://api.store.test/users?limit=5&search=a",
      "GET https://api.store.test/users/7",
      "POST https://api.store.test/users",
      "PUT https://api.store.test/users/7",
      "DELETE https://api.store.test/users/7",
      "POST https://api.store.test/users/7/archive",
      "GET https://api.store.test/categories/1",
    ]);
    expect(tree.children[0]?.children).toEqual([]);
  });
});
