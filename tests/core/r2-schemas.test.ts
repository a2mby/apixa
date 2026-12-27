import { defineApi, describeApi, HttpError, SchemaValidationError } from "@apixa/core";
import { defineApi as defineZodApi } from "@apixa/validation";
import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import type { TransportRequest } from "../../packages/core/src/index.js";
import { createFakeTransport, type FakeResult } from "../helpers/fake-transport.js";

// ADR 014 Tier 2, clusters C2, C3, C4 and C7: each test names its finding.
const baseURL = "https://api.example.com";
const Product = z.object({ id: z.number(), title: z.string(), price: z.number() });
type Product = z.infer<typeof Product>;
const row: Product = { id: 1, title: "Desk", price: 10 };
const Problem = z.object({ code: z.string() });

function server(reply: (path: string, request: TransportRequest) => FakeResult) {
  const sent: { method: string; path: string; body: unknown }[] = [];
  const transport = createFakeTransport((request) => {
    const url = new URL(request.url);
    const path = decodeURIComponent(url.pathname + url.search);
    const { body } = request;
    sent.push({
      method: request.method,
      path,
      body: typeof body === "string" ? JSON.parse(body) : body,
    });
    return reply(path, request);
  });
  return { transport, sent };
}
const build = (config: Record<string, unknown>) => () =>
  defineApi({ baseURL, resources: {}, ...config } as never);
const buildOp = (op: Record<string, unknown>, name = "op") =>
  build({ resources: { items: { path: "/items", operations: { [name]: op } } } });

describe("response: false (F-001)", () => {
  it("turns off every inherited hook, on a resource and on an operation", async () => {
    const { transport } = server(() => ({ body: { data: [row] } }));
    const raw = { method: "GET", path: "/raw" } as const;
    const api = defineApi({
      baseURL,
      transport,
      response: { unwrap: "data", parse: (rows) => rows as Product[] },
      resources: {
        a: { path: "/a", operations: { wrapped: raw, plain: { ...raw, response: false } } },
        b: { path: "/b", response: false, operations: { plain: raw } },
      },
    });
    const wrapped = await api.a.wrapped();
    expectTypeOf(wrapped).toEqualTypeOf<Product[]>();
    expect(wrapped).toEqual([row]);
    const plain = await api.a.plain();
    expectTypeOf(plain).toBeUnknown();
    expect(plain).toEqual({ data: [row] });
    expect(await api.b.plain()).toEqual({ data: [row] });
  });
});

describe("schema.error at the root (F-002)", () => {
  const failing = (body: unknown, status = 422) => server(() => ({ status, body })).transport;
  const resources = {
    on: { path: "/on" },
    off: { path: "/off", schema: { error: false } },
    more: { path: "/more", schema: { error: { 404: z.object({ missing: z.string() }) } } },
    opOff: { path: "/op", operations: { getAll: { schema: { error: false } } } },
  } as const;
  const errorOf = (promise: Promise<unknown>) => promise.catch((e: unknown) => e);

  it("inherits, merges by status and is turned off with false", async () => {
    const api = defineApi({
      baseURL,
      transport: failing({ code: 7 }),
      schema: { error: Problem },
      resources,
    });
    expect(await errorOf(api.on.getAll())).toHaveProperty("bodyIssues");
    expect(await errorOf(api.more.getAll())).toHaveProperty("bodyIssues");
    for (const off of [await errorOf(api.off.getAll()), await errorOf(api.opOff.getAll())]) {
      expect(off).toBeInstanceOf(HttpError);
      expect(off).not.toHaveProperty("bodyIssues");
    }

    const missing = defineApi({
      baseURL,
      transport: failing({ missing: "x" }, 404),
      schema: { error: Problem },
      resources,
    });
    expect(await errorOf(missing.more.getById(1))).toMatchObject({ data: { missing: "x" } });
    expect(describeApi(api).resources.on?.operations.getAll).toMatchObject({
      schema: { error: { default: Problem } },
    });
  });

  it("takes only error, and never false", () => {
    expect(build({ schema: { response: Product } })).toThrow(/schema has unknown option/);
    expect(build({ schema: { error: false } })).toThrow(/schema\.error/);
  });
});

