import {
  defineApi,
  MockStore,
  mockFiles,
  mockFixtureRef,
  resetMock,
  runBuiltin,
  MockFileStorage,
} from "@apixa/core";
import { describe, expect, it } from "vitest";
import { runManagedMock } from "../../packages/core/src/mock/transaction.js";

/**
 * Data-source lifecycle. Initialization is shared and happens before the resource lock, operations
 * are serialized per resource, cancellation is per caller, and reset invalidates the generation.
 *
 * Providers cannot be cancelled (they take no signal), so nothing here expects that: a reset
 * releases waiters and discards a stale result, while the old provider may keep running.
 */
type Row = Record<string, unknown>;
type Ops = Record<string, any>;

const build = (resources: Record<string, unknown>) =>
  defineApi({ baseURL: "https://example.test", resources } as never) as never as Record<
    string,
    any
  >;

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
/** Attach handlers immediately and report how the call ended. */
const settled = (p: Promise<unknown>) =>
  p.then(
    () => "resolved",
    (e: { name?: string }) => e?.name ?? "rejected",
  );
async function noUnhandledRejection(run: () => Promise<void>) {
  const seen: unknown[] = [];
  const listener = (reason: unknown) => seen.push(reason);
  process.on("unhandledRejection", listener);
  try {
    await run();
    await tick();
    await tick();
  } finally {
    process.off("unhandledRejection", listener);
  }
  expect(seen).toEqual([]);
}

describe("a burst of calls shares one initialization", () => {
  it("a successful burst runs the provider once", async () => {
    const gate = deferred<Row[]>();
    let calls = 0;
    const api = build({
      users: {
        path: "/users",
        mock: () => {
          calls++;
          return gate.promise;
        },
      },
    });
    const burst = Promise.all([
      api.users.getAll(),
      api.users.count(),
      api.users.getById(1),
      api.users.exists(1),
      api.users.getAll(),
    ]);
    await tick();
    expect(calls).toBe(1);
    gate.resolve([{ id: 1, name: "Ada" }]);
    const [all, count, one, exists, again] = await burst;
    expect(all).toEqual([{ id: 1, name: "Ada" }]);
    expect(again).toEqual(all);
    expect([count, one.name, exists]).toEqual([1, "Ada", true]);
    expect(calls).toBe(1);
  });

  it("a failing burst shares one attempt and one failure; the next call retries", async () => {
    const gate = deferred<Row[]>();
    let calls = 0;
    const api = build({
      users: { path: "/users", mock: () => (++calls === 1 ? gate.promise : [{ id: 7 }]) },
    });
    // Reads and writes alike: before this change each queued call retried the provider in turn.
    const outcomes = Promise.allSettled([
      api.users.getAll(),
      api.users.count(),
      api.users.create({ id: 2 }),
      api.users.getById(1),
      api.users.delete(1),
    ]);
    await tick();
    gate.reject(new Error("provider down"));
    const results = await outcomes;
    expect(calls).toBe(1);
    const reasons = results.map((result) => {
      expect(result.status).toBe("rejected");
      return (result as PromiseRejectedResult).reason as { code: string; message: string };
    });
    for (const reason of reasons) {
      expect(reason).toMatchObject({ code: "MOCK_LOAD" });
      expect(reason.message).toMatch(/provider down/);
    }
    // Nothing from the failed burst was published; the next call starts a new attempt.
    expect(await api.users.getAll()).toEqual([{ id: 7 }]);
    expect(calls).toBe(2);
  });

  it("calls arriving after the failure settled start a new attempt", async () => {
    let calls = 0;
    const api = build({
      users: {
        path: "/users",
        mock: () => {
          if (++calls === 1) return Promise.reject(new Error("down"));
          return [{ id: 1 }];
        },
      },
    });
    await expect(api.users.getAll()).rejects.toMatchObject({ code: "MOCK_LOAD" });
    const [a, b] = await Promise.all([api.users.getAll(), api.users.count()]);
    expect([a, b]).toEqual([[{ id: 1 }], 1]);
    expect(calls).toBe(2);
  });
});

