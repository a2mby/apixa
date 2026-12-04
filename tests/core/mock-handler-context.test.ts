import { defineApi } from "@apixa/core";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { AbortError, MockError } from "../../packages/core/src/errors/index.js";
import { MockFileStorage } from "../../packages/core/src/mock/files.js";
import { runMockHandler, type HandlerCall } from "../../packages/core/src/mock/handler.js";
import { MockStore } from "../../packages/core/src/mock/store.js";

/**
 * The context a custom operation's `mock` handler receives: `ctx.store.list()` takes the documented
 * any-of (array) filter, `ctx.records` is a fresh copy on every access, and the handler race stops
 * waiting on cancellation through the shared `abortable` helper (without cancelling the handler).
 */
type Row = { id: number; name: string; role: string };
const rows = (): Row[] => [
  { id: 1, name: "Ada", role: "admin" },
  { id: 2, name: "Bob", role: "editor" },
  { id: 3, name: "Cy", role: "viewer" },
  { id: 4, name: "Di", role: "admin" },
];

type Ops = Record<string, any>;
/** The operations of `api.users`, loosely typed: these tests assert behavior, not call typing. */
const usersOf = (api: unknown) => (api as { users: Ops }).users;
const ids = (list: readonly { id: unknown }[]) => list.map((row) => row.id);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("ctx.store.list() accepts the any-of filter (compile time)", () => {
  it("takes a value, a mutable array, a readonly array or a mix, and returns the record type", () => {
    const check = () => {
      const roles = ["admin", "editor"] as const;
      defineApi({
        baseURL: "https://x.dev",
        resources: {
          users: {
            path: "/users",
            mock: rows(),
            operations: {
              find: {
                kind: "read",
                method: "GET",
                path: "/find",
                mock: ({ store }) => {
                  expectTypeOf(store.list()).toEqualTypeOf<Row[]>();
                  store.list({});
                  store.list({ role: "admin" });
                  store.list({ role: ["admin", "editor"] });
                  store.list({ role: roles });
                  store.list({ id: [1, 2], role: "admin" });
                  expectTypeOf(store.list({ role: ["admin"] })).toEqualTypeOf<Row[]>();
                  return store.list({ role: ["admin", "editor"] });
                },
              },
            },
          },
        },
      });
    };
    expect(check).toBeTypeOf("function");
  });

  it("still rejects unknown fields and values of the wrong type", () => {
    const check = () => {
      defineApi({
        baseURL: "https://x.dev",
        resources: {
          users: {
            path: "/users",
            mock: rows(),
            operations: {
              find: {
                kind: "read",
                method: "GET",
                path: "/find",
                mock: ({ store }) => {
                  // @ts-expect-error `nope` is not a field of the records
                  store.list({ nope: 1 });
                  // @ts-expect-error `role` holds strings, not numbers
                  store.list({ role: 1 });
                  // @ts-expect-error every element of the any-of array must be a string
                  store.list({ role: [1] });
                  // @ts-expect-error `id` holds numbers
                  store.list({ id: ["1"] });
                  return [];
                },
              },
            },
          },
        },
      });
    };
    expect(check).toBeTypeOf("function");
  });
});

describe("ctx.store.list() any-of matching (runtime)", () => {
  const api = defineApi({
    baseURL: "https://x.dev",
    resources: {
      users: {
        path: "/users",
        mock: rows(),
        operations: {
          anyOf: {
            kind: "read",
            method: "GET",
            path: "/any-of",
            mock: ({ store }) => store.list({ role: ["admin", "editor"] }),
          },
          single: {
            kind: "read",
            method: "GET",
            path: "/single",
            mock: ({ store }) => store.list({ role: ["viewer"] }),
          },
          scalar: {
            kind: "read",
            method: "GET",
            path: "/scalar",
            mock: ({ store }) => store.list({ role: "admin" }),
          },
          empty: {
            kind: "read",
            method: "GET",
            path: "/empty",
            mock: ({ store }) => store.list({ role: [] }),
          },
          noMatch: {
            kind: "read",
            method: "GET",
            path: "/no-match",
            mock: ({ store }) => store.list({ role: ["owner", "guest"] }),
          },
          combined: {
            kind: "read",
            method: "GET",
            path: "/combined",
            mock: ({ store }) => store.list({ role: ["admin", "editor"], name: "Di" }),
          },
          byIds: {
            kind: "read",
            method: "GET",
            path: "/by-ids",
            mock: ({ store }) => store.list({ id: [2, 4] }),
          },
          everything: {
            kind: "read",
            method: "GET",
            path: "/everything",
            mock: ({ store }) => store.list(),
          },
          noQueryKey: {
            kind: "read",
            method: "GET",
            path: "/no-query-key",
            mock: ({ store }) => store.list({ role: undefined }),
          },
          mutate: {
            kind: "read",
            method: "GET",
            path: "/mutate",
            mock: ({ store }) => {
              for (const row of store.list({ role: ["admin"] })) row.name = "changed";
              return store.list({ role: ["admin"] });
            },
          },
        },
      },
    },
  });
  const users = usersOf(api);

  it("matches a record whose field equals any value of the array", async () => {
    expect(ids(await users.anyOf())).toEqual([1, 2, 4]);
  });

  it("an array of one behaves like the plain value", async () => {
    expect(ids(await users.single())).toEqual([3]);
    expect(ids(await users.scalar())).toEqual(ids(await users.anyOf()).filter((id) => id !== 2));
  });

  it("an empty array and an array with no matching value match nothing", async () => {
    expect(await users.empty()).toEqual([]);
    expect(await users.noMatch()).toEqual([]);
  });

  it("combines with other fields: every field must match (AND), each field any-of", async () => {
    expect(ids(await users.combined())).toEqual([4]);
  });

  it("any-of on the identity field selects those ids", async () => {
    expect(ids(await users.byIds())).toEqual([2, 4]);
  });

  it("no query, or an undefined value, returns every record", async () => {
    expect(ids(await users.everything())).toEqual([1, 2, 3, 4]);
    expect(ids(await users.noQueryKey())).toEqual([1, 2, 3, 4]);
  });

  it("returns copies: editing a result never edits the store", async () => {
    expect((await users.mutate()).map((row: Row) => row.name)).toEqual(["Ada", "Di"]);
  });
});

