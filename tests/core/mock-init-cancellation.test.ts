import { defineApi, MockStore, mockFiles, mockFixtureRef, resetMock } from "@apixa/core";
import { describe, expect, it } from "vitest";

/**
 * Initialization is one shared piece of work owned by the store. A call may stop *waiting* for it
 * (cancellation, timeout) but can never cancel it for anyone else.
 */
const deferred = <T = void>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const settled = (p: Promise<unknown>) =>
  p.then(
    () => "resolved",
    (e: { name?: string }) => e?.name ?? "rejected",
  );

function provided() {
  const gate = deferred<{ id: number }[]>();
  let calls = 0;
  const store = new MockStore({
    label: "m",
    idKey: "id",
    load: () => {
      calls++;
      return gate.promise;
    },
  });
  return { store, gate, calls: () => calls };
}

describe("MockStore.ready: shared initialization, independent cancellation", () => {
  it("A cancels, B stays and receives the initialized store", async () => {
    const { store, gate, calls } = provided();
    const a = new AbortController();
    const b = new AbortController();
    const pa = store.ready(a.signal);
    const pb = store.ready(b.signal);
    a.abort();
    await expect(pa).rejects.toBe(a.signal.reason);
    gate.resolve([{ id: 1 }]);
    await expect(pb).resolves.toBeUndefined();
    expect(store.count()).toBe(1);
    expect(calls()).toBe(1);
  });

  it("B cancels, A stays", async () => {
    const { store, gate, calls } = provided();
    const a = new AbortController();
    const b = new AbortController();
    const pa = store.ready(a.signal);
    const pb = store.ready(b.signal);
    b.abort();
    await expect(pb).rejects.toBe(b.signal.reason);
    gate.resolve([{ id: 1 }]);
    await expect(pa).resolves.toBeUndefined();
    expect(calls()).toBe(1);
  });

  it("both cancel: the load still completes once and the store is initialized", async () => {
    const { store, gate, calls } = provided();
    const a = new AbortController();
    const b = new AbortController();
    const pa = store.ready(a.signal);
    const pb = store.ready(b.signal);
    a.abort();
    b.abort();
    await expect(pa).rejects.toBeDefined();
    await expect(pb).rejects.toBeDefined();
    gate.resolve([{ id: 1 }, { id: 2 }]);
    await tick();
    await expect(store.ready()).resolves.toBeUndefined();
    expect(store.count()).toBe(2);
    expect(calls()).toBe(1);
  });

  it("an already-aborted signal rejects at once and starts nothing", async () => {
    const { store, calls } = provided();
    const controller = new AbortController();
    controller.abort();
    await expect(store.ready(controller.signal)).rejects.toBe(controller.signal.reason);
    expect(calls()).toBe(0);
  });

  it("an already-aborted signal does not fail a load that other callers are waiting on", async () => {
    const { store, gate } = provided();
    const live = store.ready();
    const controller = new AbortController();
    controller.abort();
    await expect(store.ready(controller.signal)).rejects.toBeDefined();
    gate.resolve([{ id: 1 }]);
    await expect(live).resolves.toBeUndefined();
  });

  it("a provider failure reaches every waiter, and a later call retries", async () => {
    const gate = deferred<{ id: number }[]>();
    let calls = 0;
    const store = new MockStore({
      label: "m",
      idKey: "id",
      load: () => (++calls === 1 ? gate.promise : [{ id: 7 }]),
    });
    const a = store.ready(new AbortController().signal);
    const b = store.ready();
    gate.reject(new Error("provider down"));
    for (const waiting of [a, b]) {
      await expect(waiting).rejects.toMatchObject({ code: "MOCK_LOAD" });
    }
    await expect(store.ready()).resolves.toBeUndefined();
    expect(store.get(7)).toEqual({ id: 7 });
    expect(calls).toBe(2);
  });

  it("a failure after every waiter cancelled produces no unhandled rejection", async () => {
    const unhandled: unknown[] = [];
    const listener = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", listener);
    try {
      const { store, gate } = provided();
      const a = new AbortController();
      const pa = store.ready(a.signal);
      a.abort();
      await pa.catch(() => undefined);
      gate.reject(new Error("late failure"));
      await tick();
      await tick();
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", listener);
    }
  });

  it("removes its abort listeners once the load settles", async () => {
    const { store, gate } = provided();
    const controller = new AbortController();
    let added = 0;
    let removed = 0;
    const add = controller.signal.addEventListener.bind(controller.signal);
    const remove = controller.signal.removeEventListener.bind(controller.signal);
    controller.signal.addEventListener = ((...args: Parameters<typeof add>) => {
      added++;
      return add(...args);
    }) as typeof add;
    controller.signal.removeEventListener = ((...args: Parameters<typeof remove>) => {
      removed++;
      return remove(...args);
    }) as typeof remove;
    const pending = store.ready(controller.signal);
    gate.resolve([{ id: 1 }]);
    await pending;
    await tick();
    expect(added).toBeGreaterThan(0);
    expect(removed).toBe(added);
  });

  it("a reset during initialization means the stale load can never publish", async () => {
    const first = deferred<{ id: number }[]>();
    let calls = 0;
    const store = new MockStore({
      label: "m",
      idKey: "id",
      load: () => (++calls === 1 ? first.promise : [{ id: 2 }]),
    });
    const stale = store.ready();
    store.reset();
    first.resolve([{ id: 1 }]);
    await expect(stale).rejects.toMatchObject({ code: "MOCK_INVALID_INPUT" });
    await store.ready();
    expect(store.list().map((row) => row.id)).toEqual([2]);
    expect(calls).toBe(2);
  });
});