describe("initialization happens before the resource lock", () => {
  it("a pending initialization does not occupy the lock", async () => {
    const gate = deferred<Row[]>();
    const store = new MockStore({ label: "m", idKey: "id", load: () => gate.promise });
    let loaded = false;
    const loading = store.ready().then(() => {
      loaded = true;
    });
    await expect(store.exclusive(async () => "ran")).resolves.toBe("ran");
    expect(loaded).toBe(false);
    gate.resolve([{ id: 1 }]);
    await loading;
  });

  it("writes stay serialized once the burst is admitted", async () => {
    const gate = deferred<Row[]>();
    const api = build({ users: { path: "/users", mock: () => gate.promise } });
    const burst = Promise.all([api.users.create({}), api.users.create({}), api.users.create({})]);
    await tick();
    gate.resolve([{ id: 1 }]);
    const created = (await burst) as { id: number }[];
    expect(created.map((row) => row.id).sort()).toEqual([2, 3, 4]);
    expect(await api.users.count()).toBe(4);
  });

  it("a read waits for a running write and sees its committed result", async () => {
    const gate = deferred();
    const api = build({
      users: {
        path: "/users",
        mock: [{ id: 1 }],
        operations: {
          slow: {
            kind: "write",
            method: "POST",
            path: "/slow",
            mock: async ({ store }: { store: { create(r: object): unknown } }) => {
              store.create({ id: 2 });
              await gate.promise;
              return { ok: true };
            },
          },
        },
      },
    });
    const slow = api.users.slow({});
    await tick();
    let counted: number | undefined;
    const count = api.users.count().then((n: number) => (counted = n));
    await tick();
    expect(counted).toBeUndefined();
    gate.resolve();
    await slow;
    await count;
    expect(counted).toBe(2);
  });

  it("direct builtin execution still waits for the shared load, once", async () => {
    const gate = deferred<Row[]>();
    let calls = 0;
    const source = {
      label: "m",
      idKey: "id",
      load: () => {
        calls++;
        return gate.promise;
      },
    };
    const store = new MockStore(source);
    const a = runBuiltin(store, source as never, { op: "count" } as never, undefined);
    const b = runBuiltin(store, source as never, { op: "getAll" } as never, undefined);
    gate.resolve([{ id: 1 }, { id: 2 }]);
    expect((await a).data).toBe(2);
    expect((await b).data).toHaveLength(2);
    expect(calls).toBe(1);
  });
});

describe("an admitted call never runs against a newer generation", () => {
  it("a reset while a call waits for the lock rejects it without running its handler", async () => {
    const gate = deferred();
    let marks = 0;
    const api = build({
      users: {
        path: "/users",
        mock: [{ id: 1 }],
        operations: {
          slow: {
            kind: "write",
            method: "POST",
            path: "/slow",
            mock: async ({ store }: { store: { create(r: object): unknown } }) => {
              store.create({ id: 10 });
              await gate.promise;
              return { ok: true };
            },
          },
          mark: {
            kind: "write",
            method: "POST",
            path: "/mark",
            mock: () => {
              marks++;
              return { ok: true };
            },
          },
        },
      },
    });
    await api.users.getAll();
    const slow = api.users.slow({});
    await tick();
    const queued = api.users.mark({});
    const outcomes = Promise.allSettled([slow, queued]);
    await tick();
    resetMock(api as never);
    gate.resolve();
    const [first, second] = await outcomes;
    // The running write cannot commit, the queued call never runs.
    expect((first as PromiseRejectedResult).reason).toMatchObject({ code: "MOCK_INVALID_INPUT" });
    expect((second as PromiseRejectedResult).reason).toMatchObject({ code: "MOCK_INVALID_INPUT" });
    expect(marks).toBe(0);
    expect(await api.users.getAll()).toEqual([{ id: 1 }]);
  });

  it("a reset between readiness and the lock rejects the call (robust to scheduling)", async () => {
    const gate = deferred<Row[]>();
    const source = { label: "m", idKey: "id", load: () => gate.promise } as never;
    const store = new MockStore(source);
    const files = new MockFileStorage();
    const generations: number[] = [];
    const call = settled(
      runManagedMock(
        store,
        source,
        files,
        "users",
        [],
        new AbortController().signal,
        async (draft) => {
          generations.push(draft.generation);
          return { status: 200, data: null };
        },
        async (result) => result,
      ),
    );
    // Reset the moment the load publishes, i.e. between the call's readiness and its lock.
    const reset = store.ready().then(() => store.reset());
    gate.resolve([{ id: 1 }]);
    await reset;
    expect(await call).toBe("MockError");
    // Whatever the interleaving, the handler only ever saw the generation it was admitted under.
    expect(generations.every((generation) => generation === 0)).toBe(true);
    await store.ready();
    expect(store.generation).toBe(1);
    expect(store.list()).toEqual([{ id: 1 }]);
  });
});

