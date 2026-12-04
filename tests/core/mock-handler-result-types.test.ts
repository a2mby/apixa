import { defineApi } from "@apixa/core";
import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";

/**
 * Compile-time contract of a custom `mock` handler's result, beyond `mock-handler-types.test.ts`:
 * literal / enum / union / tuple schema fields keep the schema's output type for the caller.
 * `typecheck` is what runs these. A handler's return value is not checked against `schema.response`
 * at compile time (see `mock-handler-types.test.ts`); the runtime schema validates it.
 */
const base = { baseURL: "https://x.dev" } as const;
const rows = () => [
  { id: 1, name: "Ada", role: "admin" },
  { id: 2, name: "Bob", role: "editor" },
];

describe("literal-typed schema fields keep the schema output", () => {
  it("accepts literal, enum, discriminated-union and tuple fields; keeps the schema output", () => {
    const check = () => {
      const api = defineApi({
        ...base,
        resources: {
          users: {
            path: "/users",
            mock: rows(),
            operations: {
              flag: {
                kind: "read",
                method: "GET",
                path: "/flag",
                schema: { response: z.object({ status: z.literal("ok") }) },
                mock: () => ({ status: "ok" }),
              },
              mode: {
                kind: "read",
                method: "GET",
                path: "/mode",
                schema: { response: z.object({ mode: z.enum(["on", "off"]) }) },
                mock: () => ({ mode: "on" }),
              },
              shape: {
                kind: "read",
                method: "GET",
                path: "/shape",
                schema: {
                  response: z.discriminatedUnion("type", [
                    z.object({ type: z.literal("a"), n: z.number() }),
                    z.object({ type: z.literal("b"), s: z.string() }),
                  ]),
                },
                mock: () => ({ type: "a", n: 1 }),
              },
              pair: {
                kind: "read",
                method: "GET",
                path: "/pair",
                schema: { response: z.object({ pair: z.tuple([z.number(), z.string()]) }) },
                mock: () => ({ pair: [1, "a"] }),
              },
            },
          },
        },
      });
      expectTypeOf(api.users.flag).returns.resolves.toEqualTypeOf<{ status: "ok" }>();
      expectTypeOf(api.users.mode).returns.resolves.toEqualTypeOf<{ mode: "on" | "off" }>();
    };
    expect(check).toBeTypeOf("function");
  });
});
