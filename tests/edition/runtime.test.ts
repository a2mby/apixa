import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  createFetchTransport,
  defineApi,
  emptyResponse,
  HttpError,
  isHttpError,
  isMockError,
  MockError,
  ResponseShapeError,
  SchemaValidationError,
  type Transport,
} from "apixa";

const baseURL = "https://api.test";

function answering(...answers: { status?: number; body?: unknown }[]) {
  let calls = 0;
  const transport: Transport = {
    request: async () => {
      const { status = 200, body = null } = answers[Math.min(calls++, answers.length - 1)]!;
      return { status, headers: new Headers(), body, raw: new Response() };
    },
  };
  return { transport, calls: () => calls };
}
const fetching = (respond: () => Response) => createFetchTransport(async () => respond());

describe('edition "next": lookups (F-011)', () => {
  const lookup = (rows: unknown, operations = {}, edition: "next" | false = "next") =>
    defineApi({
      baseURL,
      transport: answering({ body: rows }).transport,
      ...(edition ? { edition } : {}),
      transforms: { request: { keys: "snake_case" }, response: { keys: "camelCase" } },
      resources: { users: { path: "/users", operations: { preset: "all", ...operations } } },
    }).users as unknown as {
      getBy: (field: string, value: unknown) => Promise<unknown>;
      findFirst: (options?: { query?: Record<string, unknown> }) => Promise<unknown>;
    };
  const ada = { id: 1, first_name: "Ada", active: true, age: 36 };

  it("rejects a row that does not match and names the field, not the values", async () => {
    const error = await lookup([ada])
      .getBy("firstName", "secret@x")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ResponseShapeError);
    expect((error as Error).message).toContain('"firstName"');
    expect((error as Error).message).not.toContain("secret@x");
    await expect(lookup([ada]).findFirst({ query: { age: 1 } })).rejects.toThrow(
      ResponseShapeError,
    );
  });

  it("accepts matches, equal numbers and text, any-of filters and no result", async () => {
    const users = lookup([ada]);
    await expect(users.getBy("firstName", "Ada")).resolves.toMatchObject({ id: 1 });
    await expect(users.getBy("id", "1")).resolves.toMatchObject({ id: 1 });
    await expect(users.findFirst({ query: { id: [3, 1], active: true } })).resolves.toMatchObject({
      id: 1,
    });
    await expect(users.findFirst()).resolves.toMatchObject({ id: 1 });
    await expect(lookup([]).getBy("id", 9)).resolves.toBeNull();
    await expect(users.findFirst({ query: { id: [3, 4] } })).rejects.toThrow(ResponseShapeError);
  });

  it("does not compare what is no field of the row or no plain value", async () => {
    await expect(
      lookup([ada]).findFirst({
        query: { sort: "-id", q: "x", age: { gt: 5 }, active: "yes", id: undefined },
      }),
    ).resolves.toMatchObject({ id: 1 });
  });

  it("verify: false and clients without the edition return the row as before", async () => {
    await expect(
      lookup([ada], { getBy: { verify: false } }).getBy("firstName", "ada"),
    ).resolves.toMatchObject({ id: 1 });
    await expect(lookup([ada], {}, false).getBy("firstName", "x")).resolves.toMatchObject({
      id: 1,
    });
    expect(() => lookup([], { getAll: { verify: false } })).toThrow(/verify can only be false/);
    expect(() => lookup([], { getBy: { verify: true } })).toThrow(/verify can only be false/);
  });
});

