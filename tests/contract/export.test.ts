import { defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { exportClient, exportOpenApi, validateProfile } from "@apixa/contract";
import { BUILTIN_CONVENTIONS } from "@apixa/core";
import { describeApi } from "@apixa/core";
import { createFakeTransport } from "../helpers/fake-transport.js";

const User = z.object({ id: z.string(), name: z.string().max(80) });
const NewUser = z.object({ name: z.string().max(80) });
const Search = z.object({ q: z.string().max(80), limit: z.number().int().optional() });
const NotFound = z.object({ missing: z.string().max(80) });
const Problem = z.object({ title: z.string().max(200) });
const transport = createFakeTransport(() => ({ body: {} }));

function api(extra: Record<string, unknown> = {}, resource: Record<string, unknown> = {}) {
  return defineApi({
    baseURL: "https://api.example.com/v1",
    transport,
    ...extra,
    resources: {
      users: {
        path: "/users",
        schema: { response: User, error: { 404: NotFound, default: Problem } },
        operations: {
          getAll: true,
          getById: true,
          create: { schema: { body: NewUser } },
          delete: true,
          search: {
            method: "GET",
            path: "/search",
            schema: { query: Search, response: z.array(User), error: false },
          },
        },
        ...resource,
      },
    },
  } as never);
}

const overlay = { info: { title: "Users API", version: "1.0.0" } };
const run = (client: object, extra: Parameters<typeof exportClient>[1] = overlay) =>
  exportClient(client, extra);
const codes = (result: { diagnostics: readonly { code: string }[] }) =>
  result.diagnostics.map((d) => d.code);

describe("exportOpenApi: a defineApi() definition becomes an OpenAPI 3.1 document", () => {
  it("exports paths, parameters, bodies, responses and per-status errors", () => {
    const { document, diagnostics } = run(api());
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(document).toMatchObject({
      openapi: "3.1.0",
      info: { title: "Users API", version: "1.0.0" },
      servers: [{ url: "https://api.example.com/v1" }],
      "x-apixa": { profile: "1.0.0", resources: { users: { path: "/users" } } },
    });
    const paths = document!.paths as Record<string, Record<string, any>>;
    expect(Object.keys(paths).sort()).toEqual(["/users", "/users/search", "/users/{id}"]);
    const getById = paths["/users/{id}"]!.get;
    expect(getById.operationId).toBe("users_getById");
    expect(getById["x-apixa"]).toEqual({ resource: "users", builtin: "getById" });
    expect(getById.parameters).toEqual([
      { name: "id", in: "path", required: true, schema: { type: "string" } },
    ]);
    expect(getById.responses["2XX"].content["application/json"].schema).toMatchObject({
      type: "object",
      required: ["id", "name"],
    });
    expect(Object.keys(getById.responses).sort()).toEqual(["2XX", "404", "default"]);
    expect(getById.responses["404"].content["application/json"].schema.required).toEqual([
      "missing",
    ]);
  });

  it("exports a request body, a list response, and a query as parameters", () => {
    const paths = run(api()).document!.paths as Record<string, Record<string, any>>;
    expect(paths["/users"]!.post.requestBody.required).toBe(true);
    expect(paths["/users"]!.get.responses["2XX"].content["application/json"].schema).toMatchObject({
      type: "array",
    });
    const search = paths["/users/search"]!.get;
    expect(search["x-apixa"]).toEqual({ resource: "users", name: "search" });
    expect(search.parameters).toEqual([
      { name: "q", in: "query", required: true, schema: { type: "string", maxLength: 80 } },
      {
        name: "limit",
        in: "query",
        schema: { type: "integer", minimum: -9007199254740991, maximum: 9007199254740991 },
      },
    ]);
    // `error: false` turns every error off, so no error response is declared
    expect(Object.keys(search.responses)).toEqual(["2XX"]);
  });

  it("carries licence, contact and a security scheme from the overlay into a document the import profile accepts", () => {
    const { document, diagnostics } = run(api(), {
      info: {
        title: "Users API",
        version: "1.0.0",
        license: { name: "MIT", identifier: "MIT" },
        contact: { name: "Support", email: "support@acme.test" },
        termsOfService: "https://acme.test/terms",
      },
      securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
      security: [{ bearer: [] }],
    });
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(document).toMatchObject({
      info: { license: { identifier: "MIT" }, contact: { email: "support@acme.test" } },
      security: [{ bearer: [] }],
      components: { securitySchemes: { bearer: { scheme: "bearer" } } },
    });
  });

  it("uses the overlay for metadata and the success status, and nothing else", () => {
    const { document } = run(api(), {
      ...overlay,
      operations: {
        "users.create": { status: "201", summary: "Create a user", tags: ["users"] },
        "users.delete": { deprecated: true },
      },
      securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
      security: [{ bearer: [] }],
    });
    const paths = document!.paths as Record<string, Record<string, any>>;
    expect(Object.keys(paths["/users"]!.post.responses)).toContain("201");
    expect(paths["/users"]!.post.summary).toBe("Create a user");
    expect(paths["/users/{id}"]!.delete.deprecated).toBe(true);
    expect(document!.security).toEqual([{ bearer: [] }]);
    expect(JSON.stringify(document)).not.toContain("x-token");
  });

  it("leaves out the client strategies and builtins it cannot describe, with a warning each", () => {
    const { diagnostics } = run(api());
    const warned = diagnostics.filter((d) => d.severity === "warning");
    expect(warned.map((d) => d.code)).toEqual(expect.arrayContaining(["APX301", "APX302"]));
    expect(warned.every((d) => d.pointer.startsWith("/resources/users/operations/"))).toBe(true);
    expect(diagnostics.some((d) => d.pointer.endsWith("/getBy"))).toBe(false);
  });

  it("passes its own output through the import profile, in secure mode", () => {
    const { document } = run(api());
    expect(
      validateProfile(document, { builtins: BUILTIN_CONVENTIONS, secure: true }).filter(
        (d) => d.severity === "error",
      ),
    ).toEqual([]);
  });
});

describe("exportOpenApi: what cannot be exported is reported, never dropped", () => {
  it("refuses a function operation, and `skip` leaves it out on purpose", () => {
    const client = api(
      {},
      {
        operations: {
          getAll: true,
          getById: true,
          ping: { kind: "read", run: () => Promise.resolve("pong") },
        },
      },
    );
    const refused = run(client);
    expect(refused.document).toBeUndefined();
    expect(refused.diagnostics.find((d) => d.code === "APX300")).toMatchObject({
      pointer: "/resources/users/operations/ping",
    });
    expect(run(client, { ...overlay, skip: ["users.ping"] }).document).toBeDefined();
  });

  it("refuses a custom operation with a body but no runtime body schema", () => {
    const client = api(
      {},
      {
        operations: { getAll: true, getById: true, archive: { method: "POST", path: "/archive" } },
      },
    );
    const result = run(client);
    expect(result.document).toBeUndefined();
    expect(
      result.diagnostics.find((d) => d.code === "APX301" && d.severity === "error"),
    ).toMatchObject({
      pointer: "/resources/users/operations/archive",
    });
  });

  it("refuses a wire hazard unless the overlay accepts it", () => {
    const client = api({ response: { unwrap: "data" } });
    expect(codes(run(client))).toContain("APX303");
    expect(run(client).document).toBeUndefined();
    expect(run(client, { ...overlay, acceptWireHazards: true }).document).toBeDefined();
  });

  it("refuses key transforms, which rename the wire", () => {
    const client = api({ transforms: { response: { keys: "camelCase" } } });
    expect(codes(run(client))).toContain("APX303");
  });

  it("names a resource that has only a TypeScript type, instead of guessing a schema", () => {
    const client = defineApi({
      baseURL: "https://api.example.com",
      transport,
      resources: { things: { path: "/things", operations: { getAll: true, getById: true } } },
    } as never);
    const result = run(client);
    const found = result.diagnostics.filter((d) => d.code === "APX301");
    expect(found.map((d) => d.pointer)).toEqual(
      expect.arrayContaining(["/resources/things/operations/getAll"]),
    );
    // only `delete` needs no schema, so it is the one operation that is exported
    expect(Object.keys((result.document?.paths ?? {}) as object)).toEqual(["/things/{id}"]);
  });

  it("refuses a schema with a Date, and a transform: they have no JSON Schema form", () => {
    const withDate = api(
      {},
      {
        schema: { response: z.object({ at: z.date() }) },
        operations: { getAll: true, getById: true },
      },
    );
    const result = run(withDate);
    expect(result.document).toBeUndefined();
    expect(codes(result)).toContain("APX304");
  });

  it("leaves readOnly and writeOnly out with a warning: each exported schema is one direction", () => {
    const client = api(
      {},
      {
        schema: {
          response: z.object({ id: z.string().meta({ readOnly: true } as never) }),
        },
        operations: { getAll: true, getById: true },
      },
    );
    const result = run(client);
    expect(codes(result)).toContain("APX305");
    expect(JSON.stringify(result.document)).toContain('"id"');
    expect(JSON.stringify(result.document)).not.toContain("readOnly");
  });

  it("exports the formats whose pattern Zod writes in a form the profile refuses", () => {
    const Host = z.object({
      mail: z.email().max(80),
      v4: z.ipv4().max(20),
      v6: z.ipv6().max(50),
      own: z.email({ pattern: /@corp[.]com$/ }).max(80),
      day: z.iso.date().max(12),
    });
    const result = run(
      api({}, { schema: { response: Host }, operations: { getAll: true, getById: true } }),
    );
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const message = result.diagnostics.find((d) => d.code === "APX320")!.message;
    expect(message).toContain("format email, ipv6 is left out");
    const properties = (result.document as any).paths["/users/{id}"].get.responses["2XX"].content[
      "application/json"
    ].schema.properties;
    expect(properties.mail).toEqual({ type: "string", format: "email", maxLength: 80 });
    expect(properties.v6).toEqual({ type: "string", format: "ipv6", maxLength: 50 });
    // A pattern the profile accepts says more than the format, and stays.
    expect(properties.own.pattern).toBe("@corp[.]com$");
    expect(properties.day.pattern).toBeTypeOf("string");
  });

  it("refuses an unconstrained schema (an empty JSON Schema validates nothing)", () => {
    const empty = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: (value: unknown) => ({ value }),
        jsonSchema: { input: () => ({}), output: () => ({}) },
      },
    };
    const client = api(
      {},
      { schema: { response: empty }, operations: { getAll: true, getById: true } },
    );
    expect(codes(run(client))).toContain("APX306");
  });

  it("refuses a schema from a library without Standard JSON Schema", () => {
    const old = {
      "~standard": { version: 1, vendor: "old", validate: (value: unknown) => ({ value }) },
    };
    const client = api(
      {},
      { schema: { response: old }, operations: { getAll: true, getById: true } },
    );
    expect(run(client).diagnostics.find((d) => d.code === "APX304")?.message).toContain("old");
  });

  it("refuses `false` for a status while a wider entry would validate it (APX312)", () => {
    const client = api(
      {},
      {
        operations: {
          getAll: true,
          getById: { schema: { error: { 404: false, default: Problem } } },
        },
      },
    );
    const result = run(client);
    expect(result.document).toBeUndefined();
    expect(result.diagnostics.find((d) => d.code === "APX312")?.pointer).toBe(
      "/resources/users/operations/getById/schema/error/404",
    );
    const alone = api(
      {},
      {
        schema: { response: User },
        operations: { getAll: true, getById: { schema: { error: { 404: false } } } },
      },
    );
    expect(codes(run(alone))).not.toContain("APX312");
  });

  it("refuses a paginated operation: its wire envelope is not a schema (APX313)", () => {
    const client = api({}, { paginationConfig: { strategy: "page" } });
    const result = run(client);
    expect(result.document).toBeUndefined();
    expect(result.diagnostics.find((d) => d.code === "APX313")?.pointer).toBe(
      "/resources/users/operations/getAll",
    );
    expect(run(client, { ...overlay, skip: ["users.getAll"] }).document).toBeDefined();
  });

  it("refuses a response that is not JSON, instead of exporting a bodiless success (APX314)", () => {
    const client = api(
      {},
      {
        operations: {
          getAll: true,
          getById: true,
          report: {
            method: "GET",
            path: "/report",
            responseType: "text",
            schema: { error: false },
          },
        },
      },
    );
    const result = run(client);
    expect(result.document).toBeUndefined();
    expect(result.diagnostics.find((d) => d.code === "APX314")?.pointer).toBe(
      "/resources/users/operations/report",
    );
  });

  it("refuses an operation that may send multipart, because the resource has file fields (APX315)", () => {
    const client = api({}, { fileFields: ["avatar"] });
    const result = run(client);
    expect(result.document).toBeUndefined();
    expect(result.diagnostics.filter((d) => d.code === "APX315").length).toBeGreaterThan(0);
  });

  it("refuses an array query parameter when the query array format is not the default (APX316)", () => {
    const tags = z.object({ tag: z.array(z.string().max(20)).max(10) });
    const operations = {
      getAll: true,
      getById: true,
      byTag: { method: "GET", path: "/by-tag", schema: { query: tags, response: z.array(User) } },
    };
    const comma = api({ queryArrayFormat: "comma" }, { operations });
    expect(codes(run(comma))).toContain("APX316");
    expect(codes(run(api({}, { operations })))).not.toContain("APX316");
  });

  it("refuses a query schema that is not an object", () => {
    const client = api(
      {},
      {
        operations: {
          getAll: true,
          getById: true,
          list: {
            method: "GET",
            path: "/list",
            schema: { query: z.string(), response: z.array(User) },
          },
        },
      },
    );
    expect(codes(run(client))).toContain("APX307");
  });

  it("refuses a builtin that does not use its conventional method or path", () => {
    const client = api({}, { operations: { getAll: true, getById: { path: "/by/:id" } } });
    expect(codes(run(client))).toContain("APX311");
  });

  it("warns that info is a placeholder when no overlay is given", () => {
    const result = exportClient(api(), {});
    expect(result.diagnostics.find((d) => d.code === "APX310")?.severity).toBe("warning");
    expect((result.document as any).info).toEqual({ title: "API", version: "0.0.0" });
  });

  it("exports from a description directly, and the result is plain JSON data", () => {
    const { document } = exportOpenApi(describeApi(api()), overlay);
    expect(JSON.parse(JSON.stringify(document))).toEqual(document);
  });
});