describe("a hung provider", () => {
  it("timeouts and cancellation are per caller; reset releases the rest and recovers", async () => {
    const hung = deferred<Row[]>();
    let calls = 0;
    const api = build({
      users: { path: "/users", mock: () => (++calls === 1 ? hung.promise : [{ id: 2 }]) },
    });
    const timed = settled(api.users.getAll({ timeout: 10, retry: false }));
    const controller = new AbortController();
    const cancelled = settled(api.users.getAll({ signal: controller.signal }));
    const patient = settled(api.users.count());
    expect(await timed).toBe("TimeoutError");
    controller.abort();
    expect(await cancelled).toBe("AbortError");
    let patientDone = false;
    void patient.then(() => {
      patientDone = true;
    });
    await tick();
    expect(patientDone).toBe(false);
    expect(calls).toBe(1);

    resetMock(api as never);
    expect(await patient).toBe("MockError");
    expect(await api.users.getAll()).toEqual([{ id: 2 }]);
    expect(calls).toBe(2);

    // The old provider finally answers: nothing is published.
    hung.resolve([{ id: 1 }]);
    await tick();
    await tick();
    expect(await api.users.getAll()).toEqual([{ id: 2 }]);
    expect(calls).toBe(2);
  });

  it("an old load settling cannot clear the new generation's load", async () => {
    const first = deferred<Row[]>();
    const second = deferred<Row[]>();
    let calls = 0;
    const api = build({
      users: { path: "/users", mock: () => (++calls === 1 ? first.promise : second.promise) },
    });
    const stale = settled(api.users.getAll());
    await tick();
    resetMock(api as never);
    expect(await stale).toBe("MockError");
    const b = api.users.getAll();
    await tick();
    expect(calls).toBe(2);
    first.resolve([{ id: 1 }]); // the old load settles while the new one is still pending
    await tick();
    const c = api.users.getAll(); // must join the new load, not start a third
    await tick();
    expect(calls).toBe(2);
    second.resolve([{ id: 2 }]);
    expect(await b).toEqual([{ id: 2 }]);
    expect(await c).toEqual([{ id: 2 }]);
  });

  it("an old provider that rejects after a reset is handled and changes nothing", async () => {
    await noUnhandledRejection(async () => {
      const first = deferred<Row[]>();
      let calls = 0;
      const api = build({
        users: { path: "/users", mock: () => (++calls === 1 ? first.promise : [{ id: 2 }]) },
      });
      const stale = settled(api.users.getAll());
      await tick();
      resetMock(api as never);
      expect(await stale).toBe("MockError");
      first.reject(new Error("late failure"));
      await tick();
      expect(await api.users.getAll()).toEqual([{ id: 2 }]);
      expect(calls).toBe(2);
    });
  });

  it("MockStore.reset releases every waiter at once, without the provider settling", async () => {
    const gate = deferred<Row[]>();
    const store = new MockStore({ label: "m", idKey: "id", load: () => gate.promise });
    const waiters = [store.ready(), store.ready(new AbortController().signal)].map(settled);
    store.reset();
    expect(await Promise.all(waiters)).toEqual(["MockError", "MockError"]);
  });
});

describe("cancellation stays per caller", () => {
  it("all callers cancel and the provider later succeeds: the snapshot is kept", async () => {
    const gate = deferred<Row[]>();
    let calls = 0;
    const api = build({
      users: {
        path: "/users",
        mock: () => {
          calls++;
          return gate.promise;
        },
      },
    });
    const a = new AbortController();
    const b = new AbortController();
    const pa = settled(api.users.getAll({ signal: a.signal }));
    const pb = settled(api.users.count({ signal: b.signal }));
    await tick();
    a.abort();
    b.abort();
    expect([await pa, await pb]).toEqual(["AbortError", "AbortError"]);
    gate.resolve([{ id: 1 }]);
    await tick();
    expect(await api.users.getAll()).toEqual([{ id: 1 }]);
    expect(calls).toBe(1);
  });

  it("all callers cancel and the provider later fails: handled, and the next call retries", async () => {
    await noUnhandledRejection(async () => {
      const gate = deferred<Row[]>();
      let calls = 0;
      const api = build({
        users: { path: "/users", mock: () => (++calls === 1 ? gate.promise : [{ id: 1 }]) },
      });
      const a = new AbortController();
      const b = new AbortController();
      const pa = settled(api.users.getAll({ signal: a.signal }));
      const pb = settled(api.users.count({ signal: b.signal }));
      await tick();
      a.abort();
      b.abort();
      expect([await pa, await pb]).toEqual(["AbortError", "AbortError"]);
      gate.reject(new Error("late failure"));
      await tick();
      expect(await api.users.getAll()).toEqual([{ id: 1 }]);
      expect(calls).toBe(2);
    });
  });

  it("an already-aborted signal starts no provider", async () => {
    let calls = 0;
    const api = build({
      users: {
        path: "/users",
        mock: () => {
          calls++;
          return [{ id: 1 }];
        },
      },
    });
    const controller = new AbortController();
    controller.abort();
    expect(await settled(api.users.getAll({ signal: controller.signal }))).toBe("AbortError");
    expect(calls).toBe(0);
  });
});

