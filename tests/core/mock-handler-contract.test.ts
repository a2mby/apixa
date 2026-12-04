import { defineApi, SchemaValidationError } from "@apixa/core";
import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { createFakeTransport } from "../helpers/fake-transport.js";

/**
 * Declarative custom operations on a mocked resource: what a `mock` handler receives, what it may
 * return, and that it honours the same contract as the real HTTP operation.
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
const users = (api: unknown) => (api as { users: Ops }).users;

describe("handler results", () => {
  it("a DELETE handler returning null answers 204", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            purge: {
              kind: "write",
              method: "DELETE",
              path: "/purge",
              hasBody: false,
              mock: ({ store }) => {
                store.delete(1);
                return null;
              },
            },
          },
        },
      },
    });
    const response = await users(api).purge({ full: true });
    expect(response.status).toBe(204);
    expect(await users(api).exists(1)).toBe(false);
    expect(await users(api).count()).toBe(3);
  });

  it("a paginated operation paginates the array its handler returns", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            everyone: {
              kind: "read",
              method: "GET",
              path: "/everyone",
              pagination: "page",
              mock: ({ records }) => records,
            },
          },
        },
      },
    });
    const page = await users(api).everyone({ query: { page: 2, pageSize: 2 } });
    expect(page).toMatchObject({ total: 4, page: 2, pageSize: 2 });
    expect(page.data.map((row: Row) => row.id)).toEqual([3, 4]);
  });

  it("a paginated operation never re-paginates a page its handler already built", async () => {
    const built = { data: [{ id: 9 }], total: 99, page: 7, pageSize: 1 };
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            custom: {
              kind: "read",
              method: "GET",
              path: "/custom",
              pagination: "page",
              mock: () => built,
            },
          },
        },
      },
    });
    expect(await users(api).custom({ query: { page: 1, pageSize: 50 } })).toEqual(built);
  });

  it("without schema.response the result is returned as is and typed unknown", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            info: {
              kind: "read",
              method: "GET",
              path: "/info",
              mock: ({ records }) => ({ count: records.length, first: records[0]?.name }),
            },
          },
        },
      },
    });
    const result = await api.users.info();
    expectTypeOf(result).toEqualTypeOf<unknown>();
    expect(result).toEqual({ count: 4, first: "Ada" });
  });

  it("with schema.response a valid result passes and an invalid one is rejected at runtime", async () => {
    const Stats = z.object({ total: z.number() });
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            stats: {
              kind: "read",
              method: "GET",
              path: "/stats",
              schema: { response: Stats },
              mock: ({ records }) => ({ total: records.length }),
            },
            broken: {
              kind: "read",
              method: "GET",
              path: "/broken",
              schema: { response: Stats },
              // `as never`: the compile-time check would reject this, and the runtime must too.
              mock: () => ({ count: 1 }) as never,
            },
          },
        },
      },
    });
    expect(await api.users.stats()).toEqual({ total: 4 });
    await expect(api.users.broken()).rejects.toBeInstanceOf(SchemaValidationError);
  });
});

describe("handler context", () => {
  it("ctx.records is a fresh copy on every access and editing it never edits the store", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            probe: {
              kind: "read",
              method: "GET",
              path: "/probe",
              mock: (ctx) => {
                const first = ctx.records;
                const second = ctx.records;
                first[0]!.name = "CHANGED";
                return {
                  sameArray: first === second,
                  secondName: second[0]?.name,
                  storeName: ctx.store.get(1).name,
                };
              },
            },
          },
        },
      },
    });
    expect(await api.users.probe()).toEqual({
      sameArray: false,
      secondName: "Ada",
      storeName: "Ada",
    });
    expect((await users(api).getById(1)).name).toBe("Ada");
  });

  it("ctx.store.list accepts an array value meaning any of", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            privileged: {
              kind: "read",
              method: "GET",
              path: "/privileged",
              mock: ({ store }) => store.list({ role: ["admin", "editor"] }),
            },
          },
        },
      },
    });
    const found = (await users(api).privileged()) as Row[];
    expect(found.map((row) => row.id)).toEqual([1, 2, 4]);
  });

  it("store writes commit together with the call and roll back when the handler throws", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            renameThenFail: {
              kind: "write",
              method: "POST",
              path: "/rename-fail",
              hasBody: false,
              mock: ({ store }) => {
                store.patch(1, { name: "Zed" });
                store.create({ name: "Ghost", role: "none" });
                throw new Error("boom");
              },
            },
            renameAndKeep: {
              kind: "write",
              method: "POST",
              path: "/rename-keep",
              hasBody: false,
              mock: ({ store }) => store.patch(1, { name: "Kept" }),
            },
          },
        },
      },
    });
    await expect(users(api).renameThenFail()).rejects.toThrow("boom");
    expect((await users(api).getById(1)).name).toBe("Ada");
    expect(await users(api).count()).toBe(4);
    await users(api).renameAndKeep();
    expect((await users(api).getById(1)).name).toBe("Kept");
  });

  it("a store handle kept after the call finished is rejected", async () => {
    let leaked: { get(id: number): unknown } | undefined;
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            leak: {
              kind: "read",
              method: "GET",
              path: "/leak",
              mock: ({ store }) => {
                leaked = store;
                return null;
              },
            },
          },
        },
      },
    });
    await users(api).leak();
    expect(leaked).toBeDefined();
    expect(() => leaked!.get(1)).toThrow(/transaction has finished/);
  });

  it("returning a shared constant never touches the store", async () => {
    const shared = { total: 1 };
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            constant: { kind: "read", method: "GET", path: "/constant", mock: () => shared },
          },
        },
      },
    });
    const result = (await users(api).constant()) as { total: number };
    result.total = 99; // the caller edits what it received
    expect(await users(api).count()).toBe(4);
    expect((await users(api).getById(1)).name).toBe("Ada");
  });
});

describe("one operation contract, two environments", () => {
  /**
   * The same operation definitions, run once against a fake HTTP transport (live resource) and once
   * against the inline mock. The handler is ignored by the live resource.
   */
  function build(mocked: boolean) {
    const sent: string[] = [];
    const api = defineApi({
      baseURL: "https://x.dev",
      transport: createFakeTransport((request) => {
        sent.push(request.url);
        return request.url.endsWith("/stats")
          ? { body: { total: 4 } }
          : { body: { id: 1, name: "New" } };
      }),
      resources: {
        users: {
          path: "/users",
          ...(mocked ? { mock: rows() } : {}),
          operations: {
            stats: {
              kind: "read",
              method: "GET",
              path: "/stats",
              schema: { response: z.object({ total: z.number() }) },
              mock: ({ records }) => ({ total: records.length }),
            },
            rename: {
              kind: "write",
              method: "POST",
              path: "/:id/rename",
              schema: {
                body: z.object({ name: z.string() }),
                response: z.object({ id: z.number(), name: z.string() }),
              },
              mock: ({ store, params, body }) => {
                const row = store.patch(params.id, { name: (body as { name: string }).name });
                return { id: Number(row.id), name: String(row.name) };
              },
            },
          },
        },
      },
    });
    return { api, sent };
  }

  it("returns the same value and type for a read", async () => {
    const live = build(false);
    const mocked = build(true);
    const fromHttp = await live.api.users.stats();
    const fromMock = await mocked.api.users.stats();
    expectTypeOf(fromHttp).toEqualTypeOf<{ total: number }>();
    expect(fromMock).toEqual(fromHttp);
    expect(live.sent).toEqual(["https://x.dev/users/stats"]);
    expect(mocked.sent).toEqual([]);
  });

  it("returns the same value for a write with a validated body and a path parameter", async () => {
    const live = build(false);
    const mocked = build(true);
    const fromHttp = await live.api.users.rename({ name: "New" }, { params: { id: 1 } });
    const fromMock = await mocked.api.users.rename({ name: "New" }, { params: { id: 1 } });
    expect(fromMock).toEqual(fromHttp);
    expect((await users(mocked.api).getById(1)).name).toBe("New");
  });

  it("rejects an invalid body identically, before any handler or request runs", async () => {
    const live = build(false);
    const mocked = build(true);
    const bad = { name: 5 } as never;
    const fromHttp = await live.api.users.rename(bad, { params: { id: 1 } }).catch((e) => e);
    const fromMock = await mocked.api.users.rename(bad, { params: { id: 1 } }).catch((e) => e);
    expect(fromHttp).toBeInstanceOf(Error);
    expect(fromMock.constructor).toBe(fromHttp.constructor);
    expect(live.sent).toEqual([]);
    expect((await users(mocked.api).getById(1)).name).toBe("Ada");
  });
});
