import {
  defineApi,
  defineApis,
  resetMock,
  type ApiResponse,
  type CursorResult,
  type OffsetResult,
  type OperationFnContext,
  type PageResult,
} from "@apixa/core";
import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";

/**
 * Canonical public-contract test of inline mocking. Compile-time only: `defineApi` / `defineApis`
 * values are built so their types can be compared, and `hold` never calls them. Every scenario
 * builds the same resource live and with `mock`, then compares each client method.
 *
 * With an entity already fixed by `defineApi<T>()` or `schema.response`, `mock: rows` does not
 * change operation names, arguments, optionality, or results. Without that entity, the rows
 * become it. `mock: { idKey }` can still change which field is the identity argument.
 */
const base = { baseURL: "https://x.dev" } as const;
const hold = (_check: () => unknown): void => undefined;

type Row = { id: number; name: string; role: string };
const rows = (): Row[] => [
  { id: 1, name: "Ada", role: "admin" },
  { id: 2, name: "Bob", role: "editor" },
];

type Builtins =
  | "getAll"
  | "getById"
  | "getBy"
  | "findFirst"
  | "getMany"
  | "count"
  | "exists"
  | "create"
  | "update"
  | "patch"
  | "delete"
  | "createMany"
  | "deleteMany";

/** Exact type identity (the operator `toEqualTypeOf` relies on). */
type Identical<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
/**
 * Generic signatures (`getBy`) are never exactly identical across two configs: their type-parameter
 * constraints are distinct alias instantiations, yet they accept the same calls. So a method
 * conforms when the two accept each other and take identical arguments and resolve to identical
 * results.
 */
type Equivalent<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type ArgsOf<F> = F extends (...args: infer A) => unknown ? A : never;
type ResultOf<F> = F extends (...args: never[]) => infer R ? Awaited<R> : never;
type Conforms<A, B> = [
  Equivalent<A, B>,
  Identical<ArgsOf<A>, ArgsOf<B>>,
  Identical<ResultOf<A>, ResultOf<B>>,
] extends [true, true, true]
  ? true
  : false;
/** Per-name conformance of two resource clients; a failing name shows up as `false` in the diff. */
type OperationParity<Live, Mocked, Name extends string> = {
  [Key in Name]: Key extends keyof Live
    ? Key extends keyof Mocked
      ? Conforms<Live[Key], Mocked[Key]>
      : false
    : false;
};
type AllTrue<Name extends string> = { [Key in Name]: true };
type PublicNames<T> = Extract<keyof T, string>;

const Stats = z.object({ total: z.number() });
const Label = z.object({ label: z.string() });
const Note = z.object({ note: z.string().optional() });
const Labelled = z.object({ id: z.number(), label: z.string(), note: z.string().optional() });
const Search = z.object({ name: z.string(), role: z.string().optional() });

