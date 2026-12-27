// How a contract operation lands on a builtin: what `schema.*` overrides, what only a resource-level
// `schema.response` gives, and what a custom operation gets. Every claim is a strict type assertion.
import { defineApi } from "@apixa/core";
import type { QueryParams } from "@apixa/core";
import { describe, expect, it } from "vitest";
import type { Equal, Expect } from "./support/equal.js";
import { fromJsonSchemaValidator } from "./support/standard-schema-adapter.js";

type User = { id: number; email: string; name: string; deletedAt: string | null };
type CreateUser = { email: string; name: string };
type UpdateUser = { name?: string };
type ListQuery = { limit?: number };
interface State {
  users: User;
}

/** A real adapter over an accept-everything validator: these assertions are about TYPES, not validation. */
const typed = <T>() => fromJsonSchemaValidator((_value: unknown): _value is T => true);
const UserS = typed<User>();
const CreateUserS = typed<CreateUser>();
const UpdateUserS = typed<UpdateUser>();
const ListQueryS = typed<ListQuery>();
const UserListS = typed<User[]>();
const base = { baseURL: "https://x.test" } as const;
type Ret<F> = F extends (...args: never[]) => infer R ? Awaited<R> : never;
type Args<F> = F extends (...args: infer A) => unknown ? A : never;

// Entity map only: the builtin bodies are DERIVED from the entity.
const plain = defineApi<State>()({
  ...base,
  resources: { users: { path: "/users", operations: ["getAll", "create", "update"] } },
});
export type PlainCreateBodyIsDerived = Expect<
  Equal<
    Args<typeof plain.users.create>[0],
    { email: string; name: string; deletedAt: string | null; id?: number }
  >
>;
export type PlainUpdateBodyIsPartialEntity = Expect<
  Equal<Args<typeof plain.users.update>[1], Partial<Omit<User, "id">>>
>;

// (a) schema.body on builtin create/update REPLACES the derived body (no `id?`, no `deletedAt`).
const a = defineApi<State>()({
  ...base,
  resources: {
    users: {
      path: "/users",
      operations: {
        preset: [],
        create: { schema: { body: CreateUserS } },
        update: { schema: { body: UpdateUserS } },
      },
    },
  },
});
export type A_CreateBodyOverridden = Expect<Equal<Args<typeof a.users.create>[0], CreateUser>>;
export type A_UpdateBodyOverridden = Expect<Equal<Args<typeof a.users.update>[1], UpdateUser>>;
export type A_ResultStaysEntity = Expect<Equal<Ret<typeof a.users.create>, User>>;

// (b) a resource-level schema.response alone yields the entity for the entity builtins; getAll is T[].
// (c) ...and it works WITHOUT the defineApi<State>() entity map.
const bc = defineApi({
  ...base,
  resources: {
    users: {
      path: "/users",
      schema: { response: UserS },
      operations: ["getAll", "getById", "create", "update", "delete", "count", "findFirst"],
    },
  },
});
export type B_GetById = Expect<Equal<Ret<typeof bc.users.getById>, User>>;
export type B_GetAll = Expect<Equal<Ret<typeof bc.users.getAll>, User[]>>;
export type B_Create = Expect<Equal<Ret<typeof bc.users.create>, User>>;
export type B_Update = Expect<Equal<Ret<typeof bc.users.update>, User>>;
export type B_FindFirst = Expect<Equal<Ret<typeof bc.users.findFirst>, User | null>>;
export type B_DeleteVoid = Expect<Equal<Ret<typeof bc.users.delete>, void>>;
export type B_CountNumber = Expect<Equal<Ret<typeof bc.users.count>, number>>;
// ...but the request bodies are still entity-derived (the schema is the RESPONSE schema).
export type B_CreateBodyDerived = Expect<
  Equal<
    Args<typeof bc.users.create>[0],
    { email: string; name: string; deletedAt: string | null; id?: number }
  >
>;

// An entity-less resource without any schema stays `unknown`.
const none = defineApi({
  ...base,
  resources: { users: { path: "/users", operations: ["getById"] } },
});
export type NoSchemaIsUnknown = Expect<Equal<Ret<typeof none.users.getById>, unknown>>;

// (d) a CUSTOM operation without a schema: body and result are `unknown`; path params via options.params.
const d = defineApi<State>()({
  ...base,
  resources: {
    users: {
      path: "/users",
      operations: { preset: [], archive: { method: "POST", path: "/:id/archive" } },
    },
  },
});
export type D_Body = Expect<Equal<Args<typeof d.users.archive>[0], unknown>>;
export type D_Result = Expect<Equal<Ret<typeof d.users.archive>, unknown>>;

// (e) schema.query types the builtin getAll `options.query`; without it the query is the generic QueryParams.
const e = defineApi<State>()({
  ...base,
  resources: {
    users: {
      path: "/users",
      operations: { preset: [], getAll: { schema: { query: ListQueryS } } },
    },
  },
});
type Opts<F> = NonNullable<Required<Args<F>> extends [...unknown[], infer L] ? L : never>;
export type E_QueryTyped = Expect<
  Equal<Opts<typeof e.users.getAll>["query"], ListQuery | undefined>
>;
export type E_QueryUntyped = Expect<
  Equal<Opts<typeof plain.users.getAll>["query"], QueryParams | undefined>
>;

// A contract `GET /users -> User[]` on a builtin getAll: the operation-level response schema may be the array...
const list = defineApi<State>()({
  ...base,
  resources: {
    users: {
      path: "/users",
      operations: { preset: [], getAll: { schema: { response: UserListS } } },
    },
  },
});
export type ListArrayResponse = Expect<Equal<Ret<typeof list.users.getAll>, User[]>>;
// ...and with paginationConfig the response schema must describe the WHOLE page (never just the items).

describe("builtin mapping semantics", () => {
  it("is asserted at compile time", () => {
    expect(true).toBe(true);
  });
});
