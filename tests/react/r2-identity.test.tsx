/** @vitest-environment jsdom */
import { defineApi, isHttpError } from "@apixa/core";
import { dehydrate as dehydrateTanStack, useMutation, useQuery } from "@tanstack/react-query";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { Fragment, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createResourceKeys,
  createResourceQueryController,
  dehydrate,
  operationMutationOptions,
  prefetchResourceInfiniteQuery,
  prefetchResourceQuery,
} from "../../packages/react/src/advanced.js";
import { ApixaHydrationBoundary } from "../../packages/react/src/hydration-boundary.js";
import { ApixaProvider } from "../../packages/react/src/provider.js";
import { useResource } from "../../packages/react/src/use-resource.js";
import { useResourceMutation } from "../../packages/react/src/use-resource-mutation.js";
import { useResourceQuery } from "../../packages/react/src/use-resource-query.js";
import { createFakeTransport } from "../helpers/fake-transport.js";
import { newClient, wrap } from "../helpers/query.js";

// ADR 014 Tier 2, cluster C6 and the hooks of F-043: each test names its finding.
afterEach(cleanup);

type Row = { id: string; owner: string };

function backend() {
  const state = { user: "alice" };
  const requests: { method: string; path: string; body: unknown }[] = [];
  const api = defineApi<{ rows: Row; comments: { id: string; postId: string } }>()({
    baseURL: "https://x.dev",
    transport: createFakeTransport((request) => {
      const url = new URL(request.url);
      requests.push({
        method: request.method,
        path: url.pathname + url.search,
        body: request.body,
      });
      if (url.pathname === "/rows/missing") return { status: 404 };
      if (url.pathname.startsWith("/rows/")) return { body: { id: "1", owner: state.user } };
      return { body: [{ id: "1", owner: state.user, postId: "7" }] };
    }),
    resources: {
      rows: {
        path: "/rows",
        operations: {
          getAll: true,
          getById: true,
          update: true,
          search: { method: "POST", path: "/search", readOnly: true },
        },
      },
      comments: { path: "/posts/:postId/comments", operations: "read" },
    },
  });
  return { api, state, requests };
}