describe("transforms.request per target (F-027)", () => {
  it("sets the query and the body on their own, and keeps the inherited rule of the other", async () => {
    const { transport, sent } = server(() => ({ body: [] }));
    const post = { method: "POST", path: "/search" } as const;
    const api = defineApi({
      baseURL,
      transport,
      transforms: { request: { keys: "snake_case" } },
      resources: {
        items: {
          path: "/items",
          operations: {
            both: post,
            bodyOnly: { ...post, transforms: { request: { query: false } } },
            split: {
              ...post,
              transforms: { request: { query: false, body: { keys: "kebab-case" } } },
            },
          },
        },
      },
    });
    const options = { query: { pageSize: 5 } };
    await api.items.both({ firstName: "A" }, options);
    await api.items.bodyOnly({ firstName: "A" }, options);
    await api.items.split({ firstName: "A" }, options);
    expect(sent.map(({ path, body }) => [path, body])).toEqual([
      ["/items/search?page_size=5", { first_name: "A" }],
      ["/items/search?pageSize=5", { first_name: "A" }],
      ["/items/search?pageSize=5", { "first-name": "A" }],
    ]);
    expect(build({ transforms: { request: { query: {}, body: false } } })).toThrow(/query\.keys/);
    expect(build({ transforms: { request: { body: false, path: false } } })).toThrow(/"path"/);
  });
});

describe('signature: "declared" (F-007, F-022)', () => {
  it("takes arguments, method, path and result from the definition only", async () => {
    const { transport, sent } = server((path) =>
      path === "/cards/bulk" ? { body: { created: 2 } } : { body: { ok: true } },
    );
    const api = defineApi<{ cards: Product }>()({
      baseURL,
      transport,
      resources: {
        cards: {
          path: "/cards",
          operations: {
            preset: ["getById"],
            update: {
              signature: "declared",
              method: "PATCH",
              path: "/settings",
              schema: { body: z.object({ theme: z.string() }) },
            },
            createMany: {
              signature: "declared",
              method: "POST",
              path: "/bulk",
              schema: {
                body: z.object({ cards: z.array(z.string()) }),
                response: z.object({ created: z.number() }),
              },
            },
            getAll: { signature: "declared" },
          },
        },
      },
    });
    await api.cards.update({ theme: "dark" }, { query: { v: 1 } });
    const created = await api.cards.createMany({ cards: ["a", "b"] });
    expectTypeOf(created).toEqualTypeOf<{ created: number }>();
    expect(created).toEqual({ created: 2 });
    // A custom operation: no list check, no array type.
    const all = await api.cards.getAll();
    expectTypeOf(all).toBeUnknown();
    expect(all).toEqual({ ok: true });
    expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "PATCH /cards/settings?v=1",
      "POST /cards/bulk",
      "GET /cards",
    ]);
    expect(describeApi(api).resources.cards?.operations.update).toMatchObject({ builtin: false });
    // @ts-expect-error the definition has no id argument
    void (() => api.cards.update("1", { theme: "dark" }));
    expect(buildOp({ signature: "builtin" })).toThrow(/signature must be "declared"/);
  });
});

