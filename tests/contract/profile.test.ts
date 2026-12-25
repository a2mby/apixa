// The contract profile as a rejection table: every construct the profile does not map to Core is REJECTED with a stable
// diagnostic code (or, for documentation-only facts, reported as a warning). This file is the regression suite for
// "never silently ignore contract information" and for the PR #168 review findings.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BUILTIN_CONVENTIONS } from "@apixa/core";
import { planContract, validateContract } from "@apixa/contract";
import {
  PROFILE_RULES,
  errorsOf,
  formatDiagnostic,
  patternProblem,
  validateProfile as validateProfileUnchecked,
} from "@apixa/contract";
import type { ProfileCode, ProfileOptions } from "@apixa/contract";

/** Resolves a pointer, or reports the deepest parent that exists (a missing member is reported at its parent). */
function reaches(doc: unknown, pointer: string): boolean {
  let node: unknown = doc;
  if (pointer === "") return true;
  const segments = pointer.slice(1).split("/");
  for (const raw of segments.slice(0, -1)) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (node === null || typeof node !== "object" || !Object.hasOwn(node, key)) return false;
    node = (node as Record<string, unknown>)[key];
  }
  return node !== null && typeof node === "object";
}

/** The reader under test, with every diagnostic's pointer checked: it names a value or the parent of a missing one. */
function validateProfile(doc: unknown, options?: ProfileOptions) {
  const found = validateProfileUnchecked(doc, options);
  for (const d of found) {
    expect(typeof d.pointer, `${d.code} has a pointer`).toBe("string");
    expect(
      reaches(doc, d.pointer),
      `${d.code} ${d.path} -> "${d.pointer}" reaches the document`,
    ).toBe(true);
  }
  return found;
}

