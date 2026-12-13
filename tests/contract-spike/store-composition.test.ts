// What survives composing the generated config (`as const`) with ordinary user config via spread.
import { createFetchTransport, defineApi } from "@apixa/core";
import type { Transport } from "@apixa/core";
import { describe, expect, it } from "vitest";
import type { Equal, Expect } from "./support/equal.js";
import { store, storeConfig } from "./generated/store.api.js";
import type { StoreApi } from "./generated/store.api.js";

const noRun = (_check: () => unknown): void => undefined;
const transport: Transport = createFetchTransport();
type Base = typeof store;

// 1. extra root options beside the spread (transport, middleware)
const withRoot = defineApi<StoreApi>()({
  ...storeConfig,
  transport,
  middleware: { onRequest: [(request) => request] },
});
export type SpreadRootOptions = Expect<Equal<typeof withRoot, Base>>;

// 2. override a root option after the spread
const otherHost = defineApi<StoreApi>()({ ...storeConfig, baseURL: "https://other.test" });
export type SpreadOverrideBaseUrl = Expect<Equal<typeof otherHost, Base>>;

// 3. shallow resource override that only adds options
const withHeaders = defineApi<StoreApi>()({
  ...storeConfig,
  resources: {
    ...storeConfig.resources,
    users: { ...storeConfig.resources.users, headers: { "x-tenant": "a" } },
  },
});
export type SpreadResourceOptions = Expect<Equal<typeof withHeaders, Base>>;

// 4. disable a generated operation by overriding the operations bag
const noDelete = defineApi<StoreApi>()({
  ...storeConfig,
  resources: {
    ...storeConfig.resources,
    users: {
      ...storeConfig.resources.users,
      operations: { ...storeConfig.resources.users.operations, delete: false },
    },
  },
});
export type DisabledKeys = Expect<
  Equal<
    Extract<keyof typeof noDelete.users, string>,
    "getAll" | "getById" | "create" | "update" | "archive"
  >
>;
export type DisabledKeepsOthers = Expect<
  Equal<typeof noDelete.users.archive, Base["users"]["archive"]>
>;

// 5. add a hand-written custom operation to a generated resource
const withPing = defineApi<StoreApi>()({
  ...storeConfig,
  resources: {
    ...storeConfig.resources,
    users: {
      ...storeConfig.resources.users,
      operations: {
        ...storeConfig.resources.users.operations,
        ping: { method: "GET", path: "/ping" },
      },
    },
  },
});
export type AddedOpIsUntyped = Expect<
  Equal<Awaited<ReturnType<typeof withPing.users.ping>>, unknown>
>;
export type AddedOpKeepsGenerated = Expect<
  Equal<typeof withPing.users.archive, Base["users"]["archive"]>
>;

// 6. add an unrelated resource
const withTags = defineApi<StoreApi>()({
  ...storeConfig,
  resources: { ...storeConfig.resources, tags: { path: "/tags" } },
});
export type ExtraResourceKeepsUsers = Expect<Equal<typeof withTags.users, Base["users"]>>;
export type ExtraResourceIsUnknown = Expect<
  Equal<Awaited<ReturnType<typeof withTags.tags.getById>>, unknown>
>;

// 7. uncurried defineApi (no entity map): the resource response schemas carry the entities
const noMap = defineApi({ ...storeConfig });
export type NoEntityMapSameClient = Expect<Equal<typeof noMap, Base>>;

// 8. pre-merged variable and a generic helper keep the literal types
const merged = { ...storeConfig, transport };
const viaVariable = defineApi<StoreApi>()(merged);
export type SpreadViaVariable = Expect<Equal<typeof viaVariable, Base>>;
const withTransport = <T extends object>(config: T) => ({ ...config, transport });
const viaHelper = defineApi<StoreApi>()(withTransport(storeConfig));
export type SpreadViaGenericHelper = Expect<Equal<typeof viaHelper, Base>>;

// 9. replacing a whole generated resource drops its contract operations; only the entity map is left
const replaced = defineApi<StoreApi>()({
  ...storeConfig,
  resources: { ...storeConfig.resources, users: { path: "/users" } },
});
export type ReplacedHasNoArchive = Expect<
  Equal<"archive" extends keyof typeof replaced.users ? true : false, false>
>;

describe("generated config composes with ordinary config", () => {
  it("keeps the client type through the supported spread patterns", () => {
    noRun(() => noDelete.users.getById(1));
    // @ts-expect-error delete was disabled by the override
    noRun(() => noDelete.users.delete(1));
    // @ts-expect-error the replaced resource lost the generated archive operation
    noRun(() => replaced.users.archive({ reason: "x" }, { params: { id: 1 } }));
    expect(Object.keys(noDelete.users).sort()).toEqual([
      "archive",
      "create",
      "getAll",
      "getById",
      "update",
    ]);
    expect(Object.keys(withPing.users)).toContain("ping");
  });
});