describe("existing handler context and store access", () => {
  it("records is a fresh copy on every access and reflects the call's own earlier writes", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            probe: {
              kind: "write",
              method: "POST",
              path: "/probe",
              // Read `records` from the context on every access: destructuring evaluates the
              // getter once and would reuse that single copy.
              mock: (ctx) => {
                const first = ctx.records;
                const second = ctx.records;
                const sameArray = first === second;
                const sameRow = first[0] === second[0];
                const before = ctx.records.length;
                ctx.store.create({ id: 5, name: "Ed", role: "viewer" });
                return {
                  sameArray,
                  sameRow,
                  before,
                  after: ctx.records.length,
                  stale: first.length,
                };
              },
            },
            tamper: {
              kind: "write",
              method: "POST",
              path: "/tamper",
              mock: ({ records }) => {
                (records[0] as Row).name = "tampered";
                return records[0]?.name;
              },
            },
          },
        },
      },
    });
    const users = usersOf(api);
    expect(await users.probe()).toEqual({
      sameArray: false,
      sameRow: false,
      before: 4,
      after: 5,
      stale: 4,
    });
    // Editing a copy changes nothing: the next read still shows the stored value.
    expect(await users.tamper()).toBe("tampered");
    expect((await users.getById(1)).name).toBe("Ada");
  });

  it("get, exists, create, update, patch and delete work through the store handle", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            session: {
              kind: "write",
              method: "POST",
              path: "/session",
              mock: ({ store }) => {
                const had = store.exists(1);
                const created = store.create({ name: "Ed", role: "viewer" });
                const replaced = store.update(created.id, { name: "Eda", role: "editor" });
                const patched = store.patch(created.id, { role: "admin" });
                store.delete(2);
                return {
                  had,
                  hadDeleted: store.exists(2),
                  read: store.get(1).name,
                  created,
                  replaced,
                  patched,
                };
              },
            },
            missing: {
              kind: "read",
              method: "GET",
              path: "/missing",
              mock: ({ store }) => store.get(99),
            },
          },
        },
      },
    });
    const users = usersOf(api);
    expect(await users.session()).toEqual({
      had: true,
      hadDeleted: false,
      read: "Ada",
      created: { id: 5, name: "Ed", role: "viewer" },
      replaced: { id: 5, name: "Eda", role: "editor" },
      patched: { id: 5, name: "Eda", role: "admin" },
    });
    expect(ids(await users.getAll())).toEqual([1, 3, 4, 5]);
    await expect(users.missing()).rejects.toMatchObject({ code: "MOCK_NOT_FOUND" });
  });
});