describe("schema.input and fileFields (F-031)", () => {
  const Input = z.object({ title: z.string(), attachments: z.array(z.file()).optional() });
  function shop() {
    const { transport, sent } = server(() => ({ body: { id: 1, title: "Desk" } }));
    const api = defineApi<{ posts: { id: number; title: string } }>()({
      baseURL,
      transport,
      resources: {
        posts: { path: "/posts", schema: { input: Input }, fileFields: ["attachments"] },
      },
    });
    return { api, sent };
  }

  it("types and validates create and createMany, and accepts upload fields the entity lacks", async () => {
    const { api, sent } = shop();
    const file = new File(["x"], "a.txt", { type: "text/plain" });
    await api.posts.create({ title: "Desk", attachments: [file] });
    const form = sent[0]?.body as FormData;
    expect(form.get("title")).toBe("Desk");
    await api.posts.update(1, { title: "Lamp" });
    await expect(api.posts.create({ title: 5 } as never)).rejects.toMatchObject({ phase: "body" });
    await expect(
      api.posts.createMany([{ title: "ok" }, { title: 5 }] as never),
    ).rejects.toBeInstanceOf(SchemaValidationError);
    expect(sent).toHaveLength(2);
    // @ts-expect-error `id` is not part of the input
    void (() => api.posts.create({ id: 1, title: "x" }));
    expect(describeApi(api).resources.posts?.operations.create).toMatchObject({
      schema: { input: { schema: Input, mode: "entity" } },
    });
  });

  it("an operation's own schema.body replaces it", async () => {
    const { transport, sent } = server(() => ({ body: { id: 1 } }));
    const api = defineApi({
      baseURL,
      transport,
      resources: {
        posts: {
          path: "/posts",
          schema: { input: Input },
          operations: { create: { schema: { body: z.object({ raw: z.string() }) } } },
        },
      },
    });
    await api.posts.create({ raw: "x" });
    expect(sent[0]?.body).toEqual({ raw: "x" });
  });
});

describe("schema.item (F-042)", () => {
  const Row = z.object({ id: z.number(), title: z.string().transform((t) => t.toUpperCase()) });
  const page = { data: [row], page: 1, pageSize: 20, total: 1 };

  it("validates and types each row, and response still sees the whole result", async () => {
    const { transport } = server(() => ({ body: page }));
    const seen: unknown[] = [];
    const api = defineApi<{ items: Product }>()({
      baseURL,
      transport,
      resources: {
        items: {
          path: "/items",
          schema: { response: Product },
          paginationConfig: "page",
          operations: {
            preset: ["getAll"],
            getAll: { schema: { item: Row } },
            search: { method: "POST", path: "/search", pagination: true, schema: { item: Row } },
            whole: {
              method: "GET",
              path: "/whole",
              pagination: true,
              schema: {
                item: Row,
                response: z.unknown().transform((value) => {
                  seen.push(value);
                  return value as typeof page;
                }),
              },
            },
          },
        },
      },
    });
    const list = await api.items.getAll();
    expectTypeOf(list.data).toEqualTypeOf<{ id: number; title: string }[]>();
    expect(list).toEqual({ ...page, data: [{ id: 1, title: "DESK" }] });
    const found = await api.items.search({});
    expectTypeOf(found.data).toEqualTypeOf<{ id: number; title: string }[]>();
    expect(found.data).toEqual([{ id: 1, title: "DESK" }]);
    await api.items.whole();
    expect(seen).toEqual([{ ...page, data: [{ id: 1, title: "DESK" }] }]);
  });

  it("is refused where there are no rows", () => {
    expect(buildOp({ schema: { item: Row } })).toThrow(/schema\.item validates the rows/);
  });
});

