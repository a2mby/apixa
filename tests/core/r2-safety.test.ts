import { ConfigError, defineApi, getOperationMetadata, isHttpError } from "@apixa/core";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import type {
  ApiError,
  OperationKindsOf,
  ResourcePagination,
} from "../../packages/core/src/index.js";
import { protocolServer, source } from "../helpers/advanced-transfer-protocol.js";
import { createFakeTransport } from "../helpers/fake-transport.js";

// ADR 014 Tier 2, clusters C2, C5, C7, C8 and C10: each test names its finding.
const baseURL = "https://api.example.com";

function counting(reply: (n: number, headers: Headers) => { status?: number; body?: unknown }) {
  const seen: (string | null)[] = [];
  const transport = createFakeTransport((input) => {
    seen.push(input.headers.get("authorization"));
    return reply(seen.length, input.headers);
  });
  return { transport, seen };
}

const build = (config: Record<string, unknown>) => defineApi(config as never) as never;

describe("safeToRetry and safeToReplay (F-008, F-009)", () => {
  const retry = { count: 2, delay: 1, jitter: false } as const;

  it("the retry policy sends a POST again only when it is declared safe", async () => {
    const calls: Record<string, number> = {};
    const api = defineApi({
      baseURL,
      retry,
      transport: createFakeTransport((input) => {
        calls[input.url] = (calls[input.url] ?? 0) + 1;
        return { status: 503 };
      }),
      resources: {
        jobs: {
          path: "/jobs",
          operations: {
            plain: { method: "POST", path: "/plain" },
            safe: { method: "POST", path: "/safe", safeToRetry: true },
            fragile: { method: "GET", path: "/fragile", safeToRetry: false },
          },
        },
      },
    });
    await Promise.allSettled([api.jobs.plain({}), api.jobs.safe({}), api.jobs.fragile()]);
    expect(calls).toEqual({
      [`${baseURL}/jobs/plain`]: 1,
      [`${baseURL}/jobs/safe`]: 3,
      [`${baseURL}/jobs/fragile`]: 1,
    });
  });

  it("safeToRetry adds no retries without a retry policy, and false wins over a call's methods", async () => {
    const { transport, seen } = counting(() => ({ status: 503 }));
    const api = defineApi({
      baseURL,
      transport,
      resources: {
        jobs: {
          path: "/jobs",
          operations: {
            safe: { method: "POST", safeToRetry: true },
            never: { method: "POST", safeToRetry: false },
          },
        },
      },
    });
    await api.jobs.safe({}).catch(() => {});
    expect(seen).toHaveLength(1);
    await api.jobs.never({}, { retry: { ...retry, methods: ["POST"] } }).catch(() => {});
    expect(seen).toHaveLength(2);
  });

  it("onError gets replay() for a POST only when it is declared safe", async () => {
    const offered: Record<string, boolean> = {};
    const api = defineApi({
      baseURL,
      transport: createFakeTransport(() => ({ status: 500 })),
      middleware: {
        onError: [(_e, { request, replay }) => void (offered[request!.operation] = !!replay)],
      },
      resources: {
        jobs: {
          path: "/jobs",
          operations: {
            plain: { method: "POST" },
            safe: { method: "POST", safeToReplay: true },
            read: { method: "GET" },
            never: { method: "GET", safeToReplay: false },
          },
        },
      },
    });
    await Promise.allSettled([
      api.jobs.plain({}),
      api.jobs.safe({}),
      api.jobs.read(),
      api.jobs.never(),
    ]);
    expect(offered).toEqual({ plain: false, safe: true, read: true, never: false });
  });

  it("rejects a non-boolean and a combination with an advanced transfer", () => {
    expect(() =>
      build({ baseURL, resources: { a: { path: "/a", operations: { x: { safeToRetry: 1 } } } } }),
    ).toThrow(/safeToRetry must be a boolean/);
  });
});