describe("built-in operations", () => {
  it("keeps names, arguments, results, and optional inputs when mock rows are added", () => {
    const live = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users" } },
    });
    const mocked = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", mock: rows() } },
    });
    type Live = typeof live.users;
    type Mocked = typeof mocked.users;

    expectTypeOf<OperationParity<Live, Mocked, Builtins>>().toEqualTypeOf<AllTrue<Builtins>>();
    expectTypeOf<PublicNames<Mocked>>().toEqualTypeOf<PublicNames<Live>>();

    expectTypeOf(mocked.users.getAll).returns.resolves.toEqualTypeOf<Row[]>();
    expectTypeOf(mocked.users.getById).parameter(0).toEqualTypeOf<number>();
    expectTypeOf(mocked.users.getById).returns.resolves.toEqualTypeOf<Row>();
    expectTypeOf(mocked.users.getBy).parameter(0).toEqualTypeOf<"id" | "name" | "role">();
    expectTypeOf(mocked.users.getBy).returns.resolves.toEqualTypeOf<Row | null>();
    expectTypeOf(mocked.users.findFirst).returns.resolves.toEqualTypeOf<Row | null>();
    // `getBy` is generic: compare an instantiated call, not only its erased signature.
    hold(() => {
      expectTypeOf(mocked.users.getBy("name", "Ada")).toEqualTypeOf(
        live.users.getBy("name", "Ada"),
      );
    });
    expectTypeOf(mocked.users.getMany).parameter(0).toEqualTypeOf<number[]>();
    expectTypeOf(mocked.users.getMany).returns.resolves.toEqualTypeOf<Row[]>();
    expectTypeOf(mocked.users.count).returns.resolves.toEqualTypeOf<number>();
    expectTypeOf(mocked.users.exists).parameter(0).toEqualTypeOf<number>();
    expectTypeOf(mocked.users.exists).returns.resolves.toEqualTypeOf<boolean>();
    expectTypeOf(mocked.users.create)
      .parameter(0)
      .toEqualTypeOf<{ name: string; role: string; id?: number }>();
    expectTypeOf(mocked.users.create).returns.resolves.toEqualTypeOf<Row>();
    expectTypeOf(mocked.users.update).parameter(0).toEqualTypeOf<number>();
    expectTypeOf(mocked.users.update).parameter(1).toEqualTypeOf<Partial<Omit<Row, "id">>>();
    expectTypeOf(mocked.users.update).returns.resolves.toEqualTypeOf<Row>();
    expectTypeOf(mocked.users.patch).parameter(1).toEqualTypeOf<Partial<Omit<Row, "id">>>();
    expectTypeOf(mocked.users.patch).returns.resolves.toEqualTypeOf<Row>();
    expectTypeOf(mocked.users.delete).parameter(0).toEqualTypeOf<number>();
    expectTypeOf(mocked.users.delete).returns.resolves.toEqualTypeOf<void>();

    hold(() => {
      live.users.getAll();
      mocked.users.getAll();
      live.users.getAll({ query: { role: "admin" } });
      mocked.users.getAll({ query: { role: "admin" } });
      live.users.findFirst({ query: { name: "Ada" } });
      mocked.users.findFirst({ query: { name: "Ada" } });
      live.users.create({ name: "Cy", role: "viewer" });
      mocked.users.create({ name: "Cy", role: "viewer", id: 3 });
      live.users.update(1, {});
      mocked.users.patch(1, { role: "admin" });
      live.users.delete(1);
      mocked.users.count();
      live.users.exists(1);
      mocked.users.getMany([1, 2]);
      live.users.getBy("role", "admin");
      mocked.users.getBy("id", 1);
    });
    hold(async () => {
      expectTypeOf(await live.users.getById(1, { full: true })).toEqualTypeOf<ApiResponse<Row>>();
      expectTypeOf(await mocked.users.getById(1, { full: true })).toEqualTypeOf<ApiResponse<Row>>();
      expectTypeOf(await live.users.getAll({ full: true })).toEqualTypeOf<ApiResponse<Row[]>>();
      expectTypeOf(await mocked.users.getAll({ full: true })).toEqualTypeOf<ApiResponse<Row[]>>();
    });
  });

  it("keeps page, cursor, and offset contracts, including a paginated getMany", () => {
    const livePage = defineApi<{ users: Row }>()({
      ...base,
      resources: {
        users: {
          path: "/users",
          paginationConfig: "page",
          operations: { getMany: { pagination: "page" } },
        },
      },
    });
    const mockedPage = defineApi<{ users: Row }>()({
      ...base,
      resources: {
        users: {
          path: "/users",
          paginationConfig: "page",
          mock: rows(),
          operations: { getMany: { pagination: "page" } },
        },
      },
    });
    expectTypeOf<
      OperationParity<typeof livePage.users, typeof mockedPage.users, Builtins>
    >().toEqualTypeOf<AllTrue<Builtins>>();
    expectTypeOf(mockedPage.users.getAll).returns.resolves.toEqualTypeOf<PageResult<Row>>();
    expectTypeOf(mockedPage.users.getMany).returns.resolves.toEqualTypeOf<PageResult<Row>>();

    const liveCursor = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", paginationConfig: "cursor" } },
    });
    const mockedCursor = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", paginationConfig: "cursor", mock: rows() } },
    });
    expectTypeOf<
      OperationParity<typeof liveCursor.users, typeof mockedCursor.users, "getAll">
    >().toEqualTypeOf<{ getAll: true }>();
    expectTypeOf(mockedCursor.users.getAll).returns.resolves.toEqualTypeOf<CursorResult<Row>>();

    const liveOffset = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", paginationConfig: "offset" } },
    });
    const mockedOffset = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", paginationConfig: "offset", mock: rows() } },
    });
    expectTypeOf<
      OperationParity<typeof liveOffset.users, typeof mockedOffset.users, "getAll">
    >().toEqualTypeOf<{ getAll: true }>();
    expectTypeOf(mockedOffset.users.getAll).returns.resolves.toEqualTypeOf<OffsetResult<Row>>();

    hold(() => {
      livePage.users.getAll({ query: { page: 2, pageSize: 10 } });
      mockedPage.users.getAll({ pagination: { page: 2, pageSize: 10 } });
      liveCursor.users.getAll({ query: { cursor: "2", pageSize: 10 } });
      mockedOffset.users.getAll({ query: { offset: 0, pageSize: 10 } });
      mockedPage.users.getMany([1], { query: { page: 1 } });
    });
  });

  it("keeps an extra path parameter required", () => {
    const live = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/orgs/:orgId/users" } },
    });
    const mocked = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/orgs/:orgId/users", mock: rows() } },
    });
    expectTypeOf<
      OperationParity<typeof live.users, typeof mocked.users, "getById" | "exists" | "getMany">
    >().toEqualTypeOf<AllTrue<"getById" | "exists" | "getMany">>();
    hold(() => {
      live.users.getById(1, { params: { orgId: "acme" } });
      mocked.users.getById(1, { params: { orgId: "acme" } });
      // @ts-expect-error orgId is required
      live.users.getById(1);
      // @ts-expect-error orgId is required
      mocked.users.getById(1);
    });
  });

  it("lets a resource response schema decide the entity in both modes", () => {
    const User = z.object({ id: z.number(), name: z.string(), role: z.string() });
    const live = defineApi({
      ...base,
      resources: { users: { path: "/users", schema: { response: User } } },
    });
    const mocked = defineApi({
      ...base,
      resources: { users: { path: "/users", schema: { response: User }, mock: rows() } },
    });
    expectTypeOf<OperationParity<typeof live.users, typeof mocked.users, Builtins>>().toEqualTypeOf<
      AllTrue<Builtins>
    >();
    expectTypeOf(mocked.users.getById).returns.resolves.toEqualTypeOf<Row>();
    expectTypeOf(mocked.users.getAll).returns.resolves.toEqualTypeOf<Row[]>();
  });

  it("applies response key transforms to the entity identically", () => {
    type Snake = { user_id: number; full_name: string };
    const snake = (): Snake[] => [{ user_id: 1, full_name: "Ada" }];
    const live = defineApi<{ users: Snake }>()({
      ...base,
      transforms: { response: { keys: "camelCase" } },
      resources: { users: { path: "/users", idKey: "user_id" } },
    });
    const mocked = defineApi<{ users: Snake }>()({
      ...base,
      transforms: { response: { keys: "camelCase" } },
      resources: { users: { path: "/users", idKey: "user_id", mock: snake() } },
    });
    expectTypeOf<OperationParity<typeof live.users, typeof mocked.users, Builtins>>().toEqualTypeOf<
      AllTrue<Builtins>
    >();
    expectTypeOf(mocked.users.getAll).returns.resolves.toEqualTypeOf<
      { userId: number; fullName: string }[]
    >();
  });

  it("removes the same builtins in both modes when operations are selected", () => {
    const live = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", operations: "read" } },
    });
    const mocked = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", operations: "read", mock: rows() } },
    });
    expectTypeOf<PublicNames<typeof mocked.users>>().toEqualTypeOf<
      PublicNames<typeof live.users>
    >();
    // Writes stay absent on a mocked read-only resource.
    expectTypeOf(mocked.users).not.toHaveProperty("create");

    const liveOff = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", operations: { getById: false } } },
    });
    const mockedOff = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", operations: { getById: false }, mock: rows() } },
    });
    expectTypeOf<PublicNames<typeof mockedOff.users>>().toEqualTypeOf<
      PublicNames<typeof liveOff.users>
    >();
    expectTypeOf(mockedOff.users).not.toHaveProperty("getById");
  });

  it("keeps a builtin-name override's contract", () => {
    const live = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", operations: { getById: { path: "/lookup/:id" } } } },
    });
    const mocked = defineApi<{ users: Row }>()({
      ...base,
      resources: {
        users: { path: "/users", mock: rows(), operations: { getById: { path: "/lookup/:id" } } },
      },
    });
    expectTypeOf<OperationParity<typeof live.users, typeof mocked.users, Builtins>>().toEqualTypeOf<
      AllTrue<Builtins>
    >();
  });
});