describe("every initialization failure follows one retry policy", () => {
  const good = [{ id: 5, name: "ok" }];
  const cases: [string, () => unknown, RegExp | undefined][] = [
    ["a rejecting provider", () => Promise.reject(new Error("down")), /down/],
    ["a provider that returns a non-array", () => "nope", /array/],
    ["duplicate ids", () => [{ id: 1 }, { id: 1 }], /duplicate/],
    ["a record without an id", () => [{ name: "x" }], /identity field/],
    ["an uncloneable record", () => [{ id: 1, run: () => 1 }], undefined],
  ];

  it.each(cases)(
    "%s: nothing is published and the next call retries",
    async (_label, bad, text) => {
      let calls = 0;
      const api = build({
        users: { path: "/users", mock: () => (++calls === 1 ? bad() : good) },
      });
      const failure = api.users.getAll();
      await expect(failure).rejects.toMatchObject({ code: "MOCK_LOAD" });
      if (text) await expect(failure).rejects.toThrow(text);
      expect(await api.users.getAll()).toEqual(good);
      expect(calls).toBe(2);
      expect((await api.users.create({})).id).toBe(6);
      expect(await api.users.count()).toBe(2);
    },
  );

  it("a failing fixture publishes nothing and re-invokes the provider on retry", async () => {
    let providerCalls = 0;
    let fixtureCalls = 0;
    const api = build({
      docs: {
        path: "/docs",
        fileFields: ["file"],
        mock: {
          data: () => {
            providerCalls++;
            return [{ id: 1, file: mockFixtureRef("x") }];
          },
          fixtures: {
            x: () => {
              if (++fixtureCalls === 1) throw new Error("fixture down");
              return { content: "hello", name: "x.txt", type: "text/plain" };
            },
          },
        },
      },
    });
    await expect(api.docs.getAll()).rejects.toMatchObject({ code: "MOCK_LOAD" });
    expect(mockFiles(api as never).size).toBe(0);
    const rows = await api.docs.getAll();
    expect(providerCalls).toBe(2);
    expect(fixtureCalls).toBe(2);
    expect(mockFiles(api as never).size).toBe(1);
    expect(
      mockFiles(api as never)
        .get(rows[0].file)
        ?.text(),
    ).toBe("hello");
  });
});

describe("reset", () => {
  it("before the first load changes nothing and the provider still runs once", async () => {
    let calls = 0;
    const api = build({
      users: {
        path: "/users",
        mock: () => {
          calls++;
          return [{ id: 1 }];
        },
      },
    });
    resetMock(api as never);
    resetMock(api as never);
    expect(await api.users.getAll()).toEqual([{ id: 1 }]);
    expect(calls).toBe(1);
  });

  it("after mutations restores the snapshot, repeatedly, without calling the provider again", async () => {
    let calls = 0;
    const api = build({
      users: {
        path: "/users",
        mock: () => {
          calls++;
          return [{ id: 1 }, { id: 2 }];
        },
      },
    });
    for (let round = 0; round < 3; round++) {
      await api.users.create({});
      await api.users.delete(1);
      resetMock(api as never);
      expect(await api.users.getAll()).toEqual([{ id: 1 }, { id: 2 }]);
    }
    expect(calls).toBe(1);
  });

  it("with fixtures re-runs the fixture functions but not the record provider", async () => {
    let providerCalls = 0;
    let fixtureCalls = 0;
    const api = build({
      docs: {
        path: "/docs",
        fileFields: ["file"],
        mock: {
          data: () => {
            providerCalls++;
            return [{ id: 1, file: mockFixtureRef("x") }];
          },
          fixtures: {
            x: () => {
              fixtureCalls++;
              return { content: "hello", name: "x.txt", type: "text/plain" };
            },
          },
        },
      },
    });
    await api.docs.getAll();
    resetMock(api as never);
    const rows = await api.docs.getAll();
    expect(providerCalls).toBe(1);
    expect(fixtureCalls).toBe(2);
    expect(
      mockFiles(api as never)
        .get(rows[0].file)
        ?.text(),
    ).toBe("hello");
  });

  it("during file preparation releases the waiter and discards the stale stage", async () => {
    const gate = deferred();
    let fixtureCalls = 0;
    const api = build({
      docs: {
        path: "/docs",
        fileFields: ["file"],
        mock: {
          data: [{ id: 1, file: mockFixtureRef("x") }],
          fixtures: {
            x: async () => {
              const n = ++fixtureCalls;
              if (n === 1) await gate.promise;
              return { content: `v${n}`, name: "x.txt", type: "text/plain" };
            },
          },
        },
      },
    });
    const stale = settled(api.docs.getAll());
    await tick();
    expect(fixtureCalls).toBe(1);
    resetMock(api as never);
    expect(await stale).toBe("MockError");
    const rows = await api.docs.getAll();
    expect(fixtureCalls).toBe(2);
    expect(
      mockFiles(api as never)
        .get(rows[0].file)
        ?.text(),
    ).toBe("v2");
    // The old preparation finishes late: it may not touch the new generation's files or records.
    gate.resolve();
    await tick();
    await tick();
    expect(mockFiles(api as never).size).toBe(1);
    expect((await api.docs.getById(1)).file).toBe(rows[0].file);
  });
});