describe("pagination extras (F-063)", () => {
  const Extras = z.object({ facets: z.record(z.string(), z.number()) });
  const body = { rows: [row], paging: { p: 1, size: 20, count: 1 }, facets: { red: 2 }, noise: 1 };

  it("adds and types the declared keys beside a mapped page", async () => {
    const { transport } = server(() => ({ body }));
    const api = defineApi<{ items: Product }>()({
      baseURL,
      transport,
      resources: {
        items: {
          path: "/items",
          paginationConfig: {
            strategy: "page",
            fields: {
              data: "rows",
              page: "paging.p",
              pageSize: "paging.size",
              total: "paging.count",
            },
            extras: Extras,
          },
        },
      },
    });
    const list = await api.items.getAll();
    expectTypeOf(list.facets).toEqualTypeOf<Record<string, number>>();
    expectTypeOf(list.data).toEqualTypeOf<Product[]>();
    expect(list).toEqual({ data: [row], page: 1, pageSize: 20, total: 1, facets: { red: 2 } });
  });

  it("reports a missing extra, and a mock has none", async () => {
    const paginationConfig = { strategy: "page", extras: Extras } as const;
    const { transport } = server(() => ({ body: { data: [row], page: 1, pageSize: 1, total: 1 } }));
    const live = defineApi({
      baseURL,
      transport,
      resources: { items: { path: "/items", paginationConfig } },
    });
    await expect(live.items.getAll()).rejects.toMatchObject({ phase: "response" });
    const mocked = defineApi({
      baseURL,
      resources: { items: { path: "/items", paginationConfig, mock: [row] } },
    });
    const list = await mocked.items.getAll();
    expectTypeOf(list.facets).toEqualTypeOf<Record<string, number> | undefined>();
    expect(list.facets).toBeUndefined();
  });
});

describe("resource list hooks (F-012)", () => {
  it("apply to every builtin that reads a collection, and to nothing else", async () => {
    const { transport } = server((path) =>
      path === "/items/1" ? { body: row } : { body: { results: [row] } },
    );
    const api = defineApi<{ items: Product }>()({
      baseURL,
      transport,
      resources: { items: { path: "/items", list: { unwrap: "results" } } },
    });
    expect(await api.items.getAll()).toEqual([row]);
    expect(await api.items.getMany([1])).toEqual([row]);
    expect(await api.items.findFirst()).toEqual(row);
    expect(await api.items.getBy("title", "Desk")).toEqual(row);
    expect(await api.items.getById(1)).toEqual(row);
  });

  it("list.parse types the reads, and an operation's own hook wins", async () => {
    const { transport } = server(() => ({ body: [row] }));
    const api = defineApi({
      baseURL,
      transport,
      resources: {
        items: {
          path: "/items",
          list: { parse: (rows) => (rows as Product[]).map((r) => ({ id: r.id })) },
          operations: {
            getAll: true,
            getMany: { response: { parse: (rows) => rows as Product[] } },
          },
        },
      },
    });
    const all = await api.items.getAll();
    expectTypeOf(all).toEqualTypeOf<{ id: number }[]>();
    expect(all).toEqual([{ id: 1 }]);
    expectTypeOf(await api.items.getMany([1])).toEqualTypeOf<Product[]>();
  });
});

describe('schema.query: "infer" (F-017)', () => {
  it("accepts entity fields and pagination controls, and nothing else", async () => {
    const { transport, sent } = server(() => ({
      body: { data: [], page: 1, pageSize: 5, total: 0 },
    }));
    const infer = { schema: { query: "infer" } } as const;
    const api = defineApi<{ items: Product & { tags: { name: string }[] } }>()({
      baseURL,
      transport,
      resources: {
        items: {
          path: "/items",
          paginationConfig: "page",
          operations: {
            getAll: infer,
            search: { method: "GET", path: "/search", ...infer },
          },
        },
      },
    });
    await api.items.getAll({ query: { title: ["Desk", "Lamp"], price: 3, pageSize: 5 } });
    expect(sent[0]?.path).toBe("/items?title=Desk&title=Lamp&price=3&pageSize=5");
    void (() => {
      // @ts-expect-error not a field of the entity
      void api.items.getAll({ query: { titel: "Desk" } });
      // @ts-expect-error price is a number
      void api.items.getAll({ query: { price: "3" } });
      // @ts-expect-error a nested value is not a filter
      void api.items.search({ query: { tags: [] } });
      void api.items.search({ query: { id: 1 } });
    });
    expect(describeApi(api).resources.items?.operations.getAll).not.toHaveProperty("schema.query");
  });
});