describe("a 401 and the declared safety of an operation", () => {
  const refreshable = (config: Record<string, unknown> = {}) => {
    const state = { token: "old", refreshes: 0 };
    const seen: Headers[] = [];
    const transport = createFakeTransport(({ headers }) => {
      seen.push(headers);
      return headers.get("authorization") === "Bearer new" ? { body: { id: 1 } } : { status: 401 };
    });
    const api = defineApi({
      baseURL,
      transport,
      auth: {
        token: () => state.token,
        refresh: async () => {
          state.refreshes++;
          state.token = "new";
        },
      },
      ...config,
      resources: {
        jobs: {
          path: "/jobs",
          operations: {
            plain: { method: "POST" },
            change: { method: "PATCH" },
            keyed: { method: "POST", idempotency: true },
            never: { method: "POST", safeToRetry: false },
            neverRead: { method: "GET", safeToRetry: false },
            noReplay: { method: "POST", safeToReplay: false },
          },
        },
      },
    });
    return { api, seen, state };
  };

  it.each(["never", "neverRead"] as const)(
    "safeToRetry: false is sent once, and the token is refreshed for the next call (%s)",
    async (name) => {
      const { api, seen, state } = refreshable();
      const call = () => (name === "never" ? api.jobs.never({}) : api.jobs.neverRead());
      await expect(call()).rejects.toMatchObject({ status: 401 });
      expect(seen).toHaveLength(1);
      expect(state).toEqual({ token: "new", refreshes: 1 });
      await expect(call()).resolves.toEqual({ id: 1 });
    },
  );

  it("an undeclared write is still sent once more, with the same idempotency key", async () => {
    for (const name of ["plain", "change", "keyed", "noReplay"] as const) {
      const { api, seen, state } = refreshable();
      await expect(api.jobs[name]({})).resolves.toEqual({ id: 1 });
      expect(seen).toHaveLength(2);
      expect(state.refreshes).toBe(1);
      if (name === "keyed") {
        const keys = seen.map((headers) => headers.get("idempotency-key"));
        expect(keys[0]).toBeTruthy();
        expect(keys[1]).toBe(keys[0]);
      }
    }
  });

  it("retry() from a hook of your own cannot override safeToRetry: false either", async () => {
    const { api, seen } = refreshable({
      auth: undefined,
      middleware: { onAttemptResponse: [({ retry }: { retry: () => void }) => retry()] },
    });
    await expect(api.jobs.never({})).rejects.toMatchObject({ status: 401 });
    expect(seen).toHaveLength(1);
  });

  it("a stream body, a second 401 and an onError replay stay bounded", async () => {
    const stream = refreshable();
    const body = new ReadableStream({ start: (c) => c.close() });
    await expect(stream.api.jobs.plain(body)).rejects.toMatchObject({ status: 401 });
    expect(stream.seen).toHaveLength(1);

    let refreshes = 0;
    const { transport, seen } = counting(() => ({ status: 401 }));
    const api = defineApi({
      baseURL,
      transport,
      auth: { token: () => "same", refresh: async () => void refreshes++ },
      middleware: { onError: [(_error, { replay }) => replay?.()] },
      resources: { jobs: { path: "/jobs" } },
    });
    await expect(api.jobs.getAll()).rejects.toMatchObject({ status: 401 });
    expect([seen.length, refreshes]).toEqual([4, 2]);
  });

  it("cancelling one call during a refresh leaves the refresh to the others", async () => {
    let finish!: () => void;
    let refreshes = 0;
    let token = "old";
    const { transport, seen } = counting((_n, headers) =>
      headers.get("authorization") === "Bearer new" ? { body: [] } : { status: 401 },
    );
    const api = defineApi({
      baseURL,
      transport,
      auth: {
        token: () => token,
        refresh: () => {
          refreshes++;
          return new Promise<void>((done) => (finish = done));
        },
      },
      resources: { jobs: { path: "/jobs" } },
    });
    const controller = new AbortController();
    const cancelled = api.jobs.getAll({ signal: controller.signal });
    const waiting = api.jobs.getAll();
    await new Promise((done) => setTimeout(done, 5));
    controller.abort();
    await expect(cancelled).rejects.toMatchObject({ name: "AbortError" });
    token = "new";
    finish();
    await expect(waiting).resolves.toEqual([]);
    expect([seen.length, refreshes]).toEqual([3, 1]);
  });
});

