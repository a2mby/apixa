/** @vitest-environment jsdom */
import { defineApi } from "@apixa/core";
import { QueryClient } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  syncCacheAfterCreate,
  syncCacheAfterDelete,
  syncCacheAfterUpdate,
} from "../../packages/react/src/cache.js";
import { createResourceKeys } from "../../packages/react/src/keys.js";
import { createResourceMutationController } from "../../packages/react/src/mutation-controller.js";
import { useResourceMutation } from "../../packages/react/src/use-resource-mutation.js";
import { createFakeTransport } from "../helpers/fake-transport.js";
import { wrap } from "../helpers/query.js";

type User = { id: string; name: string };

const ada: User = { id: "1", name: "Ada" };
const grace: User = { id: "2", name: "Grace" };

function usersApi() {
  return defineApi<{ users: User }>()({
    baseURL: "https://api.example.com",
    transport: createFakeTransport((request) => {
      if (request.method === "POST") return { body: grace };
      if (request.method === "PUT") return { body: { id: "1", name: "Grace" } satisfies User };
      if (request.method === "DELETE") return { status: 204 };
      return { body: [ada] satisfies User[] };
    }),
    resources: { users: { path: "/users" } },
  });
}

function seed(client: QueryClient, root: string, resource: object = {}) {
  const keys = createResourceKeys({ queryKey: [root], resource });
  client.setQueryData(keys.list(), [ada]);
  client.setQueryData(keys.infinite("getAll"), { pages: [[ada]], pageParams: [0] });
  client.setQueryData(keys.detail("1"), ada);
  client.setQueryData(keys.detail("2"), grace);
  return keys;
}

function invalidated(client: QueryClient, queryKey: readonly unknown[]): boolean {
  return client.getQueryState(queryKey)?.isInvalidated === true;
}

describe("advanced cache sync invalidates lists and infinite lists (TAN-002)", () => {
  it("syncCacheAfterCreate, update, and delete invalidate both families and leave other resources fresh", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
    });
    const keys = seed(client, "users");
    const posts = seed(client, "posts");

    await syncCacheAfterCreate(client, keys, { data: { userId: "9", name: "Lin" } }, (value) => ({
      id: value.data.userId,
      entity: value.data,
    }));
    expect(client.getQueryData(keys.detail("9"))).toEqual({ userId: "9", name: "Lin" });
    expect(invalidated(client, keys.detail("9"))).toBe(false);
    expect(invalidated(client, keys.detail("1"))).toBe(false);
    expect(invalidated(client, keys.list())).toBe(true);
    expect(invalidated(client, keys.infinite("getAll"))).toBe(true);
    expect(invalidated(client, posts.list())).toBe(false);
    expect(invalidated(client, posts.infinite("getAll"))).toBe(false);

    client.clear();
    const updated = seed(client, "users");
    const original = client.getQueryData(updated.detail("1"));
    await syncCacheAfterUpdate(client, updated, { name: "Grace" }, { id: "1" });
    expect(client.getQueryData(updated.detail("1"))).toEqual(original);
    expect(invalidated(client, updated.detail("1"))).toBe(true);
    expect(invalidated(client, updated.detail("2"))).toBe(false);
    expect(invalidated(client, updated.list())).toBe(true);
    expect(invalidated(client, updated.infinite("getAll"))).toBe(true);

    client.clear();
    const moved = seed(client, "users");
    await syncCacheAfterUpdate(
      client,
      moved,
      { data: { userId: "9", name: "Lin" } },
      { id: "1" },
      (value) => ({ id: value.data.userId, entity: value.data }),
    );
    expect(client.getQueryData(moved.detail("9"))).toEqual({ userId: "9", name: "Lin" });
    expect(invalidated(client, moved.detail("1"))).toBe(true);
    expect(client.getQueryData(moved.detail("1"))).toEqual(ada);
    expect(invalidated(client, moved.list())).toBe(true);
    expect(invalidated(client, moved.infinite("getAll"))).toBe(true);

    client.clear();
    const removed = seed(client, "users");
    seed(client, "posts");
    await syncCacheAfterDelete(client, removed, "1");
    expect(client.getQueryData(removed.detail("1"))).toBeUndefined();
    expect(client.getQueryData(removed.detail("2"))).toEqual(grace);
    expect(invalidated(client, removed.list())).toBe(true);
    expect(invalidated(client, removed.infinite("getAll"))).toBe(true);
    expect(invalidated(client, posts.list())).toBe(false);
    expect(invalidated(client, posts.infinite("getAll"))).toBe(false);
  });

  it("createOptions, updateOptions, and deleteOptions invalidate an infinite query on a Core resource", async () => {
    const api = usersApi();
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
    });
    const controller = createResourceMutationController(api.users, { queryKey: ["users"] });
    const keys = controller.keys;
    const posts = seed(client, "posts");
    seed(client, "users", api.users);
    const ctx = {
      client,
      meta: undefined as undefined,
      mutationKey: keys.mutation("create"),
    };

    const created = controller.createOptions();
    const createdData = await created.mutationFn!([{ name: "Grace" }], ctx);
    await created.onSuccess?.(createdData, [{ name: "Grace" }], undefined, ctx);
    expect(client.getQueryData(keys.detail("1"))).toEqual(ada);
    expect(invalidated(client, keys.detail("1"))).toBe(false);
    expect(invalidated(client, keys.list())).toBe(true);
    expect(invalidated(client, keys.infinite("getAll"))).toBe(true);
    expect(invalidated(client, posts.infinite("getAll"))).toBe(false);

    client.clear();
    seed(client, "users", api.users);
    const updated = controller.updateOptions();
    const updatedData = await updated.mutationFn!(["1", { name: "Grace" }], ctx);
    await updated.onSuccess?.(updatedData, ["1", { name: "Grace" }], undefined, ctx);
    expect(client.getQueryData(keys.detail("1"))).toEqual(ada);
    expect(invalidated(client, keys.detail("1"))).toBe(true);
    expect(invalidated(client, keys.list())).toBe(true);
    expect(invalidated(client, keys.infinite("getAll"))).toBe(true);

    client.clear();
    seed(client, "users", api.users);
    const deleted = controller.deleteOptions();
    const deletedData = await deleted.mutationFn!(["1"], ctx);
    await deleted.onSuccess?.(deletedData, ["1"], undefined, ctx);
    expect(client.getQueryData(keys.detail("1"))).toBeUndefined();
    expect(client.getQueryData(keys.detail("2"))).toEqual(grace);
    expect(invalidated(client, keys.list())).toBe(true);
    expect(invalidated(client, keys.infinite("getAll"))).toBe(true);
  });

  it("useResourceMutation invalidate: lists still invalidates lists and infinite lists", async () => {
    const api = usersApi();
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
    });
    const keys = seed(client, "users", api.users);
    const { result } = renderHook(
      () =>
        useResourceMutation(api.users, {
          queryKey: ["users"],
          mutations: { create: { invalidate: "lists" } },
        }),
      { wrapper: wrap(client) },
    );

    await act(() => result.current.create({ name: "Grace" }));

    expect(invalidated(client, keys.list())).toBe(true);
    expect(invalidated(client, keys.infinite("getAll"))).toBe(true);
    expect(invalidated(client, keys.detail("1"))).toBe(false);
    expect(client.getQueryData(keys.detail("1"))).toEqual(ada);
  });
});
