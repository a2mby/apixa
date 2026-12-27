import {
  ConfigError,
  defineApi,
  defineApis,
  describeApi,
  type ApiDescription,
  type DeclarativeOperationDescription,
} from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeTransport } from "../helpers/fake-transport.js";

const User = z.object({ id: z.string(), name: z.string() });
const NewUser = z.object({ name: z.string() });
const Search = z.object({ q: z.string().optional() });
const Problem = z.object({ message: z.string() });
const NotFound = z.object({ missing: z.string() });
const transport = createFakeTransport(() => ({ body: {} }));

function declarative(
  description: ApiDescription,
  resource: string,
  operation: string,
): DeclarativeOperationDescription {
  const found = description.resources[resource]?.operations[operation];
  if (found?.source !== "declarative")
    throw new Error(`${resource}.${operation} is not declarative`);
  return found;
}

function build() {
  return defineApi({
    baseURL: "https://api.example.com/v1",
    transport,
    resources: {
      users: {
        path: "/users",
        schema: { response: User, error: { 404: NotFound, default: Problem } },
        operations: {
          getAll: true,
          getById: true,
          create: { schema: { body: NewUser }, idempotency: true },
          delete: true,
          search: {
            method: "GET",
            path: "/search",
            schema: { query: Search, response: z.array(User), error: { 404: false } },
          },
          export: {
            method: "GET",
            path: "/:id/export",
            responseType: "text",
            schema: { error: false },
          },
          ping: { kind: "read", run: () => Promise.resolve("pong") },
        },
      },
    },
  } as never);
}