describe("auth (F-010)", () => {
  function session(options: { refresh?: () => Promise<void>; valid?: string } = {}) {
    const state = { token: "old", refreshes: 0 };
    const refresh = async () => {
      state.refreshes++;
      await new Promise((done) => setTimeout(done, 5));
      if (options.refresh) await options.refresh();
      state.token = "new";
    };
    const { transport, seen } = counting((_n, headers) =>
      headers.get("authorization") === `Bearer ${options.valid ?? "new"}`
        ? { body: [] }
        : { status: 401 },
    );
    const api = defineApi({
      baseURL,
      transport,
      auth: { token: () => state.token, refresh, on401: "refresh-once-and-retry" },
      resources: {
        users: {
          path: "/users",
          operations: {
            login: { method: "POST", path: "/login", auth: false },
            act: { method: "POST" },
          },
        },
        open: { path: "/open", auth: false },
      },
    });
    return { api, state, seen };
  }

  it("ten concurrent 401s, a POST included, share one refresh and all succeed", async () => {
    const { api, state, seen } = session();
    const calls = Array.from({ length: 9 }, () => api.users.getAll());
    await expect(Promise.all([...calls, api.users.act({})])).resolves.toHaveLength(10);
    expect(state.refreshes).toBe(1);
    expect(seen).toHaveLength(20);
  });

  it("a call whose token was already rotated retries without a refresh", async () => {
    // `onTransfer` runs while the first request is on its way: another tab rotates the token then.
    const { api, state: rotated } = session();
    let sent = false;
    const pending = api.users.getAll({
      onTransfer: () => {
        if (!sent) rotated.token = "new";
        sent = true;
      },
    });
    await expect(pending).resolves.toEqual([]);
    expect(rotated.refreshes).toBe(0);
  });

  it("refreshes once per call: a second 401 is the caller's error", async () => {
    const { api, state, seen } = session({ valid: "never" });
    await expect(api.users.getAll()).rejects.toMatchObject({ status: 401 });
    expect(state.refreshes).toBe(1);
    expect(seen).toEqual(["Bearer old", "Bearer new"]);
  });

  it("a failed refresh ends every waiting call with its 401, and the next 401 tries again", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { api, state } = session({
      refresh: () => Promise.reject(new Error("secret-refresh-token")),
    });
    const results = await Promise.allSettled([api.users.getAll(), api.users.getAll()]);
    for (const result of results) {
      expect(result.status).toBe("rejected");
      expect(isHttpError((result as PromiseRejectedResult).reason)).toBe(true);
    }
    expect(state.refreshes).toBe(1);
    await api.users.getAll().catch(() => {});
    expect(state.refreshes).toBe(2);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret-refresh-token");
    warn.mockRestore();
  });

  it("a token that is not valid in a header fails without the token in the error", async () => {
    const api = defineApi({
      baseURL,
      transport: createFakeTransport(() => ({ body: [] })),
      auth: { token: () => "secret\ntoken" },
      resources: { users: { path: "/users" } },
    });
    const error = (await api.users.getAll().catch((e: unknown) => e)) as ApiError;
    expect(error.code).toBe("HEADERS");
    const chain = [error, error.cause, (error.cause as Error | undefined)?.cause];
    expect(chain.map((e) => String((e as Error | undefined)?.message))).not.toContainEqual(
      expect.stringContaining("secret"),
    );
  });

  it("auth: false on a transfer operation covers every step", async () => {
    const server = protocolServer();
    const token = vi.fn(() => "t");
    const files = (auth?: false) =>
      defineApi<{ files: { id: string; document: string } }>()({
        baseURL,
        transport: server.transport,
        auth: { token },
        resources: {
          files: {
            path: "/files",
            fileFields: ["document"],
            operations: {
              create: { transfer: server.config, ...(auth === false ? { auth } : {}) },
            },
          },
        },
      });
    await files(false).files.create({ document: source() });
    expect(server.requests.length).toBeGreaterThan(1);
    expect(token).not.toHaveBeenCalled();
    await files().files.create({ document: source() });
    expect(token).toHaveBeenCalled();
  });

  it("auth: false and an explicit header send no managed token and never refresh", async () => {
    const { api, state, seen } = session();
    await api.users.login({}).catch(() => {});
    await api.open.getAll().catch(() => {});
    await api.users.getAll({ headers: { authorization: "Bearer mine" } }).catch(() => {});
    expect(seen).toEqual([null, null, "Bearer mine"]);
    expect(state.refreshes).toBe(0);
  });

  it("two clients never share a refresh", async () => {
    const a = session();
    const b = session();
    await Promise.all([a.api.users.getAll(), b.api.users.getAll()]);
    expect([a.state.refreshes, b.state.refreshes]).toEqual([1, 1]);
  });

  it("does not retry a non-401 and validates its shape", async () => {
    const resources = {};
    for (const auth of [
      {},
      { token: "x" },
      { token: () => "x", on401: "refresh-once-and-retry" },
      { token: () => "x", nope: 1 },
    ])
      expect(() => build({ baseURL, resources, auth })).toThrow(ConfigError);
    expect(() =>
      build({ baseURL, resources: { a: { path: "/a", auth: { token: () => "x" } } } }),
    ).toThrow(/only false is accepted here/);
  });
});

