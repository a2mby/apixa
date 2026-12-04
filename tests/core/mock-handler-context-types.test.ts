import { defineApi, defineApis } from "@apixa/core";
import { describe, expect, expectTypeOf, it } from "vitest";

/**
 * Compile-time contract of what a custom operation's `mock` handler receives (`typecheck` is what
 * runs these). The context is typed from the resource's mock records and the operation's path;
 * nothing here widens it to `any`. The result-side checks live in `mock-handler-types.test.ts`.
 */
const base = { baseURL: "https://x.dev" } as const;
const rows = () => [
  { id: 1, name: "Ada", role: "admin" },
  { id: 2, name: "Bob", role: "editor" },
];
type Entry = { id: number; name: string; role: string };

describe("the handler context is typed from the resource and the operation", () => {
  it("types records and store from the mock records, and params from the path", () => {
    const check = () => {
      defineApi({
        ...base,
        resources: {
          users: {
            path: "/users",
            mock: rows(),
            operations: {
              rename: {
                kind: "write",
                method: "PATCH",
                path: "/:id/rename",
                mock: ({
                  params,
                  records,
                  store,
                  query,
                  body,
                  signal,
                  files,
                  resource,
                  operation,
                }) => {
                  expectTypeOf(params).toEqualTypeOf<{ id: string | number }>();
                  expectTypeOf(records).toEqualTypeOf<readonly Entry[]>();
                  expectTypeOf(store.get(1)).toEqualTypeOf<Entry>();
                  expectTypeOf(store.list()).toEqualTypeOf<Entry[]>();
                  expectTypeOf(store.exists(1)).toEqualTypeOf<boolean>();
                  expectTypeOf(query).toEqualTypeOf<Record<string, unknown>>();
                  expectTypeOf(body).toBeUnknown();
                  expectTypeOf(signal).toEqualTypeOf<AbortSignal>();
                  expectTypeOf(files.has).toBeFunction();
                  expectTypeOf(resource).toBeString();
                  expectTypeOf(operation).toBeString();
                  return store.patch(params.id, { name: "Renamed" });
                },
              },
            },
          },
        },
      });
    };
    expect(check).toBeTypeOf("function");
  });

  it("types the context the same way through defineApis", () => {
    const check = () => {
      defineApis({
        one: {
          ...base,
          resources: {
            users: {
              path: "/users",
              mock: rows(),
              operations: {
                rename: {
                  kind: "write",
                  method: "PATCH",
                  path: "/:id/rename",
                  mock: ({ params, records, store }) => {
                    expectTypeOf(params).toEqualTypeOf<{ id: string | number }>();
                    expectTypeOf(records).toEqualTypeOf<readonly Entry[]>();
                    return store.patch(params.id, { name: "Renamed" });
                  },
                },
              },
            },
          },
        },
      });
    };
    expect(check).toBeTypeOf("function");
  });

  it("rejects store calls the records do not allow", () => {
    const check = () => {
      defineApi({
        ...base,
        resources: {
          users: {
            path: "/users",
            mock: rows(),
            operations: {
              misuse: {
                kind: "write",
                method: "POST",
                path: "/misuse",
                mock: ({ store }) => {
                  // @ts-expect-error `nope` is not a field of the records
                  store.create({ nope: 1 });
                  // @ts-expect-error `name` holds a string
                  store.patch(1, { name: 1 });
                  // @ts-expect-error `role` holds a string
                  store.update(1, { role: 2 });
                  // @ts-expect-error an id is a string or a number
                  store.get({});
                  // @ts-expect-error `delete` needs an id
                  store.delete();
                  return null;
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

describe("`mock` belongs to custom declarative operations only", () => {
  it("rejects it on a builtin operation and on a { kind, run } function operation", () => {
    const check = () => {
      defineApi({
        ...base,
        resources: {
          users: {
            path: "/users",
            mock: rows(),
            operations: {
              // @ts-expect-error builtins are simulated by Core; `mock` is for custom operations
              getAll: { mock: () => [] },
              // @ts-expect-error a function operation runs its own code and takes no `mock` handler
              tally: { kind: "read", run: async () => 1, mock: () => 1 },
            },
          },
        },
      });
    };
    expect(check).toBeTypeOf("function");
  });

  it("still accepts a declarative custom operation with a handler beside a function operation", () => {
    const check = () => {
      const api = defineApi({
        ...base,
        resources: {
          users: {
            path: "/users",
            mock: rows(),
            operations: {
              admins: {
                kind: "read",
                method: "GET",
                path: "/admins",
                mock: ({ store }) => store.list({ role: "admin" }),
              },
              tally: { kind: "read", run: async (_ctx, extra: number) => extra + 1 },
            },
          },
        },
      });
      expectTypeOf(api.users.tally).toEqualTypeOf<(extra: number) => Promise<number>>();
    };
    expect(check).toBeTypeOf("function");
  });
});