const read = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../contract-spike/fixtures/${name}.apixa.json`, import.meta.url), "utf8"),
  );
const fresh = (name: "store" | "edge" = "store"): any => structuredClone(read(name));
const options: ProfileOptions = { builtins: BUILTIN_CONVENTIONS };
const planOptions = {
  ...options,
  name: "store",
  adapterImport: "../support/standard-schema-adapter.js",
  typesImport: "./store.types.js",
};

const codesOf = (doc: unknown, extra: Partial<ProfileOptions> = {}) =>
  validateProfile(doc, { ...options, ...extra }).map((d) => d.code);

describe("the committed fixtures are valid profile documents", () => {
  it.each(["store", "edge"] as const)("%s: no errors, even in secure mode", (name) => {
    const diagnostics = validateProfile(read(name), { ...options, secure: true });
    expect(errorsOf(diagnostics).map(formatDiagnostic)).toEqual([]);
  });
  it("store has no warnings; edge reports exactly its one documented one", () => {
    expect(validateProfile(read("store"), options)).toEqual([]);
    expect(
      validateProfile(read("edge"), options)
        .map((d) => d.code)
        .sort(),
    ).toEqual(["APX090"]);
  });
});

/** [code, name, mutate]. Every case must produce its code; the suite also asserts every ERROR code has a case. */
const store = (f: (d: any) => void) => (): any => {
  const d = fresh("store");
  f(d);
  return d;
};
const edge = (f: (d: any) => void) => (): any => {
  const d = fresh("edge");
  f(d);
  return d;
};
const op = (d: any, path: string, method: string) => d.paths[path][method];
const withOp = (f: (o: any, d: any) => void) => store((d) => f(op(d, "/users", "get"), d));

const CASES: [ProfileCode, string, () => any][] = [
  ["APX001", "openapi 3.2.0 is not accepted yet", store((d) => (d.openapi = "3.2.0"))],
  ["APX001", "openapi 3.0.3", store((d) => (d.openapi = "3.0.3"))],
  ["APX002", "NaN is not JSON", store((d) => (d.info.title = Number.NaN))],
  ["APX002", "a function is not JSON", store((d) => (d.info.title = () => "x"))],
  [
    "APX003",
    "a prototype-poisoning property name",
    store((d) =>
      Object.defineProperty(d.components.schemas.User.properties, "constructor", {
        value: { type: "string" },
        enumerable: true,
      }),
    ),
  ],
  ["APX004", "an unknown top-level key", store((d) => (d.webhooks = {}))],
  ["APX004", "an execution-policy key on an operation", withOp((o) => (o.retry = 3))],
  ["APX004", "a path item $ref", store((d) => (d.paths["/users"].$ref = "#/paths/~1products"))],
  [
    "APX004",
    "OpenAPI 3.0 `nullable`",
    store((d) => (d.components.schemas.User.properties.name.nullable = true)),
  ],
  [
    "APX005",
    "a dangling schema $ref",
    store(
      (d) => (d.components.schemas.User.properties.role = { $ref: "#/components/schemas/Nope" }),
    ),
  ],
  [
    "APX005",
    "a dangling response $ref",
    withOp((o) => (o.responses["400"] = { $ref: "#/components/responses/Nope" })),
  ],
  [
    "APX006",
    "a schema $ref outside components",
    store((d) => (d.components.schemas.User.properties.role = { $ref: "#/paths/~1users" })),
  ],
  [
    "APX006",
    "a remote $ref",
    store(
      (d) =>
        (d.components.schemas.User.properties.role = { $ref: "https://example.com/role.json" }),
    ),
  ],
  [
    "APX006",
    "a parameter $ref into schemas",
    withOp((o) => (o.parameters = [{ $ref: "#/components/schemas/User" }])),
  ],
  [
    "APX007",
    "a response $ref cycle",
    store((d) => {
      d.components.responses.A = { $ref: "#/components/responses/B" };
      d.components.responses.B = { $ref: "#/components/responses/A" };
      op(d, "/users", "get").responses["400"] = { $ref: "#/components/responses/A" };
    }),
  ],
  [
    "APX007",
    "a schema alias cycle",
    store((d) => {
      d.components.schemas.A = { $ref: "#/components/schemas/B" };
      d.components.schemas.B = { $ref: "#/components/schemas/A" };
    }),
  ],
  [
    "APX010",
    "a path parameter Core cannot write as :name",
    store((d) => {
      d.paths["/users/{user-id}"] = d.paths["/users/{id}"];
      delete d.paths["/users/{id}"];
    }),
  ],
  [
    "APX010",
    "a query string in the path",
    store((d) => (d.paths["/users?x=1"] = d.paths["/users"])),
  ],
  [
    "APX011",
    "two paths that are the same template",
    store((d) => {
      d.paths["/users/{userId}"] = structuredClone(d.paths["/users/{id}"]);
      for (const m of ["get", "put", "delete"]) {
        const o = d.paths["/users/{userId}"][m];
        if (o) o.operationId += "2";
      }
    }),
  ],
  [
    "APX012",
    "a path parameter that is not required",
    store((d) => (d.components.parameters.UserId.required = false)),
  ],
  [
    "APX012",
    "a template parameter with no declaration",
    store((d) => (d.paths["/users/{id}"].parameters = [])),
  ],
  [
    "APX012",
    "a declared path parameter not in the path",
    withOp(
      (o) =>
        (o.parameters = [{ name: "id", in: "path", required: true, schema: { type: "integer" } }]),
    ),
  ],
  [
    "APX020",
    "a duplicate operationId",
    withOp((o, d) => (op(d, "/products", "get").operationId = o.operationId)),
  ],
  [
    "APX020",
    "an operationId with a character no contract name has",
    withOp((o) => (o.operationId = "list users")),
  ],
  ["APX021", "a missing resource hint", withOp((o) => delete o["x-apixa"].resource)],
  ["APX021", "an unknown resource", withOp((o) => (o["x-apixa"].resource = "ghosts"))],
  [
    "APX021",
    "an operation path that only string-prefixes its resource (Bugbot #6)",
    store((d) => {
      d.paths["/usersX"] = {
        get: {
          ...structuredClone(op(d, "/users", "get")),
          operationId: "listUsersX",
          "x-apixa": { resource: "users", name: "listUsersX" },
        },
      };
    }),
  ],
  [
    "APX022",
    "a builtin hint that does not match method + path",
    withOp((o) => (o["x-apixa"].builtin = "getById")),
  ],
  ["APX022", "an unknown builtin", withOp((o) => (o["x-apixa"].builtin = "frobnicate"))],
  [
    "APX023",
    "a component name with a space",
    store((d) => (d.components.schemas["User Name"] = { type: "string" })),
  ],
  [
    "APX023",
    "a component name that becomes a word Core refuses",
    store((d) => (d.components.schemas["_-proto__"] = { type: "string" })),
  ],
  [
    "APX003",
    "a resource named __proto__ (own key)",
    store((d) =>
      Object.defineProperty(d["x-apixa"].resources, "__proto__", {
        value: { path: "/p" },
        enumerable: true,
      }),
    ),
  ],
  [
    "APX023",
    "a resource named preset, a key of Core's own operations object",
    store((d) => (d["x-apixa"].resources.preset = { path: "/presets" })),
  ],
  ["APX023", "an unsafe operation name", withOp((o) => (o["x-apixa"].name = "constructor"))],
  [
    "APX025",
    "two component names that are one TypeScript name",
    store((d) => (d.components.schemas["Api-Error"] = d.components.schemas.Api_Error = {})),
  ],
  [
    "APX085",
    "object keywords on a schema that states no type (Ajv strict mode refuses it)",
    store((d) => delete d.components.schemas.User.type),
  ],
  [
    "APX085",
    "a tuple with no bounds",
    store(
      (d) =>
        (d.components.schemas.Pair = {
          type: "array",
          prefixItems: [{ type: "integer" }, { type: "integer" }],
        }),
    ),
  ],
  [
    "APX024",
    "two operations with one generated name",
    store((d) => {
      op(d, "/users", "get")["x-apixa"] = { resource: "users", name: "same" };
      op(d, "/users", "post")["x-apixa"] = { resource: "users", name: "same" };
    }),
  ],
  [
    "APX024",
    "a custom operation that shadows a builtin name",
    store((d) => (op(d, "/users/{id}/archive", "post")["x-apixa"].name = "getAll")),
  ],
  [
    "APX030",
    "a cookie parameter",
    withOp((o) => (o.parameters = [{ name: "sid", in: "cookie", schema: { type: "string" } }])),
  ],
  [
    "APX031",
    "a header parameter Core cannot send",
    withOp(
      (o) =>
        (o.parameters = [
          { name: "X-Tenant", in: "header", required: true, schema: { type: "string" } },
        ]),
    ),
  ],
  [
    "APX032",
    "query explode:false",
    withOp(
      (o) =>
        (o.parameters = [
          {
            name: "ids",
            in: "query",
            explode: false,
            schema: { type: "array", items: { type: "integer" } },
          },
        ]),
    ),
  ],
  [
    "APX032",
    "query style deepObject",
    withOp(
      (o) =>
        (o.parameters = [
          { name: "f", in: "query", style: "deepObject", schema: { type: "string" } },
        ]),
    ),
  ],
  [
    "APX033",
    "an object-valued query parameter",
    withOp((o) => (o.parameters = [{ name: "f", in: "query", schema: { type: "object" } }])),
  ],
  [
    "APX033",
    "a parameter without a schema",
    withOp((o) => (o.parameters = [{ name: "f", in: "query" }])),
  ],
  [
    "APX033",
    "a boolean path parameter",
    store((d) => (d.components.parameters.UserId.schema = { type: "boolean" })),
  ],
  [
    "APX034",
    "a duplicate parameter in one list",
    withOp(
      (o) =>
        (o.parameters = [
          { name: "q", in: "query", schema: { type: "string" } },
          { name: "q", in: "query", schema: { type: "string" } },
        ]),
    ),
  ],
  [
    "APX035",
    "Idempotency-Key on a GET",
    withOp(
      (o) =>
        (o.parameters = [{ name: "Idempotency-Key", in: "header", schema: { type: "string" } }]),
    ),
  ],
  [
    "APX040",
    "a request body on GET",
    withOp(
      (o) => (o.requestBody = { content: { "application/json": { schema: { type: "object" } } } }),
    ),
  ],
  [
    "APX041",
    "two request media types",
    store(
      (d) =>
        (op(d, "/users", "post").requestBody.content["application/xml"] = {
          schema: { type: "string" },
        }),
    ),
  ],
  [
    "APX041",
    "a form-urlencoded request",
    store(
      (d) =>
        (op(d, "/users", "post").requestBody.content = {
          "application/x-www-form-urlencoded": { schema: { type: "object" } },
        }),
    ),
  ],
  [
    "APX041",
    "a request JSON entry without a schema",
    store((d) => (op(d, "/users", "post").requestBody.content = { "application/json": {} })),
  ],
  [
    "APX042",
    "multipart/form-data",
    store(
      (d) =>
        (op(d, "/users", "post").requestBody.content = {
          "multipart/form-data": { schema: { type: "object" } },
        }),
    ),
  ],
  ["APX050", "a 3xx status", withOp((o) => (o.responses["301"] = { description: "moved" }))],
  ["APX050", "a 1XX range", withOp((o) => (o.responses["1XX"] = { description: "info" }))],
  ["APX050", "a lower-case range", withOp((o) => (o.responses["4xx"] = { description: "bad" }))],
  [
    "APX051",
    "no success response",
    withOp((o) => (o.responses = { "404": { description: "nope" } })),
  ],
  [
    "APX052",
    "200 JSON and 204 empty",
    withOp((o) => (o.responses["204"] = { description: "empty" })),
  ],
  [
    "APX052",
    "200 and 201 with different schemas",
    withOp(
      (o) =>
        (o.responses["201"] = {
          description: "x",
          content: { "application/json": { schema: { type: "string" } } },
        }),
    ),
  ],
  [
    "APX053",
    "a text/plain response",
    withOp((o) => (o.responses["200"].content = { "text/plain": { schema: { type: "string" } } })),
  ],
  [
    "APX053",
    "two response media types",
    withOp((o) => (o.responses["200"].content["application/xml"] = { schema: { type: "string" } })),
  ],
  [
    "APX053",
    "a JSON response without a schema",
    withOp((o) => (o.responses["200"].content = { "application/json": {} })),
  ],
  [
    "APX054",
    "`default` as the only response",
    withOp(
      (o) =>
        (o.responses = {
          default: {
            description: "x",
            content: { "application/json": { schema: { type: "string" } } },
          },
        }),
    ),
  ],
  [
    "APX060",
    "a requirement naming an undeclared scheme",
    withOp((o) => (o.security = [{ nope: [] }])),
  ],
  [
    "APX060",
    "an unsupported scheme type",
    store((d) => (d.components.securitySchemes.bearerAuth.type = "magic")),
  ],
  [
    "APX061",
    "an OAuth scope no flow declares",
    edge((d) => (op(d, "/items/{id}/notes", "post").security = [{ oauth: ["notes:delete"] }])),
  ],
  [
    "APX070",
    "x-apixa envelope",
    store((d) => (d["x-apixa"].resources.users.envelope = { unwrap: "data" })),
  ],
  [
    "APX070",
    "x-apixa pagination",
    store((d) => (d["x-apixa"].resources.users.pagination = { strategy: "page" })),
  ],
  [
    "APX071",
    "a templated resource path",
    store((d) => (d["x-apixa"].resources.users.path = "/users/{id}")),
  ],
  ["APX071", "a trailing slash", store((d) => (d["x-apixa"].resources.users.path = "/users/"))],
  [
    "APX071",
    "two resources on one path",
    store((d) => (d["x-apixa"].resources.products.path = "/users")),
  ],
  ["APX071", "an empty idKey", store((d) => (d["x-apixa"].resources.users.idKey = ""))],
  [
    "APX072",
    "a resource no operation uses",
    store((d) => (d["x-apixa"].resources.ghosts = { path: "/ghosts" })),
  ],
  [
    "APX073",
    "an unsupported profile major version",
    store((d) => (d["x-apixa"].profile = "2.0.0")),
  ],
  ["APX073", "the pre-semver profile marker", store((d) => (d["x-apixa"].profile = "1"))],
  [
    "APX080",
    "a draft-07 $schema",
    store((d) => (d.components.schemas.User.$schema = "http://json-schema.org/draft-07/schema#")),
  ],
  [
    "APX081",
    "a property that is readOnly and writeOnly",
    store((d) => {
      d.components.schemas.User.properties.id.readOnly = true;
      d.components.schemas.User.properties.id.writeOnly = true;
    }),
  ],
  [
    "APX082",
    "an unknown format",
    store((d) => (d.components.schemas.User.properties.name.format = "int128")),
  ],
  [
    "APX083",
    "an invalid pattern",
    store((d) => (d.components.schemas.User.properties.name.pattern = "(")),
  ],
  [
    "APX083",
    "a catastrophic pattern",
    store((d) => (d.components.schemas.User.properties.name.pattern = "^(a+)+$")),
  ],
  [
    "APX083",
    "an overlong pattern",
    store((d) => (d.components.schemas.User.properties.name.pattern = "a".repeat(300))),
  ],
  [
    "APX084",
    "format without maxLength",
    store((d) => delete d.components.schemas.User.properties.email.maxLength),
  ],
  [
    "APX084",
    "uniqueItems without maxItems",
    store((d) => (d.components.schemas.Category.properties.children.uniqueItems = true)),
  ],
  [
    "APX084",
    "patternProperties without propertyNames",
    store((d) => (d.components.schemas.User.patternProperties = { "^x-": { type: "string" } })),
  ],
  [
    "APX036",
    "a path-parameter constraint Core cannot enforce (minimum)",
    store((d) => (d.components.parameters.UserId.schema = { type: "integer", minimum: 1 })),
  ],
  [
    "APX036",
    "a path-parameter format",
    store((d) => (d.components.parameters.UserId.schema = { type: "string", format: "uuid" })),
  ],
  [
    "APX036",
    "an Idempotency-Key pattern a Core-generated UUID is not promised to match",
    store((d) => {
      const p = op(d, "/users", "post").parameters.find((x: any) => x.name === "Idempotency-Key");
      p.schema = { type: "string", pattern: "^key-[a-z]+$", maxLength: 64 };
    }),
  ],
  [
    "APX036",
    "an Idempotency-Key longer than the UUID Core generates",
    store((d) => {
      const p = op(d, "/users", "post").parameters.find((x: any) => x.name === "Idempotency-Key");
      p.schema = { type: "string", minLength: 40 };
    }),
  ],
  ["APX004", "operation `callbacks`", withOp((o) => (o.callbacks = {}))],
  ["APX004", "response `links`", withOp((o) => (o.responses["200"].links = {}))],
  [
    "APX004",
    "a `trace` operation",
    store((d) => (d.paths["/users"].trace = { operationId: "t", responses: {} })),
  ],
  [
    "APX004",
    "an OpenAPI 3.2 `query` operation",
    store((d) => (d.paths["/users"].query = { operationId: "q", responses: {} })),
  ],
  [
    "APX004",
    "OpenAPI 3.2 `additionalOperations`",
    store((d) => (d.paths["/users"].additionalOperations = {})),
  ],
  [
    "APX004",
    "per-operation `servers`",
    withOp((o) => (o.servers = [{ url: "https://other.test" }])),
  ],
  [
    "APX004",
    "path-level `servers`",
    store((d) => (d.paths["/users"].servers = [{ url: "https://other.test" }])),
  ],
  [
    "APX030",
    "an OpenAPI 3.2 `in: querystring` parameter",
    withOp((o) => (o.parameters = [{ name: "all", in: "querystring", content: {} }])),
  ],
  [
    "APX090",
    "declared response headers",
    withOp((o) => (o.responses["200"].headers = { "X-Rate": { schema: { type: "integer" } } })),
  ],
];

describe("every unsupported or unsafe construct is reported, never silently ignored", () => {
  it.each(CASES)("%s: %s", (code, _name, make) => {
    expect(codesOf(make())).toContain(code);
  });

  it("every ERROR code of the profile has at least one case (the table cannot silently shrink)", () => {
    const covered = new Set<string>(CASES.map(([code]) => code));
    const plan: string[] = ["APX093"]; // raised while planning: plan.test.ts
    for (const [code, [severity]] of Object.entries(PROFILE_RULES))
      if (severity === "error" && !plan.includes(code)) expect(covered, code).toContain(code);
  });

  it("a contract with any node replaced or removed is reported or read, and never throws", () => {
    const base = JSON.parse(
      readFileSync(new URL("./fixtures/acceptance.apixa.json", import.meta.url), "utf8"),
    );
    const nodes: (string | number)[][] = [];
    const walk = (node: any, at: (string | number)[]) => {
      if (node === null || typeof node !== "object") return;
      for (const key of Object.keys(node)) {
        nodes.push([...at, key]);
        walk(node[key], [...at, key]);
      }
    };
    walk(base, []);
    expect(nodes.length).toBeGreaterThan(300);
    for (const at of nodes)
      for (const value of [undefined, null, [], {}, 5, "x", { $ref: "#/%zz" }]) {
        const doc = structuredClone(base);
        const holder = at.slice(0, -1).reduce((node, key) => node[key], doc);
        const last = at[at.length - 1]!;
        if (value !== undefined) holder[last] = value;
        else if (Array.isArray(holder)) holder.splice(Number(last), 1);
        else delete holder[last];
        const name = `${at.join("/")} = ${JSON.stringify(value)}`;
        expect(() => validateContract(doc, options), name).not.toThrow();
      }
  });

  it("the cases are real: removing the mutation returns the clean baseline", () => {
    expect(errorsOf(validateProfile(fresh("store"), options))).toEqual([]);
  });

  it("secure is the DEFAULT: an unbounded expensive keyword (APX084) is an ERROR, and only an explicit opt-out makes it a warning", () => {
    const doc = fresh("store");
    delete doc.components.schemas.User.properties.email.maxLength;
    const byDefault = validateProfile(doc, options).filter((d) => d.code === "APX084");
    expect(byDefault.length).toBeGreaterThan(0);
    expect(byDefault.every((d) => d.severity === "error")).toBe(true);
    expect(planContract(doc, planOptions).plan).toBeUndefined();
    const optedOut = validateProfile(doc, { ...options, secure: false }).filter(
      (d) => d.code === "APX084",
    );
    expect(optedOut.every((d) => d.severity === "warning")).toBe(true);
    expect(planContract(doc, { ...planOptions, secure: false }).plan).toBeDefined();
  });

  it("the profile version is semantic: 1.x.y is read, anything else is rejected", () => {
    for (const ok of ["1.0.0", "1.4.12"]) {
      const doc = fresh("store");
      doc["x-apixa"].profile = ok;
      expect(codesOf(doc), ok).not.toContain("APX073");
    }
    for (const bad of [
      "1",
      "2.0.0",
      "1.0",
      "1.x.0",
      "v1.0.0",
      1,
      ["1.0.0"],
      { toString: "1.0.0" },
      null,
    ]) {
      const doc = fresh("store");
      doc["x-apixa"].profile = bad;
      expect(codesOf(doc), JSON.stringify(bad)).toContain("APX073");
    }
  });

  it.each([null, [], "page", 0, false])(
    "a malformed envelope/pagination fact (%j) is an error, never carried as if understood",
    (bad) => {
      for (const key of ["envelope", "pagination"]) {
        const doc = fresh("store");
        doc["x-apixa"].resources.users[key] = bad;
        const found = validateProfile(doc, options).filter((d) => d.path.endsWith(`.${key}`));
        expect(
          found.map((d) => d.code),
          `${key}=${JSON.stringify(bad)}`,
        ).toContain("APX071");
      }
    },
  );

  const MALFORMED = [null, [], ["users"], "users", "", 0, 7, true, false];
  const kind = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
  it.each(MALFORMED.map((v) => [kind(v) + " " + JSON.stringify(v), v] as const))(
    "x-apixa.resources = %s is rejected (APX071), never read as 'no resources'",
    (_label, bad) => {
      const doc = fresh("store");
      doc["x-apixa"].resources = bad;
      const found = validateProfile(doc, options).filter((d) => d.path === "$.x-apixa.resources");
      expect(found.map((d) => d.code)).toEqual(["APX071"]);
    },
  );
  it.each(MALFORMED.map((v) => [kind(v) + " " + JSON.stringify(v), v] as const))(
    "a resource definition that is %s is rejected (APX071)",
    (_label, bad) => {
      const doc = fresh("store");
      doc["x-apixa"].resources.ghosts = bad;
      const found = validateProfile(doc, options).filter(
        (d) => d.path === "$.x-apixa.resources.ghosts",
      );
      expect(found.map((d) => d.code)).toContain("APX071");
    },
  );
  it.each(
    MALFORMED.filter((v) => v !== null).map((v) => [kind(v) + " " + JSON.stringify(v), v] as const),
  )("x-apixa itself = %s is rejected", (_label, bad) => {
    const doc = fresh("store");
    doc["x-apixa"] = bad;
    expect(validateProfile(doc, options).some((d) => d.severity === "error")).toBe(true);
  });
  it("x-apixa: null is rejected too", () => {
    const doc = fresh("store");
    doc["x-apixa"] = null;
    expect(codesOf(doc)).toContain("APX071");
  });
  it("a valid but EMPTY resources map is still fine (no resource, no error from the map itself)", () => {
    const doc = fresh("store");
    doc["x-apixa"].resources = {};
    expect(validateProfile(doc, options).filter((d) => d.path === "$.x-apixa.resources")).toEqual(
      [],
    );
  });

  it("envelope and pagination are described facts: a warning, never an error", () => {
    const doc = fresh("store");
    doc["x-apixa"].resources.users.envelope = { unwrap: "data" };
    doc["x-apixa"].resources.users.pagination = { strategy: "page" };
    const found = validateProfile(doc, options).filter((d) => d.code === "APX070");
    expect(found).toHaveLength(2);
    expect(found.every((d) => d.severity === "warning")).toBe(true);
  });

  it("a warning never blocks planning; an error always does", () => {
    const warn = fresh("edge");
    expect(planContract(warn, { ...planOptions, name: "edge" }).plan).toBeDefined();
    const bad = fresh("store");
    bad.openapi = "3.2.0";
    const result = planContract(bad, planOptions);
    expect(result.plan).toBeUndefined();
    expect(result.diagnostics.some((d) => d.code === "APX001")).toBe(true);
  });
});

describe("the documentation cannot drift from the rules", () => {
  const catalog = readFileSync(
    new URL("../../docs/contracts/diagnostics.md", import.meta.url),
    "utf8",
  );
  it("diagnostics.md lists every profile code", () => {
    for (const code of Object.keys(PROFILE_RULES)) expect(catalog, code).toContain(`### ${code} `);
  });
  it("diagnostics.md does not list a profile code the reader does not define", () => {
    for (const [, code] of catalog.matchAll(/^### (APX0\d{2}) /gm))
      expect(PROFILE_RULES, code).toHaveProperty(code!);
  });
});

describe("`pattern` hardening (ReDoS heuristic is best effort, not a proof)", () => {
  it.each(["^(a+)+$", "(.*)*", "(\\w+\\s?)*", "^(\\d+){2,}$"])("refuses %s", (p) => {
    expect(patternProblem(p)).toMatch(/nested quantifier/);
  });
  it.each(["^[a-z]{3,10}$", "^\\d{4}-\\d{2}$", "^(foo|bar)$", "^[A-Za-z0-9_-]+$"])(
    "accepts %s",
    (p) => {
      expect(patternProblem(p)).toBeUndefined();
    },
  );
  it("documents its limit: an alternation-overlap pattern is NOT caught (needs a real ReDoS checker or an engine without backtracking)", () => {
    expect(patternProblem("^(a|a)*$")).toBeUndefined();
  });
});