describe('edition "next": errors', () => {
  const errorSchema = z.object({ errorCode: z.string() });
  const client = (transport: Transport, edition: "next" | false = "next") =>
    defineApi({
      baseURL,
      transport,
      ...(edition ? { edition } : {}),
      transforms: { response: { keys: "camelCase" } },
      retry: { count: 2, delay: 0 },
      schema: { error: errorSchema },
      resources: { items: { path: "/items" } },
    });

  it("F-006: a body that fails schema.error keeps the HttpError, its status and the retries", async () => {
    const server = answering({ status: 502, body: { error: "bad gateway" } });
    const error = (await client(server.transport)
      .items.getAll()
      .catch((e: unknown) => e)) as HttpError;
    expect(error).toBeInstanceOf(HttpError);
    expect(error).not.toBeInstanceOf(SchemaValidationError);
    expect(error).toMatchObject({ status: 502, code: "HTTP", data: { error: "bad gateway" } });
    expect(error.bodyIssues).toHaveLength(1);
    expect(server.calls()).toBe(3);
    const json = JSON.stringify(error);
    expect(JSON.parse(json)).toMatchObject({ status: 502 });
    expect(json).not.toContain("api.test");
  });

  it("F-028: response transforms apply to error bodies before schema.error; the wire body stays readable", async () => {
    const server = answering({ status: 400, body: { error_code: "E1" } });
    const error = (await client(server.transport)
      .items.getAll()
      .catch((e: unknown) => e)) as HttpError;
    expect(error.data).toEqual({ errorCode: "E1" });
    expect(error.bodyIssues).toBeUndefined();
    expect("bodyIssues" in error).toBe(false);
    expect(error.response!.data).toEqual({ error_code: "E1" });
  });

  it("a transform that cannot handle the body never hides the status", async () => {
    const server = answering({ status: 400, body: { error_code: "a", errorCode: "b" } });
    await expect(client(server.transport).items.getAll()).rejects.toMatchObject({ status: 400 });
  });

  it("without the edition a mismatch is still a SchemaValidationError on the wire body", async () => {
    const server = answering({ status: 400, body: { error_code: "E1" } });
    await expect(client(server.transport, false).items.getAll()).rejects.toBeInstanceOf(
      SchemaValidationError,
    );
  });

  it("F-058: a missing mock record is an HttpError 404, for builtins and handlers", async () => {
    const mocked = (edition?: "next") =>
      defineApi({
        baseURL,
        ...(edition ? { edition } : {}),
        resources: {
          users: {
            path: "/users",
            mock: [{ id: 1, name: "Ada" }],
            operations: {
              preset: "all",
              promote: {
                method: "POST",
                path: "/:id/promote",
                hasBody: false,
                mock: ({ store, params }) => store.get(Number(params.id)),
              },
            },
          },
        },
      }).users;
    const users = mocked("next");
    for (const call of [
      () => users.getById(9),
      () => users.delete(9),
      () => users.update(9, { name: "x" }),
      () => users.promote({ params: { id: 9 } }),
    ]) {
      const error = await call().catch((e: unknown) => e);
      expect(isHttpError(error) && error.status === 404).toBe(true);
      expect(isMockError(error)).toBe(true);
    }
    const duplicate = await users.create({ id: 1, name: "x" }).catch((e: unknown) => e);
    expect(duplicate).toBeInstanceOf(MockError);
    const old = await mocked()
      .getById(9)
      .catch((e: unknown) => e);
    expect(old).toBeInstanceOf(MockError);
    expect(isHttpError(old)).toBe(false);
  });
});

describe('edition "next": no content is undefined (F-053)', () => {
  const none = () => new Response(null, { status: 204 });
  const build = (edition: "next" | undefined, schema?: object, mock = false) =>
    defineApi({
      baseURL,
      transport: fetching(none),
      ...(edition ? { edition } : {}),
      resources: {
        jobs: {
          path: "/jobs",
          ...(mock ? { mock: [{ id: 1 }] } : {}),
          operations: {
            preset: "all",
            poll: {
              path: "/poll",
              ...(schema ? { schema } : {}),
              ...(mock ? { mock: () => {} } : {}),
            },
            run: { kind: "read", run: (ctx: { request: () => Promise<unknown> }) => ctx.request() },
          },
        },
      },
    } as never) as unknown as {
      jobs: Record<string, (...args: unknown[]) => Promise<unknown>>;
    };

  it("is undefined with and without a schema, for functions, mocks and full responses", async () => {
    expect(await build("next").jobs.poll!()).toBeUndefined();
    expect(await build("next").jobs.run!()).toBeUndefined();
    expect(await build("next", undefined, true).jobs.poll!()).toBeUndefined();
    expect(await build("next").jobs.poll!({ full: true })).toMatchObject({
      status: 204,
      data: undefined,
    });
    expect(await build("next", { response: emptyResponse }).jobs.poll!()).toBeUndefined();
    expect(await build("next").jobs.delete!(1)).toBeUndefined();
    expect(await build(undefined).jobs.poll!()).toBeNull();
  });

  it("a nullable schema accepts it and answers with its own null; others still refuse it", async () => {
    const row = z.object({ id: z.number() });
    expect(await build("next", { response: row.nullable() }).jobs.poll!()).toBeNull();
    expect(await build("next", { response: row.nullish() }).jobs.poll!()).toBeUndefined();
    await expect(build("next", { response: row }).jobs.poll!()).rejects.toThrow(/response schema/);
    await expect(build(undefined, { response: row.nullable() }).jobs.poll!()).rejects.toThrow(
      /response schema/,
    );
  });

  it("a builtin that promises a record still fails; getBy still says null", async () => {
    await expect(build("next").jobs.getById!(1)).rejects.toThrow(ResponseShapeError);
    expect(await build("next").jobs.getBy!("id", 1)).toBeNull();
  });
});