describe("custom operations", () => {
  it("keeps declarative names, schema inputs, and schema outputs", () => {
    const live = defineApi<{ users: Row }>()({
      ...base,
      resources: {
        users: {
          path: "/users",
          operations: {
            stats: { method: "GET", path: "/stats", schema: { response: Stats } },
            label: {
              method: "POST",
              path: "/:id/label",
              schema: { body: Label, query: Note, response: Labelled },
            },
            search: { method: "GET", path: "/search", schema: { query: Search } },
            ping: { method: "GET", path: "/ping" },
          },
        },
      },
    });
    const mocked = defineApi<{ users: Row }>()({
      ...base,
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            stats: {
              method: "GET",
              path: "/stats",
              schema: { response: Stats },
              mock: () => ({ total: 1 }),
            },
            label: {
              method: "POST",
              path: "/:id/label",
              schema: { body: Label, query: Note, response: Labelled },
              mock: () => ({ id: 1, label: "vip", note: "ok" }),
            },
            search: { method: "GET", path: "/search", schema: { query: Search } },
            ping: { method: "GET", path: "/ping", mock: () => ({ ok: true }) },
          },
        },
      },
    });
    type Names = "stats" | "label" | "search" | "ping";
    expectTypeOf<OperationParity<typeof live.users, typeof mocked.users, Names>>().toEqualTypeOf<
      AllTrue<Names>
    >();
    expectTypeOf<OperationParity<typeof live.users, typeof mocked.users, Builtins>>().toEqualTypeOf<
      AllTrue<Builtins>
    >();
    expectTypeOf<PublicNames<typeof mocked.users>>().toEqualTypeOf<
      PublicNames<typeof live.users>
    >();

    expectTypeOf(mocked.users.stats).returns.resolves.toEqualTypeOf<{ total: number }>();
    expectTypeOf(mocked.users.label).parameter(0).toEqualTypeOf<z.input<typeof Label>>();
    expectTypeOf(mocked.users.label).returns.resolves.toEqualTypeOf<z.output<typeof Labelled>>();
    expectTypeOf(mocked.users.search).returns.resolves.toEqualTypeOf<unknown>();
    expectTypeOf(mocked.users.ping).returns.resolves.toEqualTypeOf<unknown>();

    hold(() => {
      live.users.stats();
      mocked.users.stats();
      live.users.label({ label: "vip" }, { params: { id: 1 } });
      mocked.users.label({ label: "vip" }, { params: { id: 1 }, query: { note: "ok" } });
      live.users.search();
      mocked.users.search({ query: { name: "Ada" } });
      live.users.search({ query: { name: "Ada", role: "admin" } });
      mocked.users.ping();
    });
  });

  it("keeps a function operation's own parameters and result", () => {
    const archive = {
      kind: "read" as const,
      run: async (_ctx: OperationFnContext, id: string) => ({ id, archived: true as const }),
    };
    const rename = {
      kind: "write" as const,
      run: async (_ctx: OperationFnContext, name: string, notify?: boolean) => ({
        name,
        notify: notify === true,
      }),
    };
    const live = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", operations: { archive, rename } } },
    });
    const mocked = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", mock: rows(), operations: { archive, rename } } },
    });
    expectTypeOf<
      OperationParity<typeof live.users, typeof mocked.users, "archive" | "rename" | Builtins>
    >().toEqualTypeOf<AllTrue<"archive" | "rename" | Builtins>>();
    expectTypeOf(mocked.users.archive).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(mocked.users.archive).returns.resolves.toEqualTypeOf<{
      id: string;
      archived: true;
    }>();
    expectTypeOf(mocked.users.rename).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(mocked.users.rename).returns.resolves.toEqualTypeOf<{
      name: string;
      notify: boolean;
    }>();
    hold(() => {
      live.users.archive("1");
      mocked.users.rename("Ada");
      mocked.users.rename("Ada", true);
    });
  });

  it("keeps a function operation that routes through ctx.request()", () => {
    const live = defineApi<{ users: Row }>()({
      ...base,
      resources: {
        users: {
          path: "/users",
          operations: {
            first: {
              kind: "read",
              run: (ctx, id: string) => ctx.request<{ id: string }>({ path: `/${id}` }),
            },
          },
        },
      },
    });
    const mocked = defineApi<{ users: Row }>()({
      ...base,
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            first: {
              kind: "read",
              run: (ctx, id: string) => ctx.request<{ id: string }>({ path: `/${id}` }),
            },
          },
        },
      },
    });
    expectTypeOf<
      OperationParity<typeof live.users, typeof mocked.users, "first" | Builtins>
    >().toEqualTypeOf<AllTrue<"first" | Builtins>>();
    expectTypeOf(mocked.users.first).parameter(0).toEqualTypeOf<string>();
  });

  it("keeps the pagination contract of a declarative operation that opts in", () => {
    const Page = z.object({
      data: z.array(z.object({ id: z.number() })),
      total: z.number(),
      page: z.number(),
      pageSize: z.number(),
    });
    const live = defineApi<{ users: Row }>()({
      ...base,
      resources: {
        users: {
          path: "/users",
          operations: {
            paged: {
              kind: "read",
              method: "GET",
              path: "/paged",
              pagination: "page",
              schema: { response: Page },
            },
          },
        },
      },
    });
    const mocked = defineApi<{ users: Row }>()({
      ...base,
      resources: {
        users: {
          path: "/users",
          mock: rows(),
          operations: {
            paged: {
              kind: "read",
              method: "GET",
              path: "/paged",
              pagination: "page",
              schema: { response: Page },
              mock: ({ records }) => records,
            },
          },
        },
      },
    });
    expectTypeOf<OperationParity<typeof live.users, typeof mocked.users, "paged">>().toEqualTypeOf<{
      paged: true;
    }>();
  });
});

