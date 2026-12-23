/** @vitest-environment jsdom */
// Test D (TanStack Query): the unchanged @apixa/react integration over a client built from the GENERATED config.
// The hooks read only Core's operation metadata, so a contract-derived client needs no adapter.
import { defineApi, getOperationMetadata } from "@apixa/core";
import { describeOperations } from "@apixa/internal-shared";
import { useResource, useResourceMutation, useResourceQuery } from "@apixa/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";
import { storeConfig } from "./generated/store.api.js";
import type { StoreApi } from "./generated/store.api.js";

type User = { id: number; email: string; name: string; deletedAt: string | null; role: string };
const ada: User = { id: 1, email: "ada@example.com", name: "Ada", deletedAt: null, role: "admin" };

function liveStore() {
  let users: User[] = [ada];
  const sent: string[] = [];
  const transport = createFakeTransport((request) => {
    const url = new URL(request.url);
    sent.push(`${request.method} ${url.pathname}${url.search}`);
    if (request.method === "GET" && url.pathname === "/users") return { body: users };
    if (request.method === "POST" && url.pathname === "/users") {
      const created = {
        id: users.length + 1,
        deletedAt: null,
        ...JSON.parse(request.body as string),
      };
      users = [...users, created];
      return { status: 201, body: created };
    }
    if (request.method === "POST" && /^\/users\/\d+\/archive$/.test(url.pathname)) {
      return { body: { archivedAt: "2024-01-01T00:00:00Z", user: ada } };
    }
    return { status: 404, body: { code: "not_found", message: url.pathname } };
  });
  return { api: defineApi<StoreApi>()({ ...storeConfig, transport }), sent };
}

const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
const wrap =
  (client: QueryClient) =>
  ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

describe("TanStack Query over a generated client", () => {
  it("classifies generated builtins and the custom operation from Core metadata alone", () => {
    const { api } = liveStore();
    const meta = getOperationMetadata(api.users)!;
    expect(meta.getAll).toMatchObject({ kind: "read", builtin: true });
    expect(meta.archive).toMatchObject({
      kind: "write",
      builtin: false,
      implementation: "request",
    });
    expect([...describeOperations(api.users).keys()].sort()).toEqual([
      "archive",
      "create",
      "delete",
      "getAll",
      "getById",
      "update",
    ]);
  });

  it("useResourceQuery loads the list through Core and the fake Transport", async () => {
    const { api, sent } = liveStore();
    const { result } = renderHook(() => useResourceQuery(api.users, { queryKey: ["users"] }), {
      wrapper: wrap(newClient()),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([ada]);
    expect(sent).toEqual(["GET /users"]);
  });

  it("useResource: create -> invalidate -> refetch, with contract validators on both sides", async () => {
    const { api, sent } = liveStore();
    const { result } = renderHook(() => useResource(api.users, { queryKey: ["users"] }), {
      wrapper: wrap(newClient()),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await act(async () => {
      await result.current.create({ email: "grace@example.com", name: "Grace", role: "member" });
    });
    await waitFor(() => expect((result.current.data as unknown[]).length).toBe(2));
    expect(sent).toEqual(["GET /users", "POST /users", "GET /users"]);
  });

  it("useResourceMutation runs the generated custom operation and surfaces a contract body violation without a request", async () => {
    const { api, sent } = liveStore();
    const { result } = renderHook(() => useResourceMutation(api.users, { queryKey: ["users"] }), {
      wrapper: wrap(newClient()),
    });
    const mutations = result.current as unknown as {
      archive(body: unknown, options?: unknown): Promise<unknown>;
      create(body: unknown): Promise<unknown>;
    };
    await act(async () => {
      await mutations.archive({ reason: "spam" }, { params: { id: 1 } });
    });
    expect(sent).toEqual(["POST /users/1/archive"]);
    await act(async () => {
      await expect(mutations.create({ name: "no-email" })).rejects.toMatchObject({
        name: "SchemaValidationError",
        phase: "body",
      });
    });
    expect(sent).toHaveLength(1);
  });
});