describe("cancelling an operation that triggered initialization", () => {
  it("does not poison the next operation and runs the provider once", async () => {
    const gate = deferred<{ id: number; name: string }[]>();
    let calls = 0;
    const api = defineApi({
      baseURL: "https://example.test",
      resources: {
        users: {
          path: "/users",
          mock: () => {
            calls++;
            return gate.promise;
          },
        },
      },
    });
    const a = new AbortController();
    const pa = api.users.getAll({ signal: a.signal });
    const pb = api.users.getAll();
    await tick();
    a.abort();
    expect(await settled(pa)).toBe("AbortError");
    gate.resolve([{ id: 1, name: "Ada" }]);
    await expect(pb).resolves.toEqual([{ id: 1, name: "Ada" }]);
    expect(calls).toBe(1);
  });

  it("keeps the provider-loaded snapshot for reset even when the first caller cancelled", async () => {
    const gate = deferred<{ id: number }[]>();
    let calls = 0;
    const api = defineApi({
      baseURL: "https://example.test",
      resources: {
        users: {
          path: "/users",
          mock: () => {
            calls++;
            return gate.promise;
          },
        },
      },
    });
    const a = new AbortController();
    const pa = api.users.getAll({ signal: a.signal });
    await tick();
    a.abort();
    await pa.catch(() => undefined);
    gate.resolve([{ id: 1 }]);
    await api.users.create({ id: 2 } as never);
    expect(await api.users.count()).toBe(2);
    resetMock(api);
    expect(await api.users.count()).toBe(1);
    expect(calls).toBe(1);
  });

  it("a timeout stops only the timed-out call while the shared load continues", async () => {
    const gate = deferred<{ id: number }[]>();
    let calls = 0;
    const api = defineApi({
      baseURL: "https://example.test",
      resources: {
        users: {
          path: "/users",
          mock: () => {
            calls++;
            return gate.promise;
          },
        },
      },
    });
    const slow = api.users.getAll({ timeout: 10, retry: false } as never);
    expect(await settled(slow)).toBe("TimeoutError");
    gate.resolve([{ id: 1 }]);
    await expect(api.users.getAll()).resolves.toEqual([{ id: 1 }]);
    expect(calls).toBe(1);
  });

  it("a reset during pending initialization does not let the old load overwrite the new state", async () => {
    const first = deferred<{ id: number }[]>();
    let calls = 0;
    const api = defineApi({
      baseURL: "https://example.test",
      resources: {
        users: {
          path: "/users",
          mock: () => (++calls === 1 ? first.promise : [{ id: 2 }]),
        },
      },
    });
    const stale = api.users.getAll();
    await tick();
    resetMock(api);
    first.resolve([{ id: 1 }]);
    expect(await settled(stale)).not.toBe("resolved");
    expect((await api.users.getAll()).map((row: { id: number }) => row.id)).toEqual([2]);
  });

  it("a provider failure rejects the waiters and a later call retries", async () => {
    let calls = 0;
    const api = defineApi({
      baseURL: "https://example.test",
      resources: {
        users: {
          path: "/users",
          mock: () => {
            if (++calls === 1) return Promise.reject(new Error("down"));
            return [{ id: 1 }];
          },
        },
      },
    });
    await expect(api.users.getAll()).rejects.toMatchObject({ code: "MOCK_LOAD" });
    await expect(api.users.getAll()).resolves.toEqual([{ id: 1 }]);
    expect(calls).toBe(2);
  });

  it("aborting during asynchronous fixture initialization still commits the shared seed once", async () => {
    const gate = deferred();
    let resolved = 0;
    const api = defineApi({
      baseURL: "https://example.test",
      resources: {
        docs: {
          path: "/docs",
          fileFields: ["file"],
          mock: {
            data: [{ id: 1, file: mockFixtureRef("x") }],
            fixtures: {
              x: async () => {
                resolved++;
                await gate.promise;
                return { content: "hello", name: "x.txt", type: "text/plain" };
              },
            },
          },
        },
      },
    });
    const a = new AbortController();
    const pending = api.docs.getAll({ signal: a.signal });
    await tick();
    a.abort();
    await pending.catch(() => undefined);
    expect(mockFiles(api).size).toBe(0);
    gate.resolve();
    const row = await api.docs.getById(1);
    expect(mockFiles(api).get(row.file)?.text()).toBe("hello");
    expect(mockFiles(api).size).toBe(1);
    expect(resolved).toBe(1);
  });
});
