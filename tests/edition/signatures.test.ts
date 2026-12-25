import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { ConfigError, defineApi, defineApis, describeApi, type Transport } from "apixa";

type Sent = { url: string; method: string; body: unknown };

function recorder(answer: unknown = {}, status = 200) {
  const sent: Sent[] = [];
  const transport: Transport = {
    request: async (input) => {
      sent.push({
        url: input.url,
        method: input.method,
        body: typeof input.body === "string" ? JSON.parse(input.body) : input.body,
      });
      return { status, headers: new Headers(), body: answer, raw: new Response() };
    },
  };
  return { sent, transport };
}

const Subtask = z.object({
  id: z.number(),
  taskId: z.number(),
  title: z.string(),
  done: z.boolean(),
});
const baseURL = "https://api.test";

describe('edition: "next" (ADR 014 R3)', () => {
  it("only accepts the literal and is described", () => {
    expect(() => defineApi({ baseURL, edition: "4" as never, resources: {} })).toThrow(ConfigError);
    const api = defineApi({ baseURL, edition: "next", resources: { users: { path: "/users" } } });
    expect(describeApi(api).edition).toBe("next");
    expect(describeApi(defineApi({ baseURL, resources: {} }))).not.toHaveProperty("edition");
  });

  it("F-004: a custom DELETE has no body by default", async () => {
    const { sent, transport } = recorder();
    const api = defineApi({
      baseURL,
      transport,
      edition: "next",
      resources: {
        cart: {
          path: "/cart/items",
          operations: {
            remove: { method: "DELETE", path: "/:productId" },
            clear: { method: "DELETE", path: "/all", hasBody: true },
          },
        },
      },
    });
    await api.cart.remove({ params: { productId: 2 } });
    await api.cart.clear({ reason: "done" });
    expect(sent).toEqual([
      { url: `${baseURL}/cart/items/2`, method: "DELETE", body: undefined },
      { url: `${baseURL}/cart/items/all`, method: "DELETE", body: { reason: "done" } },
    ]);
    // @ts-expect-error the path parameter is required
    void (() => api.cart.remove());
  });

  it("F-004: a body schema on a bodyless DELETE is refused until hasBody says so", () => {
    const body = z.object({ reason: z.string() });
    expect(() =>
      defineApi({
        baseURL,
        edition: "next",
        resources: {
          // @ts-expect-error this operation has no request body
          a: { path: "/a", operations: { drop: { method: "DELETE", schema: { body } } } },
        },
      }),
    ).toThrow(/hasBody is false/);
    defineApi({
      baseURL,
      edition: "next",
      resources: {
        a: {
          path: "/a",
          operations: { drop: { method: "DELETE", hasBody: true, schema: { body } } },
        },
      },
    });
  });

  it("F-004: without edition nothing changes", async () => {
    const { sent, transport } = recorder();
    const api = defineApi({
      baseURL,
      transport,
      resources: {
        cart: { path: "/cart", operations: { remove: { method: "DELETE", path: "/:id" } } },
      },
    });
    await api.cart.remove({ a: 1 }, { params: { id: 2 } });
    expect(sent[0]).toMatchObject({ body: { a: 1 } });
    // @ts-expect-error a body comes first
    void (() => api.cart.remove({ params: { id: 2 } }));
  });

  it("F-004: an id builtin whose path has no parameter takes its declared arguments", async () => {
    const { sent, transport } = recorder({ theme: "dark" });
    const Settings = z.object({ theme: z.string() });
    const api = defineApi({
      baseURL,
      transport,
      edition: "next",
      resources: {
        settings: {
          path: "/settings",
          operations: {
            getById: { path: "/me", schema: { response: Settings } },
            update: {
              path: "/",
              idempotency: true,
              schema: { body: Settings, response: Settings },
            },
          },
        },
      },
    });
    expectTypeOf(await api.settings.getById()).toEqualTypeOf<{ theme: string }>();
    await api.settings.update({ theme: "dark" });
    // The builtin's method stays: a write never turns into a GET.
    expect(sent.map((s) => [s.method, s.url, s.body])).toEqual([
      ["GET", `${baseURL}/settings/me`, undefined],
      ["PUT", `${baseURL}/settings`, { theme: "dark" }],
    ]);
  });

  it("F-004: tuning a builtin keeps it a builtin", async () => {
    const { sent, transport } = recorder({ id: 1 });
    const api = defineApi({
      baseURL,
      transport,
      edition: "next",
      resources: {
        users: {
          path: "/orgs/:org/users",
          operations: {
            update: { method: "PATCH" },
            getById: { path: "/by-slug/:slug" },
            getBy: { path: "/by/:field/:value" },
          },
        },
      },
    });
    await api.users.update(1, { name: "A" }, { params: { org: "x" } });
    await api.users.getById("ada", { params: { org: "x" } });
    await api.users.getBy("id", 1, { params: { org: "x" } });
    expect(sent.map((s) => `${s.method} ${s.url.slice(baseURL.length)}`)).toEqual([
      "PATCH /orgs/x/users/1",
      "GET /orgs/x/users/by-slug/ada",
      "GET /orgs/x/users/by/id/1",
    ]);
  });

  it("F-062: derived write bodies leave out what the path carries", async () => {
    const { sent, transport } = recorder({ id: 1, taskId: 7, title: "t", done: false });
    const resources = {
      subtasks: { path: "/tasks/:taskId/subtasks", schema: { entity: Subtask } },
    } as const;
    const api = defineApi({ baseURL, transport, edition: "next", resources });
    await api.subtasks.create({ title: "t", done: false }, { params: { taskId: 7 } });
    expect(sent[0]).toMatchObject({ body: { title: "t", done: false } });
    void (() => {
      // @ts-expect-error taskId belongs to the path
      void api.subtasks.create({ title: "t", done: false, taskId: 7 }, { params: { taskId: 7 } });
      // @ts-expect-error so does the id of an update
      void api.subtasks.update(1, { id: 1, done: true }, { params: { taskId: 7 } });
      void api.subtasks.createMany([{ title: "t", done: false }], { params: { taskId: 7 } });
      const old = defineApi({ baseURL, transport, resources });
      // @ts-expect-error the 3.x client still asks for it
      void old.subtasks.create({ title: "t", done: false }, { params: { taskId: 7 } });
    });
  });

  it("F-005: schema.input is the one input type of every write", async () => {
    const { sent, transport } = recorder([]);
    const Product = z.object({
      id: z.number(),
      name: z.string(),
      slug: z.string(),
      createdAt: z.string(),
    });
    const api = defineApi({
      baseURL,
      transport,
      edition: "next",
      resources: {
        products: {
          path: "/products",
          schema: { entity: Product, input: z.object({ name: z.string() }) },
        },
      },
    });
    await api.products.createMany([{ name: "a" }]);
    expect(sent[0]!.body).toEqual([{ name: "a" }]);
    await expect(api.products.createMany([{ name: 1 as never }])).rejects.toThrow(/body schema/);
    expectTypeOf<Parameters<typeof api.products.create>[0]>().toEqualTypeOf<{ name: string }>();
    expectTypeOf<Parameters<typeof api.products.update>[1]>().toEqualTypeOf<{ name?: string }>();
    expectTypeOf<Parameters<typeof api.products.patch>[1]>().toEqualTypeOf<{ name?: string }>();
  });

  it("schema.entity types and validates records in both editions; both names at once are refused", async () => {
    for (const edition of [undefined, "next"] as const) {
      const { transport } = recorder({ id: "x" });
      const api = defineApi({
        baseURL,
        transport,
        ...(edition ? { edition } : {}),
        resources: { s: { path: "/s", schema: { entity: Subtask } } },
      });
      await expect(api.s.getById(1)).rejects.toThrow(/response schema validation/);
      expectTypeOf<Awaited<ReturnType<typeof api.s.getById>>>().toEqualTypeOf<
        z.infer<typeof Subtask>
      >();
      expect(describeApi(api).resources.s!.entity).toBe(Subtask);
    }
    expect(() =>
      defineApi({
        baseURL,
        resources: { s: { path: "/s", schema: { entity: Subtask, response: Subtask } } },
      }),
    ).toThrow(/same option/);
  });

  it("each client of defineApis has its own edition", async () => {
    const { sent, transport } = recorder();
    const drop = { method: "DELETE", path: "/x" } as const;
    const apis = defineApis({
      old: { baseURL, transport, resources: { a: { path: "/a", operations: { drop } } } },
      new: {
        baseURL,
        transport,
        edition: "next",
        resources: { a: { path: "/a", operations: { drop } } },
      },
    });
    await apis.old.a.drop({ body: 1 });
    await apis.new.a.drop();
    expect(sent.map((s) => s.body)).toEqual([{ body: 1 }, undefined]);
  });
});
