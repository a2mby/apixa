// Compile-time half of the round-trip gate (checked by `pnpm typecheck`): the client generated from the exported contract
// has the same call and result types as the client the contract was exported from.
import type { createOriginal } from "./original.js";
import type { users } from "../generated/roundtrip/users.api.js";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const assert = <_T extends true>() => {};

type Original = ReturnType<typeof createOriginal>;
type Imported = typeof users;

type Result<F> = F extends (...args: never[]) => infer R ? Awaited<R> : never;
type Params<F> = F extends (...args: infer P) => unknown ? P : never;

assert<Equal<Result<Original["users"]["getById"]>, Result<Imported["users"]["getById"]>>>();
assert<Equal<Result<Original["users"]["getAll"]>, Result<Imported["users"]["getAll"]>>>();
assert<Equal<Result<Original["users"]["create"]>, Result<Imported["users"]["create"]>>>();
assert<Equal<Result<Original["users"]["search"]>, Result<Imported["users"]["search"]>>>();
assert<Equal<Params<Original["users"]["create"]>[0], Params<Imported["users"]["create"]>[0]>>();
assert<
  Equal<
    NonNullable<Params<Original["users"]["search"]>[0]>["query"],
    NonNullable<Params<Imported["users"]["search"]>[0]>["query"]
  >
>();

// negative controls: the checks above are not vacuous
// @ts-expect-error a different result type is not equal
assert<Equal<Result<Original["users"]["getById"]>, Result<Imported["users"]["getAll"]>>>();
// @ts-expect-error a lost required field is not equal
assert<Equal<Params<Original["users"]["create"]>[0], { name?: string }>>();

export {};
