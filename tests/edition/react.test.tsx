// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, expectTypeOf, it } from "vitest";
import type { ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { defineApi, defineApis, type Transport } from "apixa";
import {
  ApixaProvider,
  QueryClient,
  useResource,
  useResourceMutation,
  useResourceQuery,
} from "apixa/react";
import { ApixaHydrationBoundary } from "apixa/react";
import {
  createResourceController,
  createResourceKeys,
  createResourceMutationController,
  createResourceQueryOptions,
  dehydrate,
  prefetchResourceQuery,
} from "apixa/react/advanced";

afterEach(cleanup);

const baseURL = "https://api.test";
const Row = z.object({ id: z.number(), name: z.string() });

function server(
  respond: (input: { url: string; method: string }) => { status?: number; body?: unknown },
) {
  const calls: string[] = [];
  const transport: Transport = {
    request: async ({ url, method }) => {
      calls.push(`${method} ${url.slice(baseURL.length)}`);
      const { status = 200, body = null } = respond({ url, method });
      return { status, headers: new Headers(), body, raw: new Response() };
    },
  };
  return { transport, calls };
}
const wrapperFor =
  (client: QueryClient) =>
  ({ children }: { children: ReactNode }) => (
    <ApixaProvider client={client}>{children}</ApixaProvider>
  );
const quiet = () => new QueryClient({ retry: false });

describe('edition "next": resource identity in query keys (F-054)', () => {
  const build = (transport: Transport) =>
    defineApi({
      baseURL,
      transport,
      edition: "next",
      resources: { a: { path: "/a" }, b: { path: "/b" } },
    });

  it("two resources with one queryKey no longer share an entry", async () => {
    const { transport, calls } = server(({ url }) => ({ body: [{ from: url.at(-1) }] }));
    const api = build(transport);
    const { result } = renderHook(
      () => [
        useResourceQuery(api.a, { queryKey: ["items"] }),
        useResourceQuery(api.b, { queryKey: ["items"] }),
      ],
      { wrapper: wrapperFor(quiet()) },
    );
    await waitFor(() => expect(result.current.every((q) => q.isSuccess)).toBe(true));
    expect(result.current.map((q) => q.data)).toEqual([[{ from: "a" }], [{ from: "b" }]]);
    expect(calls).toEqual(["GET /a", "GET /b"]);
  });

  it("every key builder agrees, scope stays first and defineApis names the client", () => {
    const { transport } = server(() => ({}));
    const api = build(transport);
    const base = { queryKey: ["items"], scope: ["tenant"] };
    const root = ["tenant", "a:/a", "items"];
    expect(createResourceQueryOptions(api.a, base).queryKey).toEqual([...root, "list"]);
    expect(createResourceController(api.a, base).keys.all()).toEqual(root);
    expect(createResourceKeys({ ...base, resource: api.a }).all()).toEqual(root);
    const { result } = renderHook(() => useResource(api.a, base), { wrapper: wrapperFor(quiet()) });
    expect(result.current.keys.all()).toEqual(root);
    const resources = { a: { path: "/a" } };
    const apis = defineApis({
      x: { baseURL, transport, edition: "next", resources },
      y: { baseURL, transport, edition: "next", resources },
      old: { baseURL, transport, resources },
    });
    const keyOf = (resource: typeof apis.x.a) =>
      createResourceQueryOptions(resource, { queryKey: ["a"] }).queryKey;
    expect([keyOf(apis.x.a), keyOf(apis.y.a), keyOf(apis.old.a)]).toEqual([
      ["x.a:/a", "a", "list"],
      ["y.a:/a", "a", "list"],
      ["a", "list"],
    ]);
  });

  it("a mutation invalidates and optimistically updates its own resource only", async () => {
    const { transport, calls } = server(({ method }) => ({
      body: method === "GET" ? [{ id: 1, name: "old" }] : { id: 1, name: "new" },
    }));
    const api = build(transport);
    const client = quiet();
    const seen: unknown[] = [];
    const { result } = renderHook(
      () => ({
        a: useResource(api.a, {
          queryKey: ["items"],
          mutations: {
            update: {
              optimistic: {
                list: (rows: { name: string }[]) => rows.map((r) => ({ ...r, name: "opt" })),
              } as never,
              onSettled: () => void seen.push(client.getQueryData(["a:/a", "items", "list"])),
            },
          },
        }),
        b: useResourceQuery(api.b, { queryKey: ["items"] }),
      }),
      { wrapper: wrapperFor(client) },
    );
    await waitFor(() =>
      expect(result.current.a.isSuccess && result.current.b.isSuccess).toBe(true),
    );
    calls.length = 0;
    await act(async () => void (await result.current.a.operations.update(1, { name: "new" })));
    expect(calls).toEqual(["PUT /a/1", "GET /a"]);
    expect(client.getQueryData(["b:/b", "items", "list"])).toEqual([{ id: 1, name: "old" }]);
  });

  it("prefetched data hydrates under the key the hook reads", async () => {
    const { transport, calls } = server(() => ({ body: [{ id: 1 }] }));
    const api = build(transport);
    const onServer = quiet();
    await prefetchResourceQuery(onServer, api.a, { queryKey: ["items"] });
    const state = JSON.parse(JSON.stringify(dehydrate(onServer))) as never;
    const { result } = renderHook(
      () => useResourceQuery(api.a, { queryKey: ["items"], staleTime: Infinity }),
      {
        wrapper: ({ children }) => (
          <ApixaProvider client={quiet()}>
            <ApixaHydrationBoundary state={state}>{children}</ApixaHydrationBoundary>
          </ApixaProvider>
        ),
      },
    );
    expect(result.current.data).toEqual([{ id: 1 }]);
    expect(calls).toHaveLength(1);
  });
});

describe('edition "next": one owner of retries (F-055)', () => {
  const build = (transport: Transport, edition: "next" | false = "next") =>
    defineApi({
      baseURL,
      transport,
      ...(edition ? { edition } : {}),
      retry: { count: 2, delay: 0, methods: ["GET", "POST"] },
      resources: { a: { path: "/a" } },
    });
  const attempts = async (
    api: ReturnType<typeof build>,
    calls: string[],
    config: ConstructorParameters<typeof QueryClient>[0],
    options: object = {},
  ) => {
    const { result } = renderHook(
      () => useResourceQuery(api.a, { queryKey: ["a"], retryDelay: 0, ...options }),
      { wrapper: wrapperFor(new QueryClient(config)) },
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    return calls.length;
  };
  const failing = () => server(() => ({ status: 503 }));

  it.each([
    ["TanStack's default", {}, {}, 4],
    ["a client default", { retry: 1 }, {}, 2],
    ["the query's own retry", {}, { retry: 2 }, 3],
    ["TanStack off: Core retries", { retry: false }, {}, 3],
    ["TanStack off by 0", {}, { retry: 0 }, 3],
    [
      "an explicit retry in the call",
      { retry: 1 },
      { args: [{ retry: { count: 1, delay: 0 } }] },
      4,
    ],
  ])("%s", async (_name, config, options, expected) => {
    const { transport, calls } = failing();
    expect(await attempts(build(transport), calls, config as never, options)).toBe(expected);
  });

  it("clients without the edition still multiply", async () => {
    const { transport, calls } = failing();
    expect(await attempts(build(transport, false), calls, { retry: 1 })).toBe(6);
  });

  it("a retry that succeeds, and Core used directly", async () => {
    let n = 0;
    const { transport, calls } = server(() => (++n < 3 ? { status: 503 } : { body: [] }));
    const api = build(transport);
    const { result } = renderHook(
      () => useResourceQuery(api.a, { queryKey: ["a"], retryDelay: 0 }),
      { wrapper: wrapperFor(new QueryClient()) },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(calls).toHaveLength(3);
    const direct = failing();
    await expect(build(direct.transport).a.getAll()).rejects.toThrow();
    expect(direct.calls).toHaveLength(3);
  });

  it("a write keeps Core's retry unless the mutation has its own", async () => {
    for (const [retry, expected] of [
      [undefined, 3],
      [1, 2],
    ] as const) {
      const { transport, calls } = failing();
      const api = build(transport);
      const { result } = renderHook(
        () =>
          useResourceMutation(api.a, {
            queryKey: ["a"],
            mutations: { create: { ...(retry ? { retry } : {}), retryDelay: 0 } },
          }),
        { wrapper: wrapperFor(quiet()) },
      );
      await act(async () => void (await result.current.create({}).catch(() => {})));
      expect(calls).toHaveLength(expected);
    }
  });

  it("mutation options retried by TanStack keep one idempotency key", async () => {
    const keys: (string | null)[] = [];
    const api = defineApi({
      baseURL,
      edition: "next",
      retry: { count: 2, delay: 0, methods: ["POST"] },
      transport: {
        request: async ({ headers }) => {
          keys.push(headers.get("idempotency-key"));
          return { status: 503, headers: new Headers(), body: null, raw: new Response() };
        },
      },
      resources: { a: { path: "/a", operations: { create: { idempotency: true } } } },
    });
    const { createOptions } = createResourceMutationController(api.a, { queryKey: ["a"] });
    const { result } = renderHook(
      () => useMutation({ ...createOptions({ retry: 1 }), retryDelay: 0 }),
      {
        wrapper: wrapperFor(quiet()),
      },
    );
    await act(async () => void (await result.current.mutateAsync([{}]).catch(() => {})));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);

    // A second call is a new write, also with the very same variables.
    const args: [object] = [{}];
    keys.length = 0;
    for (let call = 0; call < 2; call++) {
      await act(async () => void (await result.current.mutateAsync(args).catch(() => {})));
    }
    expect(keys).toHaveLength(4);
    expect(new Set(keys).size).toBe(2);
  });

  it("unmounting cancels: no attempt follows", async () => {
    const { transport, calls } = failing();
    const api = build(transport);
    const { unmount } = renderHook(
      () => useResourceQuery(api.a, { queryKey: ["a"], retryDelay: 200 }),
      { wrapper: wrapperFor(new QueryClient()) },
    );
    await waitFor(() => expect(calls).toHaveLength(1));
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(calls).toHaveLength(1);
  });
});

it("F-053: no content is cached as null, because a query cannot hold undefined", async () => {
  const { transport } = server(() => ({ status: 204 }));
  const api = defineApi({
    baseURL,
    transport,
    edition: "next",
    resources: {
      jobs: {
        path: "/jobs",
        operations: { poll: { path: "/poll", schema: { response: Row.optional() } } },
      },
    },
  });
  const { result } = renderHook(
    () => useResourceQuery(api.jobs, { queryKey: ["jobs"], operation: "poll" }),
    { wrapper: wrapperFor(quiet()) },
  );
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data).toBeNull();
  expectTypeOf(result.current.data).toEqualTypeOf<z.infer<typeof Row> | null | undefined>();
});