describe("incorrect usage stays rejected", () => {
  it("rejects bad arguments, bodies, and queries on both clients", () => {
    const live = defineApi<{ users: Row }>()({
      ...base,
      resources: {
        users: {
          path: "/users",
          paginationConfig: "page",
          operations: {
            search: { method: "GET", path: "/search", schema: { query: Search } },
            invite: { method: "POST", path: "/invite", schema: { body: Label } },
          },
        },
      },
    });
    const mocked = defineApi<{ users: Row }>()({
      ...base,
      resources: {
        users: {
          path: "/users",
          paginationConfig: "page",
          mock: rows(),
          operations: {
            search: { method: "GET", path: "/search", schema: { query: Search } },
            invite: { method: "POST", path: "/invite", schema: { body: Label } },
          },
        },
      },
    });
    hold(() => {
      // @ts-expect-error there is no such operation
      live.users.missing();
      // @ts-expect-error there is no such operation
      mocked.users.missing();
      // @ts-expect-error id is a number
      live.users.getById("1");
      // @ts-expect-error id is a number
      mocked.users.getById("1");
      // @ts-expect-error role is not a lookup value for this field
      live.users.getBy("role", 1);
      // @ts-expect-error role is not a lookup value for this field
      mocked.users.getBy("role", 1);
      // @ts-expect-error name is a string
      live.users.findFirst({ query: { name: 1 } });
      // @ts-expect-error name is a string
      mocked.users.findFirst({ query: { name: 1 } });
      // @ts-expect-error role is required
      live.users.create({ name: "Cy" });
      // @ts-expect-error role is required
      mocked.users.create({ name: "Cy" });
      // @ts-expect-error name is a string
      live.users.update(1, { name: 1 });
      // @ts-expect-error name is a string
      mocked.users.patch(1, { name: 1 });
      // @ts-expect-error page is a number
      live.users.getAll({ query: { page: "2" } });
      // @ts-expect-error page is a number
      mocked.users.getAll({ query: { page: "2" } });
      // @ts-expect-error name is required when query is passed
      live.users.search({ query: { role: "admin" } });
      // @ts-expect-error name is required when query is passed
      mocked.users.search({ query: { role: "admin" } });
      // @ts-expect-error label is a string
      live.users.invite({ label: 1 });
      // @ts-expect-error label is a string
      mocked.users.invite({ label: 1 });
      // @ts-expect-error the body is required
      live.users.invite();
      // @ts-expect-error the body is required
      mocked.users.invite();
    });
  });

  it("rejects invalid resource and custom-operation configuration", () => {
    hold(() => {
      defineApi<{ users: Row }>()({
        ...base,
        resources: {
          // @ts-expect-error unknown resource option
          users: { path: "/users", entity: {} },
        },
      });
      defineApi<{ users: Row }>()({
        ...base,
        resources: {
          // @ts-expect-error unknown resource option
          users: { path: "/users", mock: rows(), entity: {} },
        },
      });
      defineApi<{ users: Row }>()({
        ...base,
        // @ts-expect-error mock records must match the declared entity
        resources: { users: { path: "/users", mock: [{ id: "x" }] } },
      });
      defineApi({
        ...base,
        resources: {
          users: {
            path: "/users",
            // @ts-expect-error "users-mok" is not a catalog dataset id (the message says so)
            mock: "users-mok",
          },
        },
      });
      defineApi({
        ...base,
        resources: {
          users: {
            path: "/users",
            // @ts-expect-error true cannot create a custom operation
            operations: { archive: true },
          },
        },
      });
      defineApi({
        ...base,
        resources: {
          users: {
            path: "/users",
            mock: rows(),
            // @ts-expect-error true cannot create a custom operation
            operations: { archive: true },
          },
        },
      });
      defineApi({
        ...base,
        resources: {
          users: {
            path: "/users",
            operations: {
              // @ts-expect-error no method means GET, which cannot be kind "write"
              bad: { path: "/bad", kind: "write" },
            },
          },
        },
      });
      defineApi({
        ...base,
        resources: {
          users: {
            path: "/users",
            operations: {
              // @ts-expect-error run operations cannot declare schemas
              bad: { kind: "read", run: async () => 1, schema: { response: z.number() } },
            },
          },
        },
      });
    });
  });
});