describe("describeApi", () => {
  it("describes the root and the resource", () => {
    const description = describeApi(build());
    expect(description.version).toBe(1);
    expect(description.baseURL).toBe("https://api.example.com/v1");
    expect(description.queryArrayFormat).toBe("repeat");
    const users = description.resources.users!;
    expect(users).toMatchObject({
      name: "users",
      path: "/users",
      idKey: "id",
      mocked: false,
      fileFields: [],
    });
    expect(users.entity).toBe(User);
    // Declared operations are added to the default builtins; both are described.
    expect(Object.keys(users.operations)).toEqual(
      expect.arrayContaining(["getAll", "getById", "create", "delete", "search", "export", "ping"]),
    );
    expect(users.operations.update).toMatchObject({ builtin: true, method: "PUT" });
  });

  it("describes builtin operations with their resolved method, path and entity mode", () => {
    const description = describeApi(build());
    expect(declarative(description, "users", "getAll")).toMatchObject({
      builtin: true,
      kind: "read",
      method: "GET",
      path: "/users",
      pathParams: [],
      hasBody: false,
    });
    expect(declarative(description, "users", "getAll").schema.entity).toEqual({
      schema: User,
      mode: "list",
    });
    expect(declarative(description, "users", "getById")).toMatchObject({
      method: "GET",
      path: "/users/:id",
      pathParams: ["id"],
    });
    expect(declarative(description, "users", "getById").schema.entity?.mode).toBe("entity");
    expect(declarative(description, "users", "delete")).toMatchObject({
      kind: "write",
      method: "DELETE",
      path: "/users/:id",
      hasBody: false,
    });
  });

  it("keeps the explicit body schema, the entity schema and the idempotency header apart", () => {
    const create = declarative(describeApi(build()), "users", "create");
    expect(create).toMatchObject({ method: "POST", hasBody: true, kind: "write" });
    expect(create.schema.body).toBe(NewUser);
    expect(create.schema.response).toBeUndefined();
    expect(create.schema.entity).toEqual({ schema: User, mode: "entity" });
    expect(create.idempotency).toEqual({ header: "Idempotency-Key" });
  });

  it("describes a custom declarative operation, an explicit result schema and no entity", () => {
    const search = declarative(describeApi(build()), "users", "search");
    expect(search).toMatchObject({ builtin: false, method: "GET", path: "/users/search" });
    expect(search.schema.query).toBe(Search);
    expect(search.schema.response).toBeDefined();
    expect(search.schema.entity).toBeUndefined();
    const exported = declarative(describeApi(build()), "users", "export");
    expect(exported).toMatchObject({
      path: "/users/:id/export",
      pathParams: ["id"],
      responseType: "text",
    });
  });

  it("reports the resolved error schemas per operation and the resource's own", () => {
    const description = describeApi(build());
    expect(description.resources.users!.error).toEqual({ 404: NotFound, default: Problem });
    expect(declarative(description, "users", "getById").schema.error).toEqual({
      404: NotFound,
      default: Problem,
    });
    expect(declarative(description, "users", "search").schema.error).toEqual({
      404: false,
      default: Problem,
    });
  });

  it("reports a function operation as opaque", () => {
    const ping = describeApi(build()).resources.users!.operations.ping!;
    expect(ping).toEqual({ source: "function", name: "ping", builtin: false, kind: "read" });
  });

  it("hands back the schema objects the caller passed", () => {
    const description = describeApi(build());
    expect(declarative(description, "users", "create").schema.body).toBe(NewUser);
    expect(description.resources.users!.entity).toBe(User);
  });

  it("reports pagination by strategy name", () => {
    const api = defineApi({
      baseURL: "https://api.example.com",
      transport,
      resources: {
        users: {
          path: "/users",
          paginationConfig: { strategy: "page" },
          operations: { getAll: true, getById: true },
        },
      },
    } as never);
    const description = describeApi(api);
    expect(declarative(description, "users", "getAll").pagination).toEqual({ strategy: "page" });
    expect(declarative(description, "users", "getById").pagination).toBeUndefined();
  });

  it("flags every wire hazard and nothing else", () => {
    const plain = declarative(describeApi(build()), "users", "getAll").wire;
    expect(plain).toEqual({
      unwrap: false,
      parse: false,
      validate: false,
      requestKeys: false,
      responseKeys: false,
      query: false,
    });
    const api = defineApi({
      baseURL: "https://api.example.com",
      transport,
      response: {
        unwrap: "data",
        parse: (value: unknown) => value,
        validate: (value: unknown) => value,
      },
      transforms: { request: { keys: "snake_case" }, response: { keys: "camelCase" } },
      resources: { users: { path: "/users", operations: { getAll: true } } },
    } as never);
    expect(declarative(describeApi(api), "users", "getAll").wire).toEqual({
      unwrap: true,
      parse: true,
      validate: true,
      requestKeys: true,
      responseKeys: true,
      query: false,
    });
  });

  it("resolves inherited settings once, from the root down", () => {
    const api = defineApi({
      baseURL: "https://api.example.com",
      transport,
      transforms: { response: { keys: "camelCase" } },
      resources: {
        users: {
          path: "/users",
          operations: {
            getAll: true,
            getById: { transforms: { request: { keys: "snake_case" } } },
          },
        },
        teams: { path: "/teams", operations: { getAll: true } },
      },
    } as never);
    const description = describeApi(api);
    expect(declarative(description, "users", "getAll").wire.responseKeys).toBe(true);
    expect(declarative(description, "teams", "getAll").wire.responseKeys).toBe(true);
    expect(declarative(description, "users", "getById").wire.requestKeys).toBe(true);
    expect(declarative(description, "users", "getAll").wire.requestKeys).toBe(false);
  });

  it("describes a mocked resource like a live one, with only `mocked` and idKey source different", () => {
    const resources = (mock: boolean) => ({
      users: {
        path: "/users",
        schema: { response: User },
        operations: { getAll: true, getById: true },
        ...(mock ? { mock: [{ id: "1", name: "Ada" }] } : {}),
      },
    });
    const live = describeApi(
      defineApi({
        baseURL: "https://api.example.com",
        transport,
        resources: resources(false),
      } as never),
    );
    const mocked = describeApi(
      defineApi({ baseURL: "https://api.example.com", resources: resources(true) } as never),
    );
    expect(mocked.resources.users!.mocked).toBe(true);
    expect(live.resources.users!.mocked).toBe(false);
    expect({ ...mocked.resources.users!, mocked: false }).toEqual(live.resources.users);
    expect(JSON.stringify(mocked)).not.toContain("Ada");
  });

  it("names the file fields of a resource", () => {
    const api = defineApi({
      baseURL: "https://api.example.com",
      transport,
      resources: {
        a: { path: "/a", fileFields: ["avatar", "cv"] },
        b: { path: "/b", fileFields: { photo: {} } },
      },
    } as never);
    const description = describeApi(api);
    expect(description.resources.a!.fileFields).toEqual(["avatar", "cv"]);
    expect(description.resources.b!.fileFields).toEqual(["photo"]);
  });

  it("describes each client of a collection on its own", () => {
    const apis = defineApis({
      one: {
        baseURL: "https://one.example.com",
        transport,
        resources: { users: { path: "/users" } },
      },
      two: {
        baseURL: "https://two.example.com/api",
        transport,
        resources: { teams: { path: "/teams" } },
      },
    }) as unknown as Record<string, object>;
    expect(describeApi(apis.one!).baseURL).toBe("https://one.example.com");
    expect(describeApi(apis.two!).baseURL).toBe("https://two.example.com/api");
    expect(Object.keys(describeApi(apis.one!).resources)).toEqual(["users"]);
    expect(Object.keys(describeApi(apis.two!).resources)).toEqual(["teams"]);
  });

  it("is frozen at every level and the same object on every call", () => {
    const api = build();
    const description = describeApi(api);
    expect(describeApi(api)).toBe(description);
    expect(Object.isFrozen(description)).toBe(true);
    expect(Object.isFrozen(description.resources)).toBe(true);
    expect(Object.isFrozen(description.resources.users)).toBe(true);
    expect(Object.isFrozen(description.resources.users!.operations)).toBe(true);
    const getAll = declarative(description, "users", "getAll");
    expect(Object.isFrozen(getAll)).toBe(true);
    expect(Object.isFrozen(getAll.schema)).toBe(true);
    expect(Object.isFrozen(getAll.wire)).toBe(true);
    expect(Object.isFrozen(description.resources.users!.error)).toBe(true);
  });

  it("rejects an object Apixa did not build, and a resource client", () => {
    expect(() => describeApi({})).toThrow(ConfigError);
    expect(() => describeApi(Object.freeze({ users: {} }))).toThrow(ConfigError);
    const api = build() as unknown as { users: object };
    expect(() => describeApi(api.users)).toThrow(ConfigError);
  });

  it("does not leak credentials in the base URL", () => {
    const api = defineApi({
      baseURL: "https://user:s3cret@api.example.com/v1",
      transport,
      resources: { users: { path: "/users" } },
    } as never);
    const description = describeApi(api);
    expect(description.baseURL).toBe("https://api.example.com/v1");
    expect(JSON.stringify(description)).not.toContain("s3cret");
  });

  it("keeps a relative base URL as written, without a trailing slash", () => {
    const api = defineApi({
      baseURL: "/api/",
      transport,
      resources: { users: { path: "/users" } },
    } as never);
    expect(describeApi(api).baseURL).toBe("/api/");
  });

  it("carries no function, transport, header value, middleware or token, anywhere", () => {
    const api = defineApi({
      baseURL: "https://api.example.com",
      transport,
      headers: { Authorization: "Bearer top-secret-token", "X-Api-Key": "key-123" },
      response: { unwrap: () => null, parse: (value: unknown) => value },
      middleware: { onRequest: [(request: unknown) => request] },
      resources: {
        users: {
          path: "/users",
          headers: { "X-Resource": "resource-secret" },
          mock: [{ id: "1", password: "mock-secret" }],
          schema: { response: User },
          operations: {
            getAll: true,
            create: { idempotency: true },
            ping: { kind: "read", run: () => Promise.resolve(1) },
          },
        },
      },
    } as never);
    const description = describeApi(api);
    const functions: string[] = [];
    const seen = new Set<unknown>();
    const walk = (value: unknown, path: string, insideSchema: boolean) => {
      if (typeof value === "function") {
        // A Standard Schema validator may be callable; it is the caller's own object.
        if (!insideSchema) functions.push(path);
        return;
      }
      if (value === null || typeof value !== "object" || seen.has(value)) return;
      seen.add(value);
      const schema = insideSchema || "~standard" in (value as object);
      for (const [key, child] of Object.entries(value)) walk(child, `${path}.${key}`, schema);
    };
    walk(description, "description", false);
    expect(functions).toEqual([]);
    const text = JSON.stringify(description, (_key, value) =>
      typeof value === "object" && value !== null && "~standard" in value ? "[schema]" : value,
    );
    for (const secret of [
      "top-secret-token",
      "key-123",
      "resource-secret",
      "mock-secret",
      "transport",
    ]) {
      expect(text).not.toContain(secret);
    }
  });
});
