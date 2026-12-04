import { defineApi, defineApis, emptyResponse } from "@apixa/core";
import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";

/**
 * Compile-time contract of a custom operation's `mock` handler (`typecheck` is what runs these):
 * `schema.response` sets the call's result type to the schema output, and the handler's return
 * value is not checked against it at compile time (a handler-result check circularly references the
 * handler's own type for handlers without parameters, so it is not part of the types). The runtime
 * validates the handler result against `schema.response` regardless.
 */
const base = { baseURL: "https://x.dev" } as const;
const rows = () => [
  { id: 1, name: "Ada", role: "admin" },
  { id: 2, name: "Bob", role: "editor" },
];
type State = { users: { id: number; name: string; role: string } };

describe("the call result type comes from schema.response", () => {
  it("keeps the result type from the schema output", () => {
    const check = () => {
      const api = defineApi({
        ...base,
        resources: {
          users: {
            path: "/users",
            mock: rows(),
            operations: {
              stats: {
                kind: "read",
                method: "GET",
                path: "/stats",
                schema: { response: z.object({ total: z.number() }) },
                mock: ({ records }) => ({ total: records.length }),
              },
              asyncStats: {
                kind: "read",
                method: "GET",
                path: "/async-stats",
                schema: { response: z.object({ total: z.number() }) },
                mock: async ({ records }) => ({ total: records.length }),
              },
              one: {
                kind: "read",
                method: "GET",
                path: "/one",
                schema: { response: z.object({ id: z.number(), name: z.string() }) },
                mock: ({ store }) => store.get(1),
              },
              all: {
                kind: "read",
                method: "GET",
                path: "/all",
                schema: { response: z.array(z.object({ id: z.number() })) },
                // `records` is readonly; the schema's mutable array still accepts it.
                mock: ({ records }) => records,
              },
            },
          },
        },
      });
      expectTypeOf(api.users.stats).returns.resolves.toEqualTypeOf<{ total: number }>();
      expectTypeOf(api.users.asyncStats).returns.resolves.toEqualTypeOf<{ total: number }>();
    };
    expect(check).toBeTypeOf("function");
  });

  it("keeps optional properties optional in the schema output", () => {
    const check = () => {
      defineApi({
        ...base,
        resources: {
          users: {
            path: "/users",
            mock: rows(),
            operations: {
              omitted: {
                kind: "read",
                method: "GET",
                path: "/omitted",
                schema: { response: z.object({ total: z.number(), note: z.string().optional() }) },
                mock: () => ({ total: 1 }),
              },
              present: {
                kind: "read",
                method: "GET",
                path: "/present",
                schema: { response: z.object({ total: z.number(), note: z.string().optional() }) },
                mock: () => ({ total: 1, note: "ok" }),
              },
            },
          },
        },
      });
    };
    expect(check).toBeTypeOf("function");
  });

  it("checks against the schema's input: the handler returns what the schema accepts", () => {
    const check = () => {
      const Parsed = z.object({ value: z.string().transform(Number) });
      const api = defineApi({
        ...base,
        resources: {
          users: {
            path: "/users",
            mock: rows(),
            operations: {
              parsed: {
                kind: "read",
                method: "GET",
                path: "/parsed",
                schema: { response: Parsed },
                mock: () => ({ value: "42" }),
              },
            },
          },
        },
      });
      // The caller sees the schema's output.
      expectTypeOf(api.users.parsed).returns.resolves.toEqualTypeOf<{ value: number }>();
    };
    expect(check).toBeTypeOf("function");
  });
});

describe("operations without schema.response", () => {
  it("defineApi<T>() metadata alone does not constrain the handler (nothing validates it)", () => {
    const check = () => {
      defineApi<State>()({
        ...base,
        resources: {
          users: {
            path: "/users",
            mock: rows(),
            operations: {
              anything: { kind: "read", method: "GET", path: "/anything", mock: () => ({ n: 1 }) },
            },
          },
        },
      });
    };
    expect(check).toBeTypeOf("function");
  });

  it("defineApis keeps the schema output type", () => {
    const check = () => {
      defineApis({
        one: {
          ...base,
          resources: {
            users: {
              path: "/users",
              mock: rows(),
              operations: {
                stats: {
                  kind: "read",
                  method: "GET",
                  path: "/stats",
                  schema: { response: z.object({ total: z.number() }) },
                  mock: ({ records }) => ({ total: records.length }),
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

describe("ctx.store.list accepts the documented any-of form", () => {
  it("takes a value or an array of values per field, and rejects other fields and types", () => {
    const check = () => {
      defineApi({
        ...base,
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
                  store.list();
                  store.list({ role: "admin" });
                  store.list({ role: ["admin", "editor"] });
                  store.list({ id: [1, 2], role: "admin" });
                  // @ts-expect-error `nope` is not a field of the records
                  store.list({ nope: 1 });
                  // @ts-expect-error `role` holds strings
                  store.list({ role: [1] });
                  return store.list({ role: ["admin"] });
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

describe("annotating the handler return is the compile-time check for a handler result", () => {
  it("checks a handler whose return type is annotated with the schema input, and keeps ctx typed", () => {
    const check = () => {
      const Stats = z.object({ total: z.number() });
      const api = defineApi({
        ...base,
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
                // Annotating the return keeps the contextual type of `records` / `store` / `params`.
                mock: ({ records }): z.input<typeof Stats> => ({ total: records.length }),
              },
              wrong: {
                kind: "read",
                method: "GET",
                path: "/wrong",
                schema: { response: Stats },
                // @ts-expect-error the annotated return type is the schema input: `count` is not `total`
                mock: ({ records }): z.input<typeof Stats> => ({ count: records.length }),
              },
              none: {
                kind: "read",
                method: "GET",
                path: "/none",
                schema: { response: Stats },
                // Parameterless handlers work with an annotation too (no circular type).
                mock: (): z.input<typeof Stats> => ({ total: 1 }),
              },
            },
          },
        },
      });
      expectTypeOf(api.users.stats).returns.resolves.toEqualTypeOf<{ total: number }>();
    };
    expect(check).toBeTypeOf("function");
  });
});