describe("ApixaProvider identity (F-056)", () => {
  function app(api: ReturnType<typeof backend>["api"]) {
    const seen: string[] = [];
    function Rows() {
      const rows = useResourceQuery(api.rows, { queryKey: ["rows"], staleTime: Infinity });
      const [note, setNote] = useState("");
      const owner = rows.data?.[0]?.owner ?? "none";
      seen.push(owner);
      return (
        <button onClick={() => setNote("draft")}>
          {owner}:{note}
        </button>
      );
    }
    return { seen, tree: <Rows /> };
  }

  it.each([
    ["the provider's own client", false],
    ["a supplied client", true],
  ])("shows nothing of the previous user with %s", async (_name, supplied) => {
    const { api, state } = backend();
    const { seen, tree } = app(api);
    const client = supplied ? newClient() : undefined;
    // `tree` is one element, so React would skip rendering it again without a new mount.
    const ui = (identity: string | undefined) => (
      <ApixaProvider client={client} identity={identity}>
        {tree}
      </ApixaProvider>
    );
    const view = render(ui("alice"));
    await screen.findByText("alice:");
    act(() => screen.getByRole("button").click());
    await screen.findByText("alice:draft");

    state.user = "bob";
    const before = seen.length;
    view.rerender(ui("bob"));
    await screen.findByText("bob:");
    expect(seen.slice(before)).not.toContain("alice");

    state.user = "nobody";
    view.rerender(ui(undefined));
    await screen.findByText("nobody:");
  });

  it("clears a shared client when the provider was unmounted in between", async () => {
    const { api, state } = backend();
    const { seen, tree } = app(api);
    const client = newClient();
    const first = render(
      <ApixaProvider client={client} identity="alice">
        {tree}
      </ApixaProvider>,
    );
    await screen.findByText("alice:");
    first.unmount();
    state.user = "bob";
    const before = seen.length;
    render(
      <ApixaProvider client={client} identity="bob">
        {tree}
      </ApixaProvider>,
    );
    await screen.findByText("bob:");
    expect(seen.slice(before)).not.toContain("alice");
  });

  it("keeps hydrated data on the first mount and the tree while the identity stays", async () => {
    const { api, requests } = backend();
    const { seen, tree } = app(api);
    const server = newClient();
    await prefetchResourceQuery(server, api.rows, { queryKey: ["rows"] });
    const ui = () => (
      <ApixaProvider identity={1}>
        <ApixaHydrationBoundary state={dehydrate(server)}>{tree}</ApixaHydrationBoundary>
      </ApixaProvider>
    );
    const view = render(ui());
    act(() => screen.getByRole("button").click());
    view.rerender(ui());
    expect(screen.getByRole("button").textContent).toBe("alice:draft");
    expect(seen[0]).toBe("alice");
    expect(requests).toHaveLength(1);
  });

  it("with a supplied client, running work of the previous user never reaches the next user's cache", async () => {
    const replies: (() => void)[] = [];
    const api = defineApi<{ rows: Row }>()({
      baseURL: "https://x.dev",
      transport: createFakeTransport(async ({ method }) => {
        await new Promise<void>((reply) => replies.push(reply));
        return {
          body: method === "GET" ? [{ id: "1", owner: "alice" }] : { id: "9", owner: "alice" },
        };
      }),
      resources: { rows: { path: "/rows" } },
    });
    const client = newClient();
    let create!: () => Promise<unknown>;
    function Rows({ read }: { read: boolean }) {
      const rows = useResource(api.rows, {
        queryKey: ["rows"],
        query: { enabled: read },
        mutations: {
          create: {
            optimistic: { list: (list: Row[]) => [...list, { id: "tmp", owner: "alice" }] },
            onSuccess: (
              row: Row,
              _args: unknown,
              _result: unknown,
              context: { client: typeof client },
            ) => {
              context.client.setQueryData(["rows", "detail", row.id], row);
            },
          },
        },
      } as never) as unknown as { operations: { create: (row: object) => Promise<unknown> } };
      create = () => rows.operations.create({ owner: "alice" });
      return null;
    }
    const ui = (identity: string) => (
      <ApixaProvider client={client} identity={identity}>
        <Rows read={identity === "alice"} />
      </ApixaProvider>
    );
    const view = render(ui("alice"));
    await waitFor(() => expect(replies).toHaveLength(1)); // a read is running
    const mutation = create();
    mutation.catch(() => {});
    await waitFor(() => expect(replies).toHaveLength(2)); // and a write
    view.rerender(ui("bob"));
    replies.forEach((reply) => reply());
    await expect(mutation).rejects.toMatchObject({ name: "AbortError" });
    await new Promise((done) => setTimeout(done, 10));
    expect(
      JSON.stringify(
        client
          .getQueryCache()
          .getAll()
          .map((q) => q.state.data ?? null),
      ),
    ).not.toContain("alice");
  });

  it.each([401, 503])(
    "a write of the previous user answered %i is not sent again as the next user",
    async (status) => {
      let user = "alice";
      let reply!: () => void;
      const sent: (string | null)[] = [];
      const api = defineApi<{ rows: Row }>()({
        baseURL: "https://x.dev",
        auth: { token: () => user, refresh: async () => user },
        retry: { count: 2, delay: 0, methods: ["POST"] },
        transport: createFakeTransport(async ({ headers }) => {
          sent.push(headers.get("authorization"));
          await new Promise<void>((done) => (reply = done));
          return { status };
        }),
        resources: {
          rows: {
            path: "/rows",
            operations: {
              save: {
                kind: "write",
                run: (ctx, body: object) => ctx.request({ method: "POST", path: "/save", body }),
              },
            },
          },
        },
      });
      const keys = createResourceKeys({ queryKey: ["rows"], resource: api.rows });
      const calls: ((row: Partial<Row>) => Promise<unknown>)[] = [];
      function Rows() {
        const own = useResourceMutation(api.rows, { queryKey: ["rows"] });
        const plain = useMutation(
          operationMutationOptions(api.rows as never, "create" as never, keys),
        );
        calls[0] = (row) => own.operations.create(row as never);
        calls[1] = (row) => plain.mutateAsync([row] as never);
        calls[2] = (row) => own.operations.save(row);
        return null;
      }
      // The last write also changes to a client of its own, as the guide suggests.
      const own = [newClient(), newClient()];
      const ui = (identity: string) => (
        <ApixaProvider client={own[["alice3", "bob3"].indexOf(identity)]} identity={identity}>
          <Rows />
        </ApixaProvider>
      );
      const view = render(ui(user));
      for (const index of [0, 1, 2, 3]) {
        user = `alice${index}`;
        view.rerender(ui(user));
        sent.length = 0;
        const write = calls[index % 3]!({ owner: user });
        write.catch(() => {});
        await waitFor(() => expect(sent).toEqual([`Bearer ${user}`]));
        user = `bob${index}`;
        view.rerender(ui(user));
        reply();
        await expect(write).rejects.toMatchObject({ name: "AbortError" });
        await new Promise((done) => setTimeout(done, 20));
        expect(sent).toHaveLength(1);
      }
    },
  );

  describe("a write that outlives its tree", () => {
    function writer() {
      const sent: string[] = [];
      let reply!: () => void;
      const state = { user: "alice" };
      const api = defineApi<{ rows: Row }>()({
        baseURL: "https://x.dev",
        auth: { token: () => state.user, refresh: async () => state.user },
        transport: createFakeTransport(async ({ headers }) => {
          sent.push(headers.get("authorization") ?? "");
          await new Promise<void>((done) => (reply = done));
          return { status: 401 };
        }),
        resources: { rows: { path: "/rows" } },
      });
      let create!: (row: Row) => Promise<unknown>;
      function Rows() {
        create = useResourceMutation(api.rows, { queryKey: ["rows"] }).operations.create as never;
        return null;
      }
      const ui = (identity: string, client?: ReturnType<typeof newClient>) => (
        <ApixaProvider client={client} identity={identity}>
          <Rows />
        </ApixaProvider>
      );
      const write = () => {
        const result = create({ id: "1", owner: state.user });
        result.catch(() => {});
        return result;
      };
      return { sent, state, ui, write, create: () => create, reply: () => reply() };
    }
    const quiet = () => new Promise((done) => setTimeout(done, 20));

    it("ends when another identity mounts, and keeps running for the same one", async () => {
      const { sent, state, ui, write, reply } = writer();
      const first = render(ui("alice"));
      const result = write();
      await waitFor(() => expect(sent).toHaveLength(1));
      first.unmount();
      const again = render(ui("alice"));
      reply();
      await waitFor(() => expect(sent).toHaveLength(2)); // refreshed and repeated for the same user
      again.unmount();
      state.user = "bob";
      render(ui("bob"));
      await expect(result).rejects.toMatchObject({ name: "AbortError" });
      reply();
      await quiet();
      expect(sent).toEqual(["Bearer alice", "Bearer alice"]);
    });

    it("ends on a client that was swapped out before the identity changed", async () => {
      const { sent, state, ui, write, reply } = writer();
      const view = render(ui("alice", newClient()));
      const result = write();
      await waitFor(() => expect(sent).toHaveLength(1));
      view.rerender(ui("alice", newClient()));
      state.user = "bob";
      view.rerender(ui("bob", newClient()));
      reply();
      await expect(result).rejects.toMatchObject({ name: "AbortError" });
      await quiet();
      expect(sent).toHaveLength(1);
    });

    it("a callback kept from an unmounted provider sends nothing for the next user", async () => {
      const { sent, state, ui, create } = writer();
      const view = render(ui("alice"));
      const late = create();
      view.unmount();
      state.user = "bob";
      render(ui("bob"));
      await expect(late({ id: "1", owner: "alice" })).rejects.toMatchObject({ name: "AbortError" });
      expect(sent).toHaveLength(0);
    });

    it("ends when a provider with another key and identity replaces the old one", async () => {
      const { sent, state, ui, write, reply } = writer();
      const keyed = (identity: string) => <Fragment key={identity}>{ui(identity)}</Fragment>;
      const view = render(keyed("alice"));
      const result = write();
      await waitFor(() => expect(sent).toHaveLength(1));
      state.user = "bob";
      view.rerender(keyed("bob"));
      reply();
      await expect(result).rejects.toMatchObject({ name: "AbortError" });
      await quiet();
      expect(sent).toHaveLength(1);
    });

    it.each([true, false])(
      "a callback of the old tree sends nothing (same client: %s)",
      async (same) => {
        const { sent, state, ui, create } = writer();
        const client = same ? newClient() : undefined;
        const view = render(ui("alice", client));
        const late = create();
        state.user = "bob";
        view.rerender(ui("bob", client));
        await expect(late({ id: "1", owner: "alice" })).rejects.toMatchObject({
          name: "AbortError",
        });
        expect(sent).toHaveLength(0);
        create()({ id: "2", owner: "bob" }).catch(() => {});
        await waitFor(() => expect(sent).toEqual(["Bearer bob"]));
      },
    );
  });

  it("a new client for a new identity mounts the tree again and stops the old client's reads", async () => {
    const { api, state } = backend();
    const { tree } = app(api);
    const [first, second] = [newClient(), newClient()];
    const ui = (client: typeof first, identity: string) => (
      <ApixaProvider client={client} identity={identity}>
        {tree}
      </ApixaProvider>
    );
    const view = render(ui(first, "alice"));
    await screen.findByText("alice:");
    act(() => screen.getByRole("button").click());
    await screen.findByText("alice:draft");
    state.user = "bob";
    view.rerender(ui(second, "bob"));
    await screen.findByText("bob:");
    // The first client was not emptied: it still belongs to alice alone.
    expect(JSON.stringify(dehydrateTanStack(first))).toContain("alice");
    expect(JSON.stringify(dehydrateTanStack(first))).not.toContain("bob");
  });

  it("a mutation of the previous user cannot write into the next user's own client", () => {
    const { api } = backend();
    const { tree } = app(api);
    const clients = new Set<unknown>();
    function Probe() {
      const query = useQuery({ queryKey: ["probe"], queryFn: ({ client }) => client });
      if (query.data) clients.add(query.data);
      return null;
    }
    const ui = (identity: string) => (
      <ApixaProvider identity={identity}>
        <Probe />
        {tree}
      </ApixaProvider>
    );
    const view = render(ui("a"));
    return waitFor(() => expect(clients.size).toBe(1)).then(async () => {
      view.rerender(ui("b"));
      await waitFor(() => expect(clients.size).toBe(2));
    });
  });
});