describe("select (F-015)", () => {
  function sparse(paginated: boolean) {
    const partial = { id: 1, title: "Desk" };
    const { transport } = server((path) => ({
      body: path.startsWith("/items/1")
        ? { ...partial, etag: "x" }
        : paginated
          ? { data: [partial], page: 1, pageSize: 1, total: 1 }
          : [partial],
    }));
    return transport;
  }
  const resource = { path: "/items", schema: { response: Product } } as const;

  it("skips the entity schema and returns only the selected fields", async () => {
    const api = defineApi({ baseURL, transport: sparse(false), resources: { items: resource } });
    const query = { fields: "id,title" };
    await expect(api.items.getAll({ query })).rejects.toBeInstanceOf(SchemaValidationError);
    const list = await api.items.getAll({ query, select: ["title"] });
    expectTypeOf(list).toEqualTypeOf<Pick<Product, "title">[]>();
    expect(list).toEqual([{ title: "Desk" }]);
    const one = await api.items.getById(1, { select: ["id", "title"] });
    expectTypeOf(one).toEqualTypeOf<Pick<Product, "id" | "title">>();
    expect(one).toEqual({ id: 1, title: "Desk" });
    const first = await api.items.findFirst({ select: ["id"] });
    expectTypeOf(first).toEqualTypeOf<Pick<Product, "id"> | null>();
    expect(await api.items.getBy("title", "Desk", { select: ["id"] })).toEqual({ id: 1 });
    expect(await api.items.getMany([1], { select: ["title"] })).toEqual([{ title: "Desk" }]);
    const full = await api.items.getAll({ select: ["id"], full: true });
    expectTypeOf(full.data).toEqualTypeOf<Pick<Product, "id">[]>();
    expect(full.data).toEqual([{ id: 1 }]);
    void (() => {
      // @ts-expect-error not a field
      void api.items.getAll({ select: ["name"] });
      // @ts-expect-error a write does not take it
      void api.items.delete(1, { select: ["id"] });
    });
    await expect(api.items.delete(1, { select: ["id"] } as never)).rejects.toThrow(/select/);
  });

  it("keeps the page envelope", async () => {
    const api = defineApi({
      baseURL,
      transport: sparse(true),
      resources: { items: { ...resource, paginationConfig: "page" } },
    });
    const list = await api.items.getAll({ select: ["id"] });
    expectTypeOf(list.data).toEqualTypeOf<Pick<Product, "id">[]>();
    expect(list).toEqual({ data: [{ id: 1 }], page: 1, pageSize: 1, total: 1 });
  });
});

describe("apixa/validation shorthand", () => {
  it("reads plain objects in item, input and the root error schema", async () => {
    const { transport } = server((path) =>
      path.startsWith("/items/bad")
        ? { status: 400, body: { code: 1 } }
        : { body: { data: [{ id: 1, x: 1 }], page: 1, pageSize: 1, total: 1 } },
    );
    const api = defineZodApi({
      baseURL,
      transport,
      schema: { error: { code: z.string() } },
      resources: {
        items: {
          path: "/items",
          schema: { input: { title: z.string() } },
          paginationConfig: "page",
          operations: {
            getAll: { schema: { item: { id: z.number() } } },
            create: true,
            bad: { method: "GET", path: "/bad" },
          },
        },
      },
    });
    const list = await api.items.getAll();
    expectTypeOf(list.data).toEqualTypeOf<{ id: number }[]>();
    expect(list.data).toEqual([{ id: 1 }]);
    await expect(api.items.bad()).rejects.toMatchObject({ status: 400, bodyIssues: [{}] });
    await expect(api.items.create({ title: 1 } as never)).rejects.toMatchObject({ phase: "body" });
    // @ts-expect-error title is a string
    void (() => api.items.create({ title: 1 }));
  });
});
