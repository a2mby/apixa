// Can inline `mock` data be added to a GENERATED config with full type checking and no casts?
// Answer (verified by tsc): not for an entity that has both a closed-enum field and a nullable field. The same limit exists
// for the hand-written Zod client, so it is existing Core behavior (`schema.response output is incompatible with the mock
// entity`), not something code generation introduces. Runtime mocking is covered in core-compat.test.ts.
import { defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { storeConfig } from "./generated/store.api.js";
import type { StoreApi } from "./generated/store.api.js";
import { UserSchema } from "./handwritten/store.zod.js";
import type { ZodStoreApi } from "./handwritten/store.zod.js";

const ada = {
  id: 1,
  email: "ada@example.com",
  name: "Ada",
  deletedAt: null,
  role: "admin",
} as const;

describe("typed mock overlay", () => {
  it("is rejected at compile time for the generated config (enum + nullable entity)", () => {
    const build = () =>
      defineApi<StoreApi>()({
        ...storeConfig,
        resources: {
          ...storeConfig.resources,
          // @ts-expect-error schema.response output is incompatible with the mock entity
          users: { ...storeConfig.resources.users, mock: [ada] },
        },
      });
    expect(typeof build).toBe("function");
  });

  it("is rejected the same way for the hand-written Zod client (pre-existing Core behavior)", () => {
    const build = () =>
      defineApi<ZodStoreApi>()({
        baseURL: "https://api.store.test",
        resources: {
          // @ts-expect-error schema.response output is incompatible with the mock entity
          users: { path: "/users", schema: { response: UserSchema }, mock: [ada] },
        },
      });
    expect(typeof build).toBe("function");
  });

  it("works when the overlay is applied untyped, which is what core-compat.test.ts does", () => {
    const api = defineApi<StoreApi>()({
      ...storeConfig,
      resources: {
        ...storeConfig.resources,
        users: { ...storeConfig.resources.users, mock: [ada] },
      },
    } as never) as never as { users: object };
    expect(Object.keys(api.users)).toContain("getAll");
  });
});
