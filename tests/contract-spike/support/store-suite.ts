// The 13 strict type checks, parameterized by a Store client type `C`. Every check compares against a
// SPELLED-OUT expected type, so a pair of identical-but-wrong (`unknown`/`any`) clients cannot pass vacuously.
import type { OperationKindsOf, PathParams, QueryParams } from "@apixa/core";
import type { Equal, IsAny } from "./equal.js";

export type ExpRole = "admin" | "member" | "guest";
export type ExpUser = {
  id: number;
  email: string;
  name: string;
  nickname?: string;
  deletedAt: string | null;
  role: ExpRole;
};
export type ExpCreateUser = { email: string; name: string; nickname?: string; role: ExpRole };
export type ExpUpdateUser = { email?: string; name?: string; nickname?: string; role?: ExpRole };
export type ExpListQuery = { limit?: number; search?: string };
export type ExpArchiveRequest = { reason: string; notify?: boolean };
export type ExpArchiveResponse = { archivedAt: string; user: ExpUser };
export type ExpProduct = { id: number; name: string; price: number; dims?: [number, number] };
export type ExpCategory = { id: number; name: string; children: ExpCategory[] };

/** Loose structural bound so the suite can index `C`; the checks themselves are strict. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type StoreLike = { users: any; products: any; categories: any };

type Args<F> = F extends (...args: infer A) => unknown ? A : never;
type Res<F> = F extends (...args: never[]) => infer X ? Awaited<X> : never;
type Last<T extends unknown[]> = Required<T> extends [...unknown[], infer L] ? L : never;
type Opts<F> = NonNullable<Last<Args<F>>>;
type QueryOf<F> = Opts<F> extends { query?: unknown } ? Opts<F>["query"] : never;
type ParamsOf<F> = Opts<F> extends { params?: unknown } ? Opts<F>["params"] : never;
type OptionalKeys<T> = { [K in keyof T]-?: object extends Pick<T, K> ? K : never }[keyof T];
type Yes<T> = [T] extends [never] ? false : true;
type StringKeys<T> = Extract<keyof T, string>;
type Child<T> = T extends { children: readonly (infer E)[] } ? E : never;
type At<T, K extends PropertyKey> = K extends keyof T ? T[K] : never;

export type Suite<C extends StoreLike> = {
  // (1) resource inference
  c1_resources: Equal<StringKeys<C>, "users" | "products" | "categories">;
  // (2) operation inference (exact operation sets, kinds)
  c2_users_ops: Equal<
    StringKeys<C["users"]>,
    "getAll" | "getById" | "create" | "update" | "delete" | "archive"
  >;
  c2_products_ops: Equal<StringKeys<C["products"]>, "getAll" | "getById">;
  c2_categories_ops: Equal<StringKeys<C["categories"]>, "getAll" | "getById">;
  c2_kinds: Equal<
    OperationKindsOf<C["users"]>,
    {
      readonly getAll: "read";
      readonly getById: "read";
      readonly create: "write";
      readonly update: "write";
      readonly delete: "write";
      readonly archive: "write";
    }
  >;
  // (3) input types
  c3_create_body: Equal<Args<C["users"]["create"]>[0], ExpCreateUser>;
  c3_update_id: Equal<Args<C["users"]["update"]>[0], number>;
  c3_update_body: Equal<Args<C["users"]["update"]>[1], ExpUpdateUser>;
  c3_getById_id: Equal<Args<C["users"]["getById"]>[0], number>;
  c3_delete_id: Equal<Args<C["users"]["delete"]>[0], number>;
  // (4) output types (builtins)
  c4_getById: Equal<Res<C["users"]["getById"]>, ExpUser>;
  c4_getAll: Equal<Res<C["users"]["getAll"]>, ExpUser[]>;
  c4_create: Equal<Res<C["users"]["create"]>, ExpUser>;
  c4_update: Equal<Res<C["users"]["update"]>, ExpUser>;
  c4_delete: Equal<Res<C["users"]["delete"]>, void>;
  c4_products: Equal<Res<C["products"]["getAll"]>, ExpProduct[]>;
  // (5) path-param inference
  c5_custom_params: Equal<ParamsOf<C["users"]["archive"]>, PathParams & { id: string | number }>;
  c5_builtin_params_optional: Equal<ParamsOf<C["users"]["getById"]>, PathParams | undefined>;
  // (6) query-param inference
  c6_getAll_query: Equal<QueryOf<C["users"]["getAll"]>, ExpListQuery | undefined>;
  c6_untyped_query: Equal<QueryOf<C["products"]["getAll"]>, QueryParams | undefined>;
  // (7) request-body inference
  c7_archive_body: Equal<Args<C["users"]["archive"]>[0], ExpArchiveRequest>;
  // (8) response inference (custom operation)
  c8_archive_response: Equal<Res<C["users"]["archive"]>, ExpArchiveResponse>;
  // (9) optional properties
  c9_create_optional: Equal<OptionalKeys<Args<C["users"]["create"]>[0]>, "nickname">;
  c9_update_optional: Equal<
    OptionalKeys<Args<C["users"]["update"]>[1]>,
    "email" | "name" | "nickname" | "role"
  >;
  c9_entity_optional: Equal<OptionalKeys<Res<C["users"]["getById"]>>, "nickname">;
  c9_archive_optional: Equal<OptionalKeys<Args<C["users"]["archive"]>[0]>, "notify">;
  c9_product_dims: Equal<OptionalKeys<Res<C["products"]["getById"]>>, "dims">;
  // (10) nullable properties
  c10_deletedAt: Equal<At<Res<C["users"]["getById"]>, "deletedAt">, string | null>;
  c10_create_has_no_deletedAt: Equal<
    "deletedAt" extends keyof Args<C["users"]["create"]>[0] ? true : false,
    false
  >;
  // (11) recursive schema refs
  c11_category: Equal<Res<C["categories"]["getById"]>, ExpCategory>;
  c11_depth: Equal<At<Child<Child<Res<C["categories"]["getById"]>>>, "name">, string>;
  c11_not_any: Equal<IsAny<Child<Res<C["categories"]["getById"]>>>, false>;
  // (12) disabled operations (type level; call-site `@ts-expect-error` is in the test file)
  c12_products_no_delete: Equal<"delete" extends keyof C["products"] ? true : false, false>;
  c12_users_no_patch: Equal<"patch" extends keyof C["users"] ? true : false, false>;
  c12_users_no_count: Equal<"count" extends keyof C["users"] ? true : false, false>;
  // (13) builtin / custom compatibility: builtin id is positional, custom path params are `options.params`
  c13_custom_options_required: Equal<Args<C["users"]["archive"]>["length"], 2>;
  c13_builtin_options_optional: Equal<Args<C["users"]["getById"]>["length"], 1 | 2>;
  c13_custom_params_required: Equal<
    Yes<Extract<keyof Opts<C["users"]["archive"]>, "params">>,
    true
  >;
};

/** `AllTrue<Suite<C>>` fails to compile naming the first property whose check is not `true`. */
export type AllTrue<T extends Record<string, true>> = T;