describe('edition "next": default response limit (F-038)', () => {
  const MB = 1024 * 1024;
  const text = "x".repeat(10 * MB);
  const build = (config: object, op: object = {}, edition: "next" | false = "next") =>
    defineApi({
      baseURL,
      ...(edition ? { edition } : {}),
      transport: fetching(
        () =>
          new Response(JSON.stringify(text), { headers: { "content-type": "application/json" } }),
      ),
      ...config,
      resources: { big: { path: "/big", operations: { read: op } } },
    } as never) as unknown as { big: { read: (o?: object) => Promise<unknown> } };

  it("stops JSON and text above 10 MB with RESPONSE_TOO_LARGE", async () => {
    for (const responseType of ["json", "auto", "text"]) {
      const error = await build({}, { responseType })
        .big.read()
        .catch((e: unknown) => e);
      expect(error).toMatchObject({ violations: [{ code: "RESPONSE_TOO_LARGE", limit: 10 * MB }] });
    }
  });

  it("leaves binary, streams, explicit limits, false and older clients alone", async () => {
    await expect(build({}, { responseType: "blob" }).big.read()).resolves.toBeInstanceOf(Blob);
    await expect(build({ maxResponseSize: 20 * MB }).big.read()).resolves.toBe(text);
    await expect(build({ maxResponseSize: false }).big.read()).resolves.toBe(text);
    await expect(
      build({ maxResponseSize: 5 }, { maxResponseSize: false }).big.read(),
    ).resolves.toBe(text);
    await expect(build({}).big.read({ maxResponseSize: 20 * MB })).resolves.toBe(text);
    await expect(build({}, {}, false).big.read()).resolves.toBe(text);
    await expect(
      build({ maxResponseSize: 5 }).big.read({ maxResponseSize: 20 * MB }),
    ).rejects.toThrow(/can only lower/);
  });
});

it('schema.response on a resource warns once in edition "next" only', () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const entity = z.object({ id: z.number() });
  const make = (name: string, edition?: "next") =>
    defineApi({
      baseURL,
      ...(edition ? { edition } : {}),
      resources: { [name]: { path: "/r", schema: { response: entity } } },
    });
  make("legacyRow");
  expect(warn).not.toHaveBeenCalled();
  make("nextRow", "next");
  make("nextRow", "next");
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls[0]![0]).toContain("schema.entity");
  warn.mockRestore();
});

describe('edition "next": schema.input after request middleware', () => {
  const client = (edition: { edition?: "next" }) => {
    const { transport, calls } = answering({ body: { id: 1, name: "a" } });
    const api = defineApi({
      baseURL,
      transport,
      ...edition,
      middleware: { onRequest: [(request) => ({ ...request, body: { name: 5 } })] },
      resources: { users: { path: "/users", schema: { input: z.object({ name: z.string() }) } } },
    });
    return {
      create: () => (api.users.create as (body: object) => Promise<unknown>)({ name: "a" }),
      calls,
    };
  };

  it("checks the body that a hook put in place, as schema.body does", async () => {
    const next = client({ edition: "next" });
    await expect(next.create()).rejects.toMatchObject({ phase: "body" });
    expect(next.calls()).toBe(0);
    const before = client({});
    await before.create();
    expect(before.calls()).toBe(1);
  });
});