describe("exportOpenApi: named and recursive schemas become components", () => {
  const Author = z.object({ id: z.string(), name: z.string().max(80) }).meta({ id: "Author" });
  const Tree = z.object({
    id: z.string(),
    get children() {
      return z.array(Tree);
    },
  });
  const Post = z
    .object({
      id: z.string(),
      by: Author,
      get replies() {
        return z.array(Post);
      },
    })
    .meta({ id: "Post" });
  const client = () =>
    defineApi({
      baseURL: "https://api.example.com",
      transport,
      resources: {
        posts: {
          path: "/posts",
          schema: { entity: Post },
          operations: {
            getAll: true,
            getById: true,
            create: { schema: { body: z.object({ by: Author }) } },
            author: {
              path: "/author",
              schema: {
                response: Author,
                query: z.object({ q: z.string().max(9) }).meta({ id: "Query" }),
              },
            },
          },
        },
        nodes: {
          path: "/nodes",
          schema: { entity: Tree },
          operations: {
            getAll: true,
            getById: true,
            forest: { path: "/forest", schema: { response: z.object({ of: Tree }) } },
          },
        },
      },
    } as never);

  it("names each once, keeps requests and responses apart, and every reference resolves", () => {
    const { document, diagnostics } = run(client());
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const { schemas } = document!.components as { schemas: Record<string, any> };
    // Zod counts unnamed recursive schemas, so those are named after the first operation that needs them.
    expect(Object.keys(schemas).sort()).toEqual([
      "Author",
      "AuthorRequest",
      "Post",
      "nodes_forest_schema0",
      "nodes_getAll",
    ]);
    expect(schemas.Post.properties.replies.items).toEqual({ $ref: "#/components/schemas/Post" });
    expect(schemas.Post.properties.by).toEqual({ $ref: "#/components/schemas/Author" });
    expect(schemas.nodes_getAll.properties.children.items).toEqual({
      $ref: "#/components/schemas/nodes_getAll",
    });
    const text = JSON.stringify(document);
    expect(text).not.toMatch(/\$defs|"\$ref":"#"/);
    for (const [, name] of text.matchAll(/#\/components\/schemas\/([^"]+)/g))
      expect(schemas).toHaveProperty([name!]);
    const { parameters } = (document!.paths as any)["/posts/author"].get;
    expect(parameters).toEqual([
      { name: "q", in: "query", required: true, schema: { type: "string", maxLength: 9 } },
    ]);
    expect(run(client()).document).toEqual(document);
  });

  it("gives two different schemas with one name two components, and leaves no unused one", () => {
    const entity = (field: string) => z.object({ [field]: z.string() }).meta({ id: "Thing" });
    const { document } = run(
      defineApi({
        baseURL: "https://api.example.com",
        transport,
        resources: {
          a: {
            path: "/a",
            schema: { entity: entity("x") },
            operations: { getById: true, create: true },
          },
          b: { path: "/b", schema: { entity: entity("y") }, operations: { getById: true } },
        },
      } as never),
    );
    const { schemas } = document!.components as { schemas: Record<string, any> };
    expect(
      Object.entries(schemas).map(([name, s]) => [name, ...Object.keys(s.properties)]),
    ).toEqual([
      ["Thing", "x"],
      ["Thing_2", "y"],
    ]);
  });
});