describe("defineApi and defineApis entry points", () => {
  it("direct defineApi() uses mock rows as the entity and matches defineApi<T>()", () => {
    const declared = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users" } },
    });
    const inferred = defineApi({
      ...base,
      resources: { users: { path: "/users", mock: rows() } },
    });
    const provided = defineApi({
      ...base,
      resources: { users: { path: "/users", mock: async () => rows() } },
    });
    expectTypeOf<
      OperationParity<typeof declared.users, typeof inferred.users, Builtins>
    >().toEqualTypeOf<AllTrue<Builtins>>();
    expectTypeOf<
      OperationParity<typeof inferred.users, typeof provided.users, Builtins>
    >().toEqualTypeOf<AllTrue<Builtins>>();
    expectTypeOf(inferred.users.getAll).returns.resolves.toEqualTypeOf<Row[]>();
    expectTypeOf(inferred.users.create)
      .parameter(0)
      .toEqualTypeOf<{ name: string; role: string; id?: number }>();
  });

  it("defineApis() keeps the same split between a declared entity and mock rows", () => {
    const declared = defineApis<{ shop: { users: Row } }>()({
      shop: { ...base, resources: { users: { path: "/users", mock: rows() } } },
    });
    const single = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", mock: rows() } },
    });
    expectTypeOf<
      OperationParity<typeof single.users, typeof declared.shop.users, Builtins>
    >().toEqualTypeOf<AllTrue<Builtins>>();

    const inferred = defineApis({
      live: { ...base, resources: { users: { path: "/users" } } },
      mocked: { ...base, resources: { users: { path: "/users", mock: rows() } } },
    });
    expectTypeOf(inferred.live.users.getById).returns.resolves.toEqualTypeOf<unknown>();
    expectTypeOf(inferred.live.users.create).parameter(0).toEqualTypeOf<unknown>();
    expectTypeOf(inferred.mocked.users.getById).returns.resolves.toEqualTypeOf<Row>();
    expectTypeOf(inferred.mocked.users.getById).parameter(0).toEqualTypeOf<number>();
    expectTypeOf(inferred.mocked.users.getAll).returns.resolves.toEqualTypeOf<Row[]>();
  });
});