describe("providers are never shared between clients or resources", () => {
  it("two clients on one provider load, mutate and reset independently", async () => {
    let calls = 0;
    const provider = () => {
      calls++;
      return [{ id: 1, name: "base" }];
    };
    const a = build({ users: { path: "/users", mock: provider } });
    const b = build({ users: { path: "/users", mock: provider } });
    await a.users.patch(1, { name: "A" });
    expect((await b.users.getById(1)).name).toBe("base");
    expect(calls).toBe(2);
    await b.users.patch(1, { name: "B" });
    resetMock(a as never);
    expect((await a.users.getById(1)).name).toBe("base");
    expect((await b.users.getById(1)).name).toBe("B");
    expect(calls).toBe(2);
  });

  it("two resources on one provider that returns the same array stay isolated", async () => {
    const shared = [{ id: 1, name: "shared" }];
    let calls = 0;
    const provider = () => {
      calls++;
      return shared;
    };
    const api = build({
      a: { path: "/a", mock: provider },
      b: { path: "/b", mock: provider },
    });
    await api.a.patch(1, { name: "A" });
    expect((await api.b.getById(1)).name).toBe("shared");
    await api.b.patch(1, { name: "B" });
    resetMock(api.a as never);
    expect((await api.a.getById(1)).name).toBe("shared");
    expect((await api.b.getById(1)).name).toBe("B");
    expect(shared).toEqual([{ id: 1, name: "shared" }]);
    expect(calls).toBe(2);
  });
});

describe("the seed window is the snapshot", () => {
  const rows = () => Array.from({ length: 10 }, (_, i) => ({ id: i + 1 }));
  const sources: [string, (calls: { n: number }) => unknown][] = [
    ["{ data: array, seed }", () => ({ data: rows(), seed: { offset: 2, limit: 3 } })],
    [
      "{ data: provider, seed }",
      (calls) => ({
        data: () => {
          calls.n++;
          return rows();
        },
        seed: { offset: 2, limit: 3 },
      }),
    ],
    [
      "{ data: async provider, seed }",
      (calls) => ({
        data: async () => {
          calls.n++;
          return rows();
        },
        seed: { offset: 2, limit: 3 },
      }),
    ],
  ];

  it.each(sources)(
    "%s: reset restores the window and writes may exceed the limit",
    async (_l, make) => {
      const calls = { n: 0 };
      const api = build({ users: { path: "/users", mock: make(calls) } });
      expect(((await api.users.getAll()) as Row[]).map((row) => row.id)).toEqual([3, 4, 5]);
      for (let i = 0; i < 3; i++) await api.users.create({});
      expect(await api.users.count()).toBe(6);
      resetMock(api as never);
      expect(((await api.users.getAll()) as Row[]).map((row) => row.id)).toEqual([3, 4, 5]);
      if (calls.n > 0) expect(calls.n).toBe(1);
    },
  );

  it("an empty window stays identity-pending after every reset", async () => {
    const api = build({
      users: { path: "/users", mock: { data: rows(), seed: { offset: 50 } } },
    });
    expect(await api.users.getAll()).toEqual([]);
    await expect(api.users.create({})).rejects.toThrow(/no records to infer/);
    expect(await api.users.create({ id: 5 })).toEqual({ id: 5 });
    resetMock(api as never);
    expect(await api.users.getAll()).toEqual([]);
    await expect(api.users.create({})).rejects.toThrow(/no records to infer/);
  });
});