describe("sensitive (F-035)", () => {
  const ssn = "123-45-6789";
  const keysOf = (client: ReturnType<typeof newClient>) =>
    JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map((q) => q.queryKey),
    );

  it("keeps ids, filters and keyParts out of the key, and the entry out of dehydrate()", async () => {
    const { api } = backend();
    const client = newClient();
    const base = { queryKey: ["rows"], sensitive: true } as const;
    await prefetchResourceQuery(client, api.rows, { ...base, query: { ssn } });
    await prefetchResourceQuery(client, api.rows, base);
    await prefetchResourceQuery(client, api.rows, { ...base, operation: "getById", args: [ssn] });
    await prefetchResourceQuery(client, api.rows, {
      ...base,
      operation: "search",
      args: [{ ssn }],
    });
    await prefetchResourceQuery(client, api.rows, {
      ...base,
      args: [{ query: { ssn } }],
      keyParts: [ssn, 2],
    });
    await prefetchResourceInfiniteQuery(client, api.rows, {
      ...base,
      keyParts: [ssn],
      infinite: { initialPageParam: 0, getNextPageParam: () => null },
    });
    await prefetchResourceQuery(client, api.rows, { queryKey: ["plain"] });
    expect(client.getQueryCache().getAll()).toHaveLength(7);
    expect(keysOf(client)).not.toContain(ssn);
    expect(dehydrate(client).queries.map((q) => q.queryKey)).toEqual([
      ["plain", "rows:/rows", "list"],
    ]);
    // A filter of the app cannot let one through.
    expect(dehydrate(client, { shouldDehydrateQuery: () => true }).queries).toHaveLength(1);
    expect(dehydrateTanStack(client).queries).toHaveLength(7);
  });

  it("equal arguments share one entry and different ones do not", async () => {
    const { api, requests } = backend();
    const client = newClient();
    const read = (query: { a: number; b: number }) =>
      prefetchResourceQuery(client, api.rows, {
        queryKey: ["rows"],
        sensitive: true,
        staleTime: Infinity,
        query,
      });
    await read({ a: 1, b: 2 });
    await read({ b: 2, a: 1 });
    expect(requests).toHaveLength(1);
    await read({ a: 2, b: 1 });
    expect(requests).toHaveLength(2);
  });

  it("helpers, inherited reads and invalidation use the same opaque keys", async () => {
    const { api } = backend();
    const client = newClient();
    const { result } = renderHook(
      () => useResource(api.rows, { queryKey: ["rows"], query: { sensitive: true } }),
      { wrapper: wrap(client) },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await act(() => result.current.getById(ssn));
    expect(keysOf(client)).not.toContain(ssn);
    const target: { operation: "getById"; args: [string] } = { operation: "getById", args: [ssn] };
    expect(result.current.cache.get(target)).toEqual({ id: "1", owner: "alice" });
    act(() => void result.current.cache.set({ id: "9", owner: "x" }, target));
    expect(dehydrate(client).queries).toEqual([]);

    await act(() => result.current.invalidateDetail(ssn));
    const detail = client.getQueryCache().find({ queryKey: result.current.keys.detail(ssn) });
    expect(detail?.state.isInvalidated).toBe(true);
  });

  it("optimistic updates of the facade and of useResourceMutation reach the opaque entries", async () => {
    const { api } = backend();
    const client = newClient();
    const update = {
      optimistic: {
        detail: ([id]: [string, ...unknown[]]) => id,
        update: (row: Row) => ({ ...row, owner: "draft" }),
      },
      invalidate: false,
    } as const;
    const { result } = renderHook(
      () => ({
        facade: useResource(api.rows, {
          queryKey: ["rows"],
          query: { sensitive: true },
          mutations: { update },
        }),
        only: useResourceMutation(api.rows, { queryKey: ["rows"], sensitive: true }),
      }),
      { wrapper: wrap(client) },
    );
    await act(() => result.current.facade.getById(ssn));
    await act(() => result.current.facade.update(ssn, { owner: "bob" }));
    const key = result.current.facade.keys.detail(ssn);
    expect(client.getQueryData(key)).toMatchObject({ owner: "draft" });
    expect(result.current.only.keys.detail(ssn)).toEqual(key);
    expect(JSON.stringify(key)).not.toContain(ssn);
  });

  it("a controller takes it for all its reads", () => {
    const { api } = backend();
    const controller = createResourceQueryController(api.rows, {
      queryKey: ["rows"],
      sensitive: true,
    });
    expect(JSON.stringify(controller.detailOptions(ssn).queryKey)).not.toContain(ssn);
    expect(controller.detailOptions(ssn).queryKey).toEqual(controller.keys.detail(ssn));
  });
});