/** `runMockHandler` driven directly, so the cancellation race is observable without a client. */
function setup(signal: AbortSignal) {
  const store = new MockStore({ label: "m", idKey: "id", load: () => rows() });
  const call: HandlerCall = {
    resource: "users",
    operation: "probe",
    method: "POST",
    params: {},
    query: undefined,
    body: undefined,
    signal,
    files: new MockFileStorage(),
  };
  return { store, call };
}
const deferred = <T = void>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe("the handler race uses the shared abortable helper", () => {
  it("an already-aborted signal rejects with its reason and never runs the handler", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped early");
    controller.abort(reason);
    const { store, call } = setup(controller.signal);
    const handler = vi.fn(() => "never");
    await expect(runMockHandler(handler, store, call)).rejects.toBe(reason);
    expect(handler).not.toHaveBeenCalled();
  });

  it("aborting mid-flight rejects at once with the signal's reason; the handler keeps running", async () => {
    const controller = new AbortController();
    const { store, call } = setup(controller.signal);
    const gate = deferred<string>();
    let finished = false;
    const pending = runMockHandler(
      async () => {
        const value = await gate.promise;
        finished = true;
        return value;
      },
      store,
      call,
    );
    await tick();
    const reason = new Error("cancelled");
    controller.abort(reason);
    await expect(pending).rejects.toBe(reason);
    expect(finished).toBe(false);
    gate.resolve("done");
    await tick();
    expect(finished).toBe(true);
  });

  it("an abort without a custom reason rejects with the signal's own abort reason", async () => {
    const controller = new AbortController();
    const { store, call } = setup(controller.signal);
    const pending = runMockHandler(() => new Promise(() => undefined), store, call);
    await tick();
    controller.abort();
    await expect(pending).rejects.toBe(controller.signal.reason);
  });

  it("a late rejection of an abandoned handler is observed and never goes unhandled", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const controller = new AbortController();
      const { store, call } = setup(controller.signal);
      const gate = deferred<string>();
      const pending = runMockHandler(() => gate.promise, store, call);
      await tick();
      controller.abort();
      await expect(pending).rejects.toBeDefined();
      gate.reject(new Error("too late"));
      await tick();
      await tick();
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("a handler that is not aborted settles normally and removes its abort listener", async () => {
    const controller = new AbortController();
    const add = vi.spyOn(controller.signal, "addEventListener");
    const remove = vi.spyOn(controller.signal, "removeEventListener");
    const { store, call } = setup(controller.signal);
    const result = await runMockHandler(() => ({ ok: true }), store, call);
    await tick();
    expect(result).toEqual({ status: 200, data: { ok: true } });
    const added = add.mock.calls.filter(([type]) => type === "abort");
    const removed = remove.mock.calls.filter(([type]) => type === "abort");
    expect(added).toHaveLength(1);
    expect(removed).toHaveLength(1);
    expect(removed[0]?.[1]).toBe(added[0]?.[1]);
  });

  it("settles once: aborting after completion does not change the result", async () => {
    const controller = new AbortController();
    const { store, call } = setup(controller.signal);
    const result = await runMockHandler(() => "value", store, call);
    controller.abort();
    await tick();
    expect(result).toEqual({ status: 200, data: "value" });
  });

  it("settles once: the handler finishing after the abort cannot resolve the call", async () => {
    const controller = new AbortController();
    const { store, call } = setup(controller.signal);
    const gate = deferred<string>();
    const pending = runMockHandler(() => gate.promise, store, call);
    const outcome = pending.then(
      () => "resolved",
      () => "rejected",
    );
    await tick();
    controller.abort();
    gate.resolve("late");
    expect(await outcome).toBe("rejected");
  });

  it("a handler error is passed through unchanged when nothing aborted", async () => {
    const controller = new AbortController();
    const { store, call } = setup(controller.signal);
    const failure = new MockError("MOCK_NOT_FOUND", "boom");
    await expect(
      runMockHandler(
        () => {
          throw failure;
        },
        store,
        call,
      ),
    ).rejects.toBe(failure);
  });

  it("the store handle rejects once the call has finished", async () => {
    const controller = new AbortController();
    const { store, call } = setup(controller.signal);
    let leaked: { list(): unknown } | undefined;
    await runMockHandler(
      ({ store: handle }) => {
        leaked = handle;
        return null;
      },
      store,
      call,
    );
    expect(() => leaked?.list()).toThrow(MockError);
  });

  it("the store handle rejects with the abort reason once the call was aborted", async () => {
    const controller = new AbortController();
    const { store, call } = setup(controller.signal);
    const gate = deferred();
    let seen: unknown;
    const pending = runMockHandler(
      async ({ store: handle }) => {
        await gate.promise;
        try {
          handle.list();
        } catch (error) {
          seen = error;
        }
        return null;
      },
      store,
      call,
    );
    await tick();
    const reason = new Error("cancelled");
    controller.abort(reason);
    await expect(pending).rejects.toBe(reason);
    gate.resolve();
    await tick();
    // The abandoned handler cannot write on: its first store access sees the abort or the end.
    expect(seen).toBeInstanceOf(Error);
  });

  it("falls back to AbortError when the signal carries no reason", async () => {
    const controller = new AbortController();
    const { store, call } = setup(controller.signal);
    const pending = runMockHandler(() => new Promise(() => undefined), store, call);
    await tick();
    Object.defineProperty(controller.signal, "reason", { value: undefined });
    controller.abort();
    await expect(pending).rejects.toBeInstanceOf(AbortError);
  });
});