describe("differences that mock configuration does introduce", () => {
  it("leaves a resource with no entity source typed as unknown", () => {
    const live = defineApi({ ...base, resources: { users: { path: "/users" } } });
    const mocked = defineApi({
      ...base,
      resources: { users: { path: "/users", mock: rows() } },
    });
    expectTypeOf(live.users.getById).returns.resolves.toEqualTypeOf<unknown>();
    expectTypeOf(live.users.getById).parameter(0).toEqualTypeOf<string | number>();
    expectTypeOf(live.users.getAll).returns.resolves.toEqualTypeOf<unknown[]>();
    expectTypeOf(live.users.create).parameter(0).toEqualTypeOf<unknown>();
    expectTypeOf<
      Identical<typeof live.users.getById, typeof mocked.users.getById>
    >().toEqualTypeOf<false>();
  });

  it("changes the identity argument when mock.idKey names another field", () => {
    type Person = { id: number; slug: string; name: string };
    const people = (): Person[] => [{ id: 1, slug: "ada", name: "Ada" }];
    const live = defineApi<{ users: Person }>()({
      ...base,
      resources: { users: { path: "/users" } },
    });
    const keyed = defineApi<{ users: Person }>()({
      ...base,
      resources: { users: { path: "/users", mock: { data: people(), idKey: "slug" } } },
    });
    expectTypeOf(live.users.getById).parameter(0).toEqualTypeOf<number>();
    expectTypeOf(keyed.users.getById).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(live.users.getById).returns.resolves.toEqualTypeOf<Person>();
    expectTypeOf(keyed.users.getById).returns.resolves.toEqualTypeOf<Person>();
    expectTypeOf(live.users.exists).parameter(0).toEqualTypeOf<number>();
    expectTypeOf(keyed.users.exists).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(live.users.getMany).parameter(0).toEqualTypeOf<number[]>();
    expectTypeOf(keyed.users.getMany).parameter(0).toEqualTypeOf<string[]>();
    expectTypeOf(live.users.update).parameter(1).toEqualTypeOf<Partial<Omit<Person, "id">>>();
    expectTypeOf(keyed.users.update).parameter(1).toEqualTypeOf<Partial<Omit<Person, "id">>>();
    expectTypeOf(live.users.create)
      .parameter(0)
      .toEqualTypeOf<{ slug: string; name: string; id?: number }>();
    expectTypeOf(keyed.users.create)
      .parameter(0)
      .toEqualTypeOf<{ id: number; name: string; slug?: string }>();
    expectTypeOf(keyed.users.delete).returns.resolves.toEqualTypeOf<void>();
  });

  it("adds only the reset marker on the resource", () => {
    const live = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users" } },
    });
    const mocked = defineApi<{ users: Row }>()({
      ...base,
      resources: { users: { path: "/users", mock: rows() } },
    });
    hold(() => {
      resetMock(mocked.users);
      resetMock(mocked);
      resetMock(live);
      // @ts-expect-error a live resource has no mock store
      resetMock(live.users);
    });
  });
});