describe("params in the query shorthand (F-046)", () => {
  it("sends the nested request under the key of the args form", async () => {
    const { api, requests } = backend();
    const client = newClient();
    const { result } = renderHook(
      () =>
        useResource(api.comments, {
          queryKey: ["comments"],
          query: { params: { postId: "7" }, query: { page: 2 }, staleTime: Infinity },
        }),
      { wrapper: wrap(client) },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests.map((r) => r.path)).toEqual(["/posts/7/comments?page=2"]);
    await prefetchResourceQuery(client, api.comments, {
      queryKey: ["comments"],
      operation: "getAll",
      args: [{ params: { postId: "7" }, query: { page: 2 } }],
      staleTime: Infinity,
    });
    expect(requests).toHaveLength(1);
    await prefetchResourceQuery(client, api.comments, {
      queryKey: ["comments"],
      params: { postId: "8" },
    });
    expect(requests.at(-1)?.path).toBe("/posts/8/comments");
    expect(client.getQueryCache().getAll()).toHaveLength(2);
  });

  it("types: params are required and named by the path, and only a nested resource takes them", () => {
    const { api } = backend();
    const client = newClient();
    void (() => {
      // @ts-expect-error a nested resource needs its params
      void prefetchResourceQuery(client, api.comments, { queryKey: ["c"] });
      // @ts-expect-error the path parameter is postId
      void prefetchResourceQuery(client, api.comments, { queryKey: ["c"], params: { id: "1" } });
      // @ts-expect-error /rows has no path parameter
      void prefetchResourceQuery(client, api.rows, { queryKey: ["r"], params: { id: "1" } });
    });
    expect(() =>
      createResourceQueryController(api.comments, { queryKey: ["c"] }).listOptions({
        params: { postId: "1" },
        args: [{ params: { postId: "1" } }],
      } as never),
    ).toThrow(/params is the shorthand/);
  });
});

