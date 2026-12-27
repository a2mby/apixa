import { defineApi } from "@apixa/core";
import type { TransportRequest } from "@apixa/core";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { dehydrate, prefetchResourceQuery } from "../../packages/react/src/advanced.js";
import { createResourceQueryOptions } from "../../packages/react/src/query-options.js";
import { createFakeTransport } from "../helpers/fake-transport.js";

type User = { id: string; name: string };

function setup() {
  const requests: TransportRequest[] = [];
  const api = defineApi<{ users: User }>()({
    baseURL: "https://api.example.com",
    transport: createFakeTransport((request) => {
      requests.push(request);
      const path = new URL(request.url).pathname;
      if (path === "/users/1") return { body: { id: "1", name: "Ada" } satisfies User };
      return { body: [{ id: "1", name: "Ada" }] satisfies User[] };
    }),
    resources: { users: { path: "/users" } },
  });
  return { api, requests };
}

describe("per-call headers and meta are not query identity (TAN-001)", () => {
  it("different Authorization tokens and meta values share the query-only key", () => {
    const { api } = setup();
    const query = { active: true };
    const tokenA = createResourceQueryOptions(api.users, {
      queryKey: ["users"],
      args: [{ headers: { Authorization: "Bearer token-a" }, query }],
    });
    const tokenB = createResourceQueryOptions(api.users, {
      queryKey: ["users"],
      args: [
        { headers: { Authorization: "Bearer token-b" }, meta: { traceId: "secret-meta" }, query },
      ],
    });
    const plain = createResourceQueryOptions(api.users, {
      queryKey: ["users"],
      args: [{ query }],
    });

    expect(tokenA.queryKey).toEqual(["users", "users:/users", "list", query]);
    expect(tokenA.queryKey).toEqual(tokenB.queryKey);
    expect(tokenA.queryKey).toEqual(plain.queryKey);
    const serialized = JSON.stringify(tokenB.queryKey);
    expect(serialized).not.toContain("Bearer");
    expect(serialized).not.toContain("Authorization");
    expect(serialized).not.toContain("token-a");
    expect(serialized).not.toContain("token-b");
    expect(serialized).not.toContain("secret-meta");
    expect(serialized).not.toContain("traceId");
  });

  it("keeps params and query in the key and still drops signal, timeout, and retry", () => {
    const { api } = setup();
    const posts = createResourceQueryOptions(api.users, {
      queryKey: ["users"],
      operation: "getById",
      args: ["1", { params: { locale: "en" }, query: { include: "posts" } }],
    });
    const otherLocale = createResourceQueryOptions(api.users, {
      queryKey: ["users"],
      operation: "getById",
      args: ["1", { params: { locale: "fr" }, query: { include: "posts" } }],
    });
    const otherQuery = createResourceQueryOptions(api.users, {
      queryKey: ["users"],
      operation: "getById",
      args: ["1", { params: { locale: "en" }, query: { include: "comments" } }],
    });
    const withSecrets = createResourceQueryOptions(api.users, {
      queryKey: ["users"],
      operation: "getById",
      args: [
        "1",
        {
          params: { locale: "en" },
          query: { include: "posts" },
          headers: { Authorization: "Bearer secret-token" },
          meta: { traceId: "secret-meta" },
          signal: new AbortController().signal,
          timeout: 5,
          retry: 2,
        },
      ],
    });
    const bare = createResourceQueryOptions(api.users, {
      queryKey: ["users"],
      operation: "getById",
      args: ["1"],
    });
    const transportOnly = createResourceQueryOptions(api.users, {
      queryKey: ["users"],
      operation: "getById",
      args: [
        "1",
        {
          signal: new AbortController().signal,
          timeout: 5,
          retry: 2,
          headers: { Authorization: "Bearer secret-token" },
          meta: { traceId: "secret-meta" },
        },
      ],
    });

    expect(posts.queryKey).not.toEqual(otherLocale.queryKey);
    expect(posts.queryKey).not.toEqual(otherQuery.queryKey);
    expect(JSON.stringify(posts.queryKey)).toContain("en");
    expect(JSON.stringify(posts.queryKey)).toContain("posts");
    expect(withSecrets.queryKey).toEqual(posts.queryKey);
    expect(JSON.stringify(withSecrets.queryKey)).not.toContain("secret-token");
    expect(JSON.stringify(withSecrets.queryKey)).not.toContain("secret-meta");
    expect(transportOnly.queryKey).toEqual(bare.queryKey);

    const active = createResourceQueryOptions(api.users, {
      queryKey: ["users"],
      args: [{ query: { active: true } }],
    });
    const inactive = createResourceQueryOptions(api.users, {
      queryKey: ["users"],
      args: [{ query: { active: false } }],
    });
    expect(active.queryKey).not.toEqual(inactive.queryKey);
  });

  it("sends the credential and leaves it out of dehydrated state", async () => {
    const { api, requests } = setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await prefetchResourceQuery(client, api.users, {
      queryKey: ["users"],
      args: [
        {
          headers: { Authorization: "Bearer secret-token" },
          meta: { traceId: "secret-meta" },
          query: { active: true },
        },
      ],
    });

    expect(requests).toHaveLength(1);
    expect(requests[0]!.headers.get("authorization")).toBe("Bearer secret-token");
    const state = JSON.stringify(dehydrate(client));
    expect(state).toContain("Ada");
    expect(state).not.toContain("secret-token");
    expect(state).not.toContain("Bearer");
    expect(state).not.toContain("Authorization");
    expect(state).not.toContain("authorization");
    expect(state).not.toContain("secret-meta");
    expect(state).not.toContain("traceId");
  });
});