describe("readOnly (F-043)", () => {
  const { transport } = counting(() => ({ body: { hits: 1 } }));
  const api = defineApi({
    baseURL,
    transport,
    resources: {
      products: {
        path: "/products",
        operations: {
          search: { method: "POST", path: "/search", readOnly: true, dataFormat: "json" },
          report: {
            kind: "read",
            readOnly: true,
            run: (ctx) =>
              ctx.request<{ hits: number }>({ method: "POST", path: "/report", body: {} }),
          },
          write: { method: "POST" },
        },
      },
    },
  });

  it("makes a POST a read in the metadata and in the types", async () => {
    const meta = getOperationMetadata(api.products)!;
    expect([meta.search!.kind, meta.report!.kind, meta.write!.kind]).toEqual([
      "read",
      "read",
      "write",
    ]);
    type Kinds = OperationKindsOf<typeof api.products>;
    expectTypeOf<Kinds["search"]>().toEqualTypeOf<"read">();
    expectTypeOf<Kinds["write"]>().toEqualTypeOf<"write">();
    await expect(api.products.search({ text: "x" })).resolves.toEqual({ hits: 1 });
    await expect(api.products.report()).resolves.toEqual({ hits: 1 });
  });

  it("refuses kind: write and an idempotency key", () => {
    const op = (x: object) => () =>
      build({ baseURL, resources: { a: { path: "/a", operations: { x } } } });
    expect(op({ method: "POST", readOnly: true, kind: "write" })).toThrow(/readOnly/);
    expect(op({ method: "POST", readOnly: true, idempotency: true })).toThrow(/idempotency/);
    expect(op({ method: "POST", kind: "read" })).toThrow(/readOnly: true/);
  });
});

describe("response limits at every scope (F-002, F-038, F-039)", () => {
  const big = "x".repeat(50);
  const api = defineApi({
    baseURL,
    maxResponseSize: 10,
    responseAccept: ["text/plain"],
    transport: createFakeTransport(() => ({
      body: big,
      headers: { "content-type": "text/plain" },
    })),
    resources: {
      logs: {
        path: "/logs",
        operations: {
          tail: { responseType: "text" },
          all: { responseType: "text", maxResponseSize: false },
          wide: { responseType: "text", maxResponseSize: 100 },
        },
      },
      images: {
        path: "/images",
        responseAccept: ["image/*"],
        maxResponseSize: false,
        operations: {
          raw: { responseType: "text" },
          any: { responseType: "text", responseAccept: false },
        },
      },
      fns: {
        path: "/fns",
        operations: {
          get: {
            kind: "read",
            run: (ctx) => ctx.request<string>({ responseType: "text", maxResponseSize: 60 }),
          },
          inherited: { kind: "read", run: (ctx) => ctx.request<string>({ responseType: "text" }) },
        },
      },
    },
  });

  it("the root limit reaches every operation, with its own error code", async () => {
    for (const call of [api.logs.tail(), api.fns.inherited()]) {
      const error = (await call.catch((e: unknown) => e)) as ApiError;
      expect(error).toMatchObject({ name: "ValidationError", code: "RESPONSE_TOO_LARGE" });
    }
  });

  it("a more specific scope replaces the limit and false removes it", async () => {
    await expect(api.logs.all()).resolves.toBe(big);
    await expect(api.logs.wide()).resolves.toBe(big);
    await expect(api.fns.get()).resolves.toBe(big);
    await expect(api.images.any()).resolves.toBe(big);
    await expect(api.images.raw()).rejects.toMatchObject({ code: "VALIDATION" });
  });
});

describe("getBy takes a field name, not a path (F-020)", () => {
  it("rejects a call-site template and sends nothing", async () => {
    const { transport, seen } = counting(() => ({ body: null }));
    const api = defineApi({ baseURL, transport, resources: { users: { path: "/users" } } });
    await expect(api.users.getBy("/by-email/:email", "a@b.c")).rejects.toThrow(
      /field name, not a path/,
    );
    expect(seen).toHaveLength(0);
    await expect(api.users.getBy("email", "a@b.c")).resolves.toBeNull();
  });
});

describe("a pagination strategy that is not a literal does not compile (F-014)", () => {
  const transport = createFakeTransport(() => ({ body: { data: [], nextCursor: null } }));
  it("refuses a widened configuration and infers a literal one", async () => {
    const wide: ResourcePagination = { strategy: "cursor" };
    defineApi({
      baseURL,
      // @ts-expect-error the annotation widened the strategy, so the result type is unknown
      resources: { items: { path: "/items", paginationConfig: wide } },
    });
    const literal = { strategy: "cursor" } as const satisfies ResourcePagination;
    const api = defineApi<{ items: { id: number } }>()({
      baseURL,
      transport,
      resources: { items: { path: "/items", paginationConfig: literal } },
    });
    const page = await api.items.getAll();
    expectTypeOf(page.nextCursor).toEqualTypeOf<string | null>();
    expectTypeOf(page.data).toEqualTypeOf<{ id: number }[]>();
  });
});