describe("prefetchResourceQuery throwOnError (F-048)", () => {
  it("rejects with the HttpError only when asked", async () => {
    const { api } = backend();
    const args: [string] = ["missing"];
    const options = { queryKey: ["rows"], operation: "getById", args } as const;
    await expect(prefetchResourceQuery(newClient(), api.rows, options)).resolves.toBeUndefined();
    const error = await prefetchResourceQuery(newClient(), api.rows, options, {
      throwOnError: true,
    }).catch((e: unknown) => e);
    expect(isHttpError(error) && error.status).toBe(404);
    await expect(
      prefetchResourceQuery(newClient(), api.rows, { queryKey: ["rows"] }, { throwOnError: true }),
    ).resolves.toBeUndefined();
  });

  it("rejects for an infinite list too", async () => {
    const { api } = backend();
    await expect(
      prefetchResourceInfiniteQuery(
        newClient(),
        api.rows,
        {
          queryKey: ["rows"],
          operation: "getById",
          infinite: {
            initialPageParam: 0,
            getNextPageParam: () => null,
            args: () => ["missing"],
          },
        },
        { throwOnError: true },
      ),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("a read-only POST in the hooks (F-043)", () => {
  it("is a query with the body in its key, and not a mutation", async () => {
    const { api, requests } = backend();
    const client = newClient();
    const { result, rerender } = renderHook(
      ({ text }: { text: string }) =>
        useResourceQuery(api.rows, {
          queryKey: ["rows"],
          operation: "search",
          args: [{ text }],
          staleTime: Infinity,
        }),
      { wrapper: wrap(client), initialProps: { text: "a" } },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    rerender({ text: "b" });
    await waitFor(() => expect(requests).toHaveLength(2));
    rerender({ text: "a" });
    expect(result.current.isSuccess).toBe(true);
    expect(requests.map((r) => r.method)).toEqual(["POST", "POST"]);

    const facade = renderHook(
      () => useResource(api.rows, { queryKey: ["rows"], query: { enabled: false } }),
      { wrapper: wrap(client) },
    );
    const spy = vi.fn();
    client.getMutationCache().subscribe(spy);
    await act(() => facade.result.current.operations.search({ text: "a" }));
    expect(requests).toHaveLength(3);
    expect(spy).not.toHaveBeenCalled();
    expect(facade.result.current.states).not.toHaveProperty("search");
  });
});

describe('a builtin name with signature: "declared" in the hooks (F-007)', () => {
  it("runs a declared getById without an identifier", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      transport: createFakeTransport((request) => ({ body: { url: request.url } })),
      resources: {
        me: {
          path: "/me",
          operations: { preset: [], getById: { signature: "declared", method: "GET" } },
        },
      },
    });
    const { result } = renderHook(
      () => useResourceQuery(api.me, { queryKey: ["me"], operation: "getById" }),
      { wrapper: wrap(newClient()) },
    );
    await waitFor(() => expect(result.current.data).toEqual({ url: "https://x.dev/me" }));
  });
});
