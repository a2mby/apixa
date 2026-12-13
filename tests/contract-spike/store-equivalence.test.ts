import { defineApi } from "@apixa/core";
import type { ApiRootConfig } from "@apixa/core";
import { describe, expect, it } from "vitest";
import type { Equal, Expect, Not } from "./support/equal.js";
import { store, storeConfig } from "./generated/store.api.js";
import { zodStore } from "./handwritten/store.zod.js";
import { mapStore } from "./handwritten/store.entity-map.js";
import type { AllTrue, ExpUser, Suite } from "./support/store-suite.js";

/** Compile-time only: the callback is type-checked but never executed. */
const noRun = (_check: () => unknown): void => undefined;

type Generated = typeof store;
type ZodClient = typeof zodStore;
type MapClient = typeof mapStore;

// --- 13 checks against SPELLED-OUT expected types, for the generated client and the Zod hand-written client
export type GeneratedChecks = AllTrue<Suite<Generated>>;
export type ZodChecks = AllTrue<Suite<ZodClient>>;

// --- generated === hand-written (Zod), pairwise and whole-client
export type SameClient = Expect<Equal<Generated, ZodClient>>;
export type SameUsers = Expect<Equal<Generated["users"], ZodClient["users"]>>;
export type SameProducts = Expect<Equal<Generated["products"], ZodClient["products"]>>;
export type SameCategories = Expect<Equal<Generated["categories"], ZodClient["categories"]>>;
export type SameMethods = [
  Expect<Equal<Generated["users"]["getAll"], ZodClient["users"]["getAll"]>>,
  Expect<Equal<Generated["users"]["getById"], ZodClient["users"]["getById"]>>,
  Expect<Equal<Generated["users"]["create"], ZodClient["users"]["create"]>>,
  Expect<Equal<Generated["users"]["update"], ZodClient["users"]["update"]>>,
  Expect<Equal<Generated["users"]["delete"], ZodClient["users"]["delete"]>>,
  Expect<Equal<Generated["users"]["archive"], ZodClient["users"]["archive"]>>,
];

// --- generated vs the entity-map-only hand-written client: same entity outputs, the contract is MORE precise
export type MapSameOps = Expect<
  Equal<keyof Generated["users"] & string, keyof MapClient["users"] & string>
>;
export type MapSameEntityOutput = Expect<
  Equal<
    Awaited<ReturnType<Generated["users"]["getById"]>>,
    Awaited<ReturnType<MapClient["users"]["getById"]>>
  >
>;
export type MapCreateBodyDiffers = Expect<
  Not<
    Equal<Parameters<Generated["users"]["create"]>[0], Parameters<MapClient["users"]["create"]>[0]>
  >
>;
export type MapArchiveBodyIsUnknown = Expect<
  Equal<Parameters<MapClient["users"]["archive"]>[0], unknown>
>;
export type MapArchiveResponseIsUnknown = Expect<
  Equal<Awaited<ReturnType<MapClient["users"]["archive"]>>, unknown>
>;
export type MapMethodsDiffer = Expect<
  Not<Equal<Generated["users"]["archive"], MapClient["users"]["archive"]>>
>;

// --- the checker bites: each of these must stay UNEQUAL, so a green suite cannot be vacuous
export type AnyIsRejected = [
  Expect<Not<Equal<any, ExpUser>>>,
  Expect<Not<Equal<ExpUser, any>>>,
  Expect<Not<Equal<unknown, ExpUser>>>,
  Expect<Not<Equal<{ nickname: string }, { nickname?: string }>>>,
  Expect<Not<Equal<{ deletedAt: string }, { deletedAt: string | null }>>>,
  Expect<Not<Equal<{ readonly a: 1 }, { a: 1 }>>>,
];
// @ts-expect-error a whole-client `any` fails the 13-check suite
export type AnyClientIsRejected = AllTrue<Suite<any>>;
const widenedConfig: ApiRootConfig = storeConfig;
const widenedClient = defineApi(widenedConfig);
// @ts-expect-error a widened (non-literal) config loses every inference the suite checks
export type WidenedClientIsRejected = AllTrue<Suite<typeof widenedClient>>;

describe("generated Store client keeps the types of the hand-written client", () => {
  it("accepts valid calls and rejects invalid ones at compile time", () => {
    noRun(() => store.users.getById(1));
    noRun(() => store.users.getAll({ query: { limit: 10, search: "a" } }));
    noRun(() => store.users.create({ email: "a@b.c", name: "A", role: "admin" }));
    noRun(() => store.users.update(1, { nickname: "x" }));
    noRun(() => store.users.archive({ reason: "spam" }, { params: { id: 1 } }));
    noRun(() => store.categories.getById(1));
    // @ts-expect-error id is a number
    noRun(() => store.users.getById("1"));
    // @ts-expect-error limit is a number
    noRun(() => store.users.getAll({ query: { limit: "10" } }));
    // @ts-expect-error role is a closed enum
    noRun(() => store.users.create({ email: "a@b.c", name: "A", role: "root" }));
    // @ts-expect-error deletedAt is not part of the create body
    noRun(() => store.users.create({ email: "a@b.c", name: "A", role: "admin", deletedAt: null }));
    // @ts-expect-error archive needs the :id path param in options.params
    noRun(() => store.users.archive({ reason: "spam" }));
    // @ts-expect-error a custom operation takes the id through options.params, not positionally
    noRun(() => store.users.archive(1, { reason: "spam" }));
    // @ts-expect-error products declares no delete operation
    noRun(() => store.products.delete(1));
    // @ts-expect-error users declares no patch operation (only the declared builtins are enabled)
    noRun(() => store.users.patch(1, {}));
    // @ts-expect-error users declares no count operation
    noRun(() => store.users.count());
    expect(true).toBe(true);
  });

  it("exposes only the operations the contract declares at runtime", () => {
    expect(Object.keys(store.users).sort()).toEqual([
      "archive",
      "create",
      "delete",
      "getAll",
      "getById",
      "update",
    ]);
    expect(Object.keys(store.products).sort()).toEqual(["getAll", "getById"]);
    expect(Object.keys(zodStore.users).sort()).toEqual(Object.keys(store.users).sort());
  });
});
