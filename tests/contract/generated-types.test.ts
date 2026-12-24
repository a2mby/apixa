// Gate G-1 against the production generator: the committed output compiles against Core (`pnpm typecheck`), keeps the
// types of a hand-written client, and the checks bite. A failing line here is a type error, not a test failure. The
// packed package and the TypeScript version matrix are covered by `scripts/verify-cli-consumer.mjs`.
import { describe, expect, it } from "vitest";
import type { Equal, Expect, Not } from "../contract-spike/support/equal.js";
import type { AllTrue, Suite } from "../contract-spike/support/store-suite.js";
import type { zodStore } from "../contract-spike/handwritten/store.zod.js";
import { acceptance } from "./generated/acceptance/acceptance.api.js";
import type {
  New_Account,
  S_,
  User_Account,
  _2nd_tier,
} from "./generated/acceptance/acceptance.api.js";
import type { store } from "./generated/store/store.api.js";

/** Compile-time only: the callback is type-checked but never executed. */
const noRun = (_check: () => unknown): void => undefined;

// The 13 spelled-out checks, and strict equality with the hand-written Zod client.
export type StoreChecks = AllTrue<Suite<typeof store>>;
export type StoreIsTheHandWrittenClient = Expect<Equal<typeof store, typeof zodStore>>;
// @ts-expect-error a client of type `any` fails the same checks
export type AnyClientIsRejected = AllTrue<Suite<any>>;

// Mangled names carry the contract's types, spelled out by hand.
type Account = {
  accountId: number;
  name: string;
  tier: "free" | "paid";
  closedAt: string | null;
  nickname?: string;
};
type Accounts = typeof acceptance.user_accounts;
export type AcceptanceChecks = [
  Expect<Equal<User_Account, Account>>,
  Expect<Equal<New_Account, { name: string; tier?: "free" | "paid" }>>,
  Expect<Equal<_2nd_tier, "free" | "paid">>,
  Expect<Equal<S_, { pair: [string, number] }>>,
  Expect<Equal<Awaited<ReturnType<Accounts["getById"]>>, Account>>,
  Expect<Equal<Parameters<Accounts["create"]>[0], New_Account>>,
  Expect<Equal<Parameters<Accounts["class_"]>[0], { before: string }>>,
  Expect<Equal<undefined extends Parameters<Accounts["add_note"]>[0] ? true : false, true>>,
  // lost nullability and lost optionality are both visible
  Expect<Not<Equal<User_Account, Omit<Account, "closedAt"> & { closedAt: string }>>>,
  Expect<Not<Equal<User_Account["closedAt"], string>>>,
];

describe("generated clients keep the types of the contract", () => {
  it("rejects wrong names and wrong values at compile time", () => {
    noRun(() => acceptance.user_accounts.getAll({ query: { status: ["a"], "page-size": 5 } }));
    noRun(() => acceptance.user_accounts.class_({ before: "x" }, { params: { id: 1 } }));
    // @ts-expect-error the generated name is user_accounts
    noRun(() => acceptance["user-accounts"]);
    // @ts-expect-error a wire name is never mangled: the query key is page-size
    noRun(() => acceptance.user_accounts.getAll({ query: { page_size: 5 } }));
    // @ts-expect-error name is required
    noRun(() => acceptance.user_accounts.create({ tier: "free" }));
    // @ts-expect-error tier is a closed enum
    noRun(() => acceptance.user_accounts.create({ name: "Ada", tier: "gold" }));
    // @ts-expect-error update is not an operation of the contract
    noRun(() => acceptance.user_accounts.update(1, {}));
    expect(Object.keys(acceptance)).toEqual(["user_accounts", "v1_things"]);
  });
});
