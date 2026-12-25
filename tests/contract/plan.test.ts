// Pure tests of the generator's decisions (PR #168 review): no Ajv, esbuild or openapi-typescript needed.
// The same decisions are pinned end to end, against real Ajv output and Core, in edge-generation.test.ts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BUILTIN_CONVENTIONS } from "@apixa/core";
import { effectiveParameters } from "@apixa/contract";
import {
  ENTITY_SCHEMA_MODE,
  constName,
  emitApiModule,
  planContract,
  rewriteRefs,
  schemaId,
  schemaSet,
} from "@apixa/contract";
import type { ContractPlan, PlanOptions } from "@apixa/contract";
import { GENERATED_IDENTIFIERS, IDENTIFIER, errorsOf, mangle } from "@apixa/contract";

const read = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../contract-spike/fixtures/${name}.apixa.json`, import.meta.url), "utf8"),
  );
const opts = (name: string): PlanOptions => ({
  name,
  builtins: BUILTIN_CONVENTIONS,
  adapterImport: "../support/standard-schema-adapter.js",
  typesImport: `./${name}.types.js`,
});
function planOf(name: "store" | "edge", mutate: (doc: any) => void = () => {}): ContractPlan {
  const doc = structuredClone(read(name));
  mutate(doc);
  const { plan, diagnostics } = planContract(doc, opts(name));
  if (!plan)
    throw new Error(diagnostics.map((d) => `${d.code} ${d.path}: ${d.message}`).join("\n"));
  return plan;
}
const operation = (plan: ContractPlan, resource: string, name: string) => {
  const found = plan.resources
    .find((r) => r.name === resource)
    ?.operations.find((o) => o.name === name);
  if (!found) throw new Error(`no ${resource}.${name}`);
  return found;
};

describe("Bugbot #1: a query is optional only when NO query parameter is required", () => {
  it("edge: GET (override) optional, HEAD (inherited required) and searchItems (required) are not", () => {
    const plan = planOf("edge");
    expect(operation(plan, "items", "getAll").query?.optional).toBe(true);
    expect(operation(plan, "items", "headItems").query?.optional).toBe(false);
    expect(operation(plan, "items", "searchItems").query?.optional).toBe(false);
  });
  it("store: all-optional queries stay optional", () => {
    expect(operation(planOf("store"), "users", "getAll").query?.optional).toBe(true);
  });
  it("the derived query schema lists the required names", () => {
    const plan = planOf("edge");
    const search = plan.derived.find((d) => d.name === "searchItems_query")!;
    expect(search.schema.required).toEqual(["q"]);
    expect(plan.derived.find((d) => d.name === "listItems_query")!.schema.required).toBeUndefined();
  });
  it("is emitted: required => no flag, all-optional => the runtime-only `acceptUndefined` (types stay unchanged)", () => {
    const text = emitApiModule(planOf("edge"), opts("edge"));
    expect(text).toContain("fromJsonSchemaValidator(V.searchItems_query);");
    expect(text).toContain(
      "fromJsonSchemaValidator(V.listItems_query, { acceptUndefined: true });",
    );
  });
});

describe("Bugbot #2: request body optionality follows requestBody.required", () => {
  it("edge createItem (no `required`) is optional; addNote (required: true) is not", () => {
    const plan = planOf("edge");
    expect(operation(plan, "items", "create").body?.optional).toBe(true);
    expect(operation(plan, "items", "addNote").body?.optional).toBe(false);
  });
  it("the TYPE of an optional inline body is taken through NonNullable (openapi-typescript marks requestBody optional)", () => {
    const plan = planOf("edge", (d) => {
      d.paths["/items"].post.requestBody.content["application/json"].schema = {
        type: "object",
        additionalProperties: false,
        properties: { a: { type: "string", maxLength: 3 } },
      };
    });
    expect(plan.typeOf["createItem_body"]).toBe(
      'NonNullable<operations["createItem"]["requestBody"]>["content"]["application/json"]',
    );
  });
  it("the same component used as an optional AND a required body gets two constants", () => {
    const plan = planOf("edge", (d) => {
      d.paths["/items/{id}/notes"].post.requestBody = {
        content: { "application/json": { schema: { $ref: "#/components/schemas/NewItem" } } },
      };
    });
    const text = emitApiModule(plan, opts("edge"));
    expect(text.match(/export const NewItemSchema\w* = /g)).toHaveLength(1);
    const both = planOf("edge", (d) => {
      d.paths["/items/{id}/notes"].post.requestBody = {
        required: true,
        content: { "application/json": { schema: { $ref: "#/components/schemas/NewItem" } } },
      };
    });
    const bothText = emitApiModule(both, opts("edge"));
    expect(bothText).toMatch(
      /export const NewItemSchema = fromJsonSchemaValidator\(V\.NewItem, \{ optional: true \}\);/,
    );
    expect(bothText).toMatch(
      /export const NewItemSchema_2 = fromJsonSchemaValidator\(V\.NewItem\);/,
    );
  });
});

describe("Bugbot #3: parameters merge by (in, name) with the operation winning", () => {
  const doc = read("edge");
  const params = (path: string, method: string) =>
    effectiveParameters(doc, doc.paths[path], doc.paths[path][method]).params;
  it("an operation-level declaration replaces the path-level one", () => {
    expect(params("/items", "get").map((p) => [p.name, p.required])).toEqual([["limit", false]]);
  });
  it("a sibling operation keeps the path-level declaration", () => {
    expect(params("/items", "head").map((p) => [p.name, p.required])).toEqual([["limit", true]]);
  });
  it("different locations with one name are different parameters; header names are case-insensitive", () => {
    const item = {
      parameters: [
        { name: "id", in: "query", schema: {} },
        { name: "X-A", in: "header", schema: {} },
      ],
    };
    const op = {
      parameters: [
        { name: "id", in: "path", required: true, schema: {} },
        { name: "x-a", in: "header", schema: { type: "string" } },
      ],
    };
    const merged = effectiveParameters({}, item, op).params;
    expect(merged).toHaveLength(3);
    expect(merged.find((p) => p.in === "header")?.name).toBe("x-a");
  });
  it("a duplicate inside ONE list is reported, never merged silently", () => {
    const op = {
      parameters: [
        { name: "a", in: "query", schema: {} },
        { name: "a", in: "query", schema: {} },
      ],
    };
    expect(effectiveParameters({}, {}, op).duplicates).toHaveLength(1);
  });
  it("$ref parameters take part in the override", () => {
    const d = {
      components: {
        parameters: { Limit: { name: "limit", in: "query", required: true, schema: {} } },
      },
    };
    const merged = effectiveParameters(
      d,
      { parameters: [{ $ref: "#/components/parameters/Limit" }] },
      { parameters: [{ name: "limit", in: "query", required: false, schema: {} }] },
    );
    expect(merged.params.map((p) => p.required)).toEqual([false]);
  });
});

describe("per-status error entries (RSP-9, RSP-11, RSP-12)", () => {
  const errors = (plan: ContractPlan, name: string) =>
    plan.resources.flatMap((r) => r.operations).find((o) => o.operationId === name)?.errors;

  it("plans one entry per declared error status, never a union", () => {
    const plan = planOf("edge");
    expect(errors(plan, "getItem")).toEqual([{ key: "404", export: "getItem_error_404" }]);
    expect(errors(plan, "searchItems")).toEqual([
      { key: "401", export: "ApiError" },
      { key: "500", export: "empty_error_body" },
    ]);
    expect(plan.derived.some((d) => /_error$/.test(d.name))).toBe(false);
    expect(plan.resources.some((r) => "errorExport" in r)).toBe(false);
  });

  it("derives an entry for an inline schema and reuses a component by name", () => {
    const plan = planOf("edge");
    const inline = plan.derived.find((d) => d.name === "getItem_error_404")!;
    expect(inline.schema.properties?.code?.maxLength).toBe(40);
    expect(inline.type).toContain(
      'operations["getItem"]["responses"][404]["content"]["application/json"]',
    );
    expect(errors(plan, "createItem")).toEqual([{ key: "default", export: "Problem" }]);
  });

  it("keeps `default` and the ranges as their own keys, after the exact statuses", () => {
    const plan = planOf("edge", (d) => {
      const responses = d.paths["/items/{id}"].get.responses;
      responses["4XX"] = structuredClone(responses["404"]);
      responses.default = structuredClone(responses["404"]);
      responses["5XX"] = { description: "no body" };
    });
    expect(errors(plan, "getItem")?.map((e) => e.key)).toEqual(["404", "4XX", "5XX", "default"]);
  });

  it("gives identical inline schemas of different statuses their own entries (each is exact)", () => {
    const plan = planOf("edge", (d) => {
      d.paths["/items"].get.responses["404"] = structuredClone(
        d.paths["/items/{id}"].get.responses["404"],
      );
    });
    expect(errors(plan, "listItems")).toEqual([{ key: "404", export: "listItems_error_404" }]);
  });
});

describe("Bugbot #5: generated names are unique by construction", () => {
  const constants = (text: string) =>
    [...text.matchAll(/^export const (\w+) =/gm)].map((m) => m[1]);
  it("item_list and itemList map to the same base name: the second gets a deterministic suffix", () => {
    const text = emitApiModule(planOf("edge"), opts("edge"));
    expect(text).toContain("export const ItemListSchema = fromJsonSchemaValidator(V.item_list);");
    expect(text).toContain("export const ItemListSchema_2 = fromJsonSchemaValidator(V.itemList);");
    const names = constants(text);
    expect(new Set(names).size).toBe(names.length);
  });
  it("a three-way clash is also unique and stable", () => {
    const plan = planOf("edge", (d) => {
      d.components.schemas.Item_list = {
        type: "array",
        maxItems: 3,
        items: { type: "string", maxLength: 3 },
      };
      d.paths["/items/search"].get.responses["200"].content["application/json"].schema = {
        $ref: "#/components/schemas/Item_list",
      };
      d.paths["/items"].get.responses["200"].content["application/json"].schema = {
        $ref: "#/components/schemas/item_list",
      };
    });
    const a = emitApiModule(plan, opts("edge"));
    expect(emitApiModule(plan, opts("edge"))).toBe(a);
    const names = constants(a);
    expect(new Set(names).size).toBe(names.length);
  });
  it("a derived validator name that collides with a component is REJECTED, not merged", () => {
    const { diagnostics, plan } = planContract(
      (() => {
        const d = structuredClone(read("edge"));
        d.components.schemas.listItems_query = { type: "string", maxLength: 3 };
        return d;
      })(),
      opts("edge"),
    );
    expect(plan).toBeUndefined();
    expect(errorsOf(diagnostics).map((d) => d.code)).toContain("APX025");
  });
  it("a component named like the generated entity map / config is rejected", () => {
    for (const name of ["StoreApi", "storeConfig", "store"]) {
      const d = structuredClone(read("store"));
      d.components.schemas[name] = { type: "string", maxLength: 3 };
      const { diagnostics } = planContract(d, opts("store"));
      expect(
        errorsOf(diagnostics).map((x) => x.code),
        name,
      ).toContain("APX025");
    }
  });
  it("an unsafe contract name is rejected", () => {
    const { diagnostics } = planContract(structuredClone(read("store")), {
      ...opts("store"),
      name: "Store-API",
    });
    expect(errorsOf(diagnostics).map((d) => d.code)).toContain("APX025");
  });
});

describe("Bugbot #6: the relative path of an operation is computed on a segment boundary", () => {
  it("edge: /items/search -> /search; /items-archive -> '' in resource archive", () => {
    const plan = planOf("edge");
    expect(operation(plan, "items", "searchItems").rel).toBe("/search");
    expect(operation(plan, "items", "addNote").rel).toBe("/:id/notes");
    expect(operation(plan, "archive", "listArchived").rel).toBe("");
    expect(operation(plan, "archive", "listArchived").resource).toBe("archive");
  });
  it("a path that only string-prefixes the resource cannot be planned", () => {
    const { plan } = planContract(
      (() => {
        const d = structuredClone(read("edge"));
        d["x-apixa"].resources.archive.path = "/item";
        return d;
      })(),
      opts("edge"),
    );
    expect(plan).toBeUndefined();
  });
});

describe("Bugbot #7: success selection covers ranges, several statuses and `default` errors", () => {
  it("2XX is a success; its type index is a string key", () => {
    const o = operation(planOf("edge"), "items", "getById");
    expect(o.response?.status).toBe("2XX");
    expect(planOf("edge").typeOf["getItem_response"]).toBeUndefined(); // an entity response reuses the component
  });
  it("a numeric status is indexed numerically, a range as a string", () => {
    const plan = planOf("edge", (d) => {
      d.paths["/items/{id}"].get.responses["2XX"].content["application/json"].schema = {
        type: "object",
        additionalProperties: false,
        properties: { a: { type: "string", maxLength: 3 } },
      };
    });
    expect(plan.typeOf["getItem_response"]).toBe(
      'operations["getItem"]["responses"]["2XX"]["content"]["application/json"]',
    );
    expect(planOf("edge").typeOf["readRole_response"]).toBe(
      'operations["readRole"]["responses"][200]["content"]["application/json"]',
    );
  });
  it("200 and 201 with ONE schema produce one response export", () => {
    const create = operation(planOf("edge"), "items", "create");
    expect(create.response?.export).toBe("Item");
  });
  it("`default` is an ERROR body (problem+json), and is the `default` entry", () => {
    const create = planOf("edge")
      .resources.flatMap((r) => r.operations)
      .find((o) => o.operationId === "createItem")!;
    expect(create.errors).toEqual([{ key: "default", export: "Problem" }]);
  });
});

describe("Bugbot #8: every method Core supports is planned", () => {
  it("HEAD becomes a custom operation with method HEAD", () => {
    expect(operation(planOf("edge"), "items", "headItems").method).toBe("HEAD");
    expect(emitApiModule(planOf("edge"), opts("edge"))).toContain('method: "HEAD"');
  });
  it("OPTIONS is planned too", () => {
    const plan = planOf("edge", (d) => {
      d.paths["/items/search"].options = {
        operationId: "optionsSearch",
        responses: { "200": { description: "ok" } },
        "x-apixa": { resource: "items", name: "optionsSearch" },
      };
    });
    expect(operation(plan, "items", "optionsSearch").method).toBe("OPTIONS");
  });
});

describe("Bugbot #9: schema $ref rewriting is pointer-aware and keyword-aware", () => {
  it("rewrites a component ref and keeps the remaining pointer as the fragment", () => {
    expect(rewriteRefs({ $ref: "#/components/schemas/Item" })).toEqual({ $ref: schemaId("Item") });
    expect(rewriteRefs({ $ref: "#/components/schemas/Item/properties/role" })).toEqual({
      $ref: `${schemaId("Item")}#/properties/role`,
    });
  });
  it("never touches data: enum/const/default/examples, or a property NAMED $ref", () => {
    const schema = {
      properties: { $ref: { $ref: "#/components/schemas/A" } },
      enum: [{ $ref: "#/components/schemas/Data" }],
      const: { $ref: "#/components/schemas/Data" },
      default: { $ref: "#/components/schemas/Data" },
      examples: [{ $ref: "#/components/schemas/Data" }],
    };
    expect(rewriteRefs(schema)).toEqual({
      ...schema,
      properties: { $ref: { $ref: schemaId("A") } },
    });
  });
  it("rewrites refs inside every applicator", () => {
    const out = JSON.stringify(
      rewriteRefs({
        allOf: [{ $ref: "#/components/schemas/A" }],
        items: { $ref: "#/components/schemas/B" },
        additionalProperties: { $ref: "#/components/schemas/C" },
      }),
    );
    expect(out).not.toContain("#/components");
  });
  it("the Ajv schema set contains no unresolved document-relative ref", () => {
    for (const name of ["store", "edge"] as const) {
      const doc = read(name);
      const plan = planOf(name);
      const { schemas } = schemaSet(doc, plan);
      expect(JSON.stringify(schemas)).not.toMatch(/"\$ref":"#\/components/);
      expect(new Set(schemas.map((s) => s.$id)).size).toBe(schemas.length);
    }
  });
});

describe("Security, sidecar and other gaps found while reviewing", () => {
  it("OAuth scopes are kept per operation (the old sidecar kept only scheme names)", () => {
    const plan = planOf("edge");
    expect(operation(plan, "items", "addNote").security).toEqual([{ oauth: ["notes:write"] }]);
    expect(operation(plan, "archive", "listArchived").security).toEqual([]);
    expect(operation(plan, "items", "getAll").security).toEqual([{ apiKey: [] }]);
  });
  it("idKey is emitted into the resource config", () => {
    expect(emitApiModule(planOf("edge"), opts("edge"))).toMatch(/path: "\/items",\s+idKey: "id"/);
    expect(emitApiModule(planOf("edge"), opts("edge"))).not.toMatch(
      /path: "\/items-archive",\s+idKey/,
    );
  });
  it("warnings are carried into the generated module", () => {
    expect(emitApiModule(planOf("edge"), opts("edge"))).toMatch(
      /contractWarnings = \[[^\]]*APX090/s,
    );
  });
  it("a relative or templated server is rejected (it becomes baseURL)", () => {
    for (const url of ["/api", "https://{env}.x.dev", ""]) {
      const { diagnostics, plan } = planContract(
        (() => {
          const d = structuredClone(read("store"));
          d.servers = [{ url }];
          return d;
        })(),
        opts("store"),
      );
      expect(plan, url).toBeUndefined();
      expect(
        errorsOf(diagnostics).map((d) => d.code),
        url,
      ).toContain("APX093");
    }
  });
  it("planning is deterministic", () => {
    for (const name of ["store", "edge"] as const) {
      expect(emitApiModule(planOf(name), opts(name))).toBe(emitApiModule(planOf(name), opts(name)));
    }
  });
});

describe("a declared error response WITHOUT a body (RSP-10)", () => {
  it("is an entry that accepts only the empty body (`null`, what Core hands to schema.error)", () => {
    const plan = planOf("edge");
    const empty = plan.derived.find((d) => d.name === "empty_error_body")!;
    expect(empty.schema).toEqual({ type: "null" });
    expect(empty.type).toBe("null");
  });
  it("an operation whose declared errors are ALL body-less has no error map", () => {
    const plan = planOf("edge", (d) => {
      for (const path of ["/items/search", "/items/{id}", "/items/{id}/tag", "/items"])
        for (const op of Object.values<any>(d.paths[path])) {
          if (!op?.responses) continue;
          for (const status of Object.keys(op.responses))
            if (!/^2/.test(status)) op.responses[status] = { description: "no body" };
        }
    });
    expect(plan.derived.some((d) => d.name === "empty_error_body")).toBe(false);
    for (const o of plan.resources.flatMap((r) => r.operations)) expect(o.errors).toBeUndefined();
  });
});

describe("the sidecar keeps what it can, and says what it cannot", () => {
  it("carries OAuth flow URLs, openIdConnectUrl and server variables", () => {
    const plan = planOf("edge", (d) => {
      d.servers.push({
        url: "https://{region}.edge.test",
        variables: { region: { default: "eu" } },
      });
      d.components.securitySchemes.oidc = {
        type: "openIdConnect",
        openIdConnectUrl: "https://edge.test/.well-known/openid-configuration",
      };
    });
    expect(plan.servers[1]?.variables).toEqual({ region: { default: "eu" } });
    const text = emitApiModule(plan, opts("edge"));
    expect(text).toContain("openIdConnectUrl");
    expect(text).toContain("authorizationUrl");
    expect(text).toContain("tokenUrl");
  });
});

describe("Bugbot (re-review) #1: the resource entity schema only covers what Core really applies", () => {
  it("a list builtin whose array has its own constraints (maxItems) keeps its OWN response validator", () => {
    const plan = planOf("edge");
    expect(operation(plan, "items", "getAll").response?.export).toBe("listItems_response");
    expect(emitApiModule(plan, opts("edge"))).toMatch(
      /getAll: \{\s*schema: \{[^}]*response: ListItemsResponseSchema/s,
    );
  });
  it("a bare `array of entity` is covered by the resource schema (no extra validator)", () => {
    const text = emitApiModule(planOf("store"), opts("store"));
    expect(text).not.toMatch(/getAll: \{[^}]*response:/);
    const constrained = planOf("store", (d) => {
      d.paths["/users"].get.responses["200"].content["application/json"].schema.maxItems = 5;
    });
    expect(operation(constrained, "users", "getAll").response?.export).toBe("listUsers_response");
  });
  it("an entity-mode builtin is covered only when it returns exactly the entity", () => {
    const plan = planOf("store", (d) => {
      d.paths["/users/{id}"].get.responses["200"].content["application/json"].schema = {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: { id: { type: "integer" } },
      };
    });
    expect(operation(plan, "users", "getById").response?.export).toBe("getUser_response");
  });
  it("our copy of Core's mode table matches Core's source (nullable builtins are deliberately excluded)", () => {
    const source = readFileSync(
      new URL("../../packages/core/src/api/resource-client.ts", import.meta.url),
      "utf8",
    );
    const table = /const ENTITY_SCHEMA_MODE[^{]*\{([^}]*)\}/.exec(source)![1]!;
    const core = Object.fromEntries(
      [...table.matchAll(/(\w+):\s*"(\w+)"/g)].map((m) => [m[1], m[2]]),
    );
    expect(
      Object.fromEntries(Object.entries(core).filter(([, mode]) => mode !== "nullable")),
    ).toEqual(ENTITY_SCHEMA_MODE);
  });
});

describe("Bugbot (re-review) #2: generated top-level names are all reserved", () => {
  it.each([
    "operationMeta",
    "securitySchemes",
    "contractServers",
    "contractWarnings",
    "defineApi",
    "components",
    "operations",
  ])("contract name %s is rejected", (name) => {
    const { diagnostics, plan } = planContract(structuredClone(read("store")), {
      ...opts("store"),
      name,
    });
    expect(plan).toBeUndefined();
    expect(errorsOf(diagnostics).map((d) => d.code)).toContain("APX025");
  });
  it("an operation named like a member of every object is mangled: TypeScript refuses it as a config key", () => {
    const members = Object.getOwnPropertyNames(Object.prototype).filter((n) => !n.includes("_"));
    for (const name of members.filter((n) => n !== "constructor"))
      expect(mangle(name)).toBe(`${name}_`);
  });

  it("a component named like a generated export is mangled, so the module never declares a name twice (NAM-3)", () => {
    for (const name of ["contractServers", "operationMeta"]) {
      const d = structuredClone(read("store"));
      d.components.schemas[name] = { type: "string", maxLength: 3 };
      const { plan } = planContract(d, opts("store"));
      const text = emitApiModule(plan!, opts("store"));
      expect(text).toContain(`export type ${name}_ = S["${name}"];`);
      expect(text).not.toMatch(new RegExp(`export type ${name}\\b`));
    }
  });
  it("every fixed top-level name the module emits is in GENERATED_IDENTIFIERS", () => {
    const text = emitApiModule(planOf("edge"), opts("edge"));
    const fixed = [...text.matchAll(/^export const (\w+) =/gm)]
      .map((m) => m[1]!)
      .filter((n) => !/Schema(_\d+)?$/.test(n) && n !== "edge" && n !== "edgeConfig");
    expect(fixed.length).toBeGreaterThanOrEqual(4);
    for (const name of fixed) expect(GENERATED_IDENTIFIERS.has(name), name).toBe(true);
  });
});

describe("Bugbot (re-review) #3: constant names are always valid identifiers", () => {
  it.each(["_1", "_0foo", "a_1", "__", "_x", "x_", "a__b", "_Foo", "Item_list", "listUsers_query"])(
    "%s",
    (name) => {
      expect(IDENTIFIER.test(name)).toBe(true);
      expect(constName(name)).toMatch(IDENTIFIER);
    },
  );
  it("a digit after the underscore is kept, not folded to a digit-first name", () => {
    expect(constName("_1")).toBe("_1Schema");
    expect(constName("a_1")).toBe("A_1Schema");
  });
  it("such components emit a module without a digit-first declaration", () => {
    const plan = planOf("edge", (d) => {
      d.components.schemas._1 = { type: "string", maxLength: 3 };
      d.paths["/items/{id}/role"].get.responses["200"].content["application/json"].schema = {
        $ref: "#/components/schemas/_1",
      };
    });
    expect(emitApiModule(plan, opts("edge"))).not.toMatch(/export const \d/);
  });
});

describe("Phase 1 finalization: more regression coverage", () => {
  const constrained = (extra: Record<string, unknown>) =>
    planOf("store", (d) => {
      Object.assign(
        d.paths["/users"].get.responses["200"].content["application/json"].schema,
        extra,
      );
    });
  it.each([
    ["maxItems", { maxItems: 5 }],
    ["minItems", { minItems: 1 }],
    ["uniqueItems", { uniqueItems: true, maxItems: 50 }],
    ["contains", { contains: { $ref: "#/components/schemas/User" } }],
    [
      "prefixItems",
      { prefixItems: [{ $ref: "#/components/schemas/User" }], minItems: 1, items: false },
    ],
  ])("a list builtin with array-level `%s` keeps its OWN response validator", (_name, extra) => {
    expect(operation(constrained(extra), "users", "getAll").response?.export).toBe(
      "listUsers_response",
    );
  });
  it("documentation-only keywords on the array do not force an extra validator", () => {
    const plan = constrained({ description: "all users", title: "Users" });
    const text = emitApiModule(plan, opts("store"));
    expect(text).not.toMatch(/getAll: \{[^}]*response:/);
  });
  it.each(["getMany", "createMany"])(
    "%s is a LIST-mode builtin: a bare array of the entity is covered",
    (builtin) => {
      expect(ENTITY_SCHEMA_MODE[builtin]).toBe("list");
    },
  );
  it.each(["getBy", "findFirst", "count", "exists", "delete", "deleteMany"])(
    "%s has no entity mode we rely on, so its response is never treated as covered",
    (builtin) => {
      expect(ENTITY_SCHEMA_MODE[builtin]).toBeUndefined();
    },
  );
  it("an entity-mode builtin returning an array is not covered", () => {
    const plan = planOf("store", (d) => {
      d.paths["/users/{id}"].get.responses["200"].content["application/json"].schema = {
        type: "array",
        items: { $ref: "#/components/schemas/User" },
      };
    });
    expect(operation(plan, "users", "getById").response?.export).toBe("getUser_response");
  });
  it("every identifier the module declares is reserved for contract names and mangled everywhere else", () => {
    for (const name of [
      "operationMeta",
      "securitySchemes",
      "contractServers",
      "contractWarnings",
      "contractResources",
      "defineApi",
      "fromJsonSchemaValidator",
    ]) {
      expect(
        errorsOf(
          planContract(structuredClone(read("store")), { ...opts("store"), name }).diagnostics,
        ).map((d) => d.code),
        `name ${name}`,
      ).toContain("APX025");
      const d = structuredClone(read("store"));
      d.components.schemas[name] = { type: "string", maxLength: 3 };
      d["x-apixa"].resources[name] = { path: "/zzz" };
      const { plan } = planContract(d, opts("store"));
      expect(plan!.names, name).toEqual({
        schemas: { [`${name}_`]: name },
        resources: { [`${name}_`]: name },
        operations: {},
      });
    }
  });
  it("two different names that normalize to one constant stay distinct, stable and valid", () => {
    const names = ["foo_bar", "fooBar", "Foo_bar", "_foo_bar", "FooBar"];
    expect(new Set(names.map(constName)).size).toBeLessThan(names.length); // they DO normalize together
    const plan = planOf("edge", (d) => {
      for (const n of names) d.components.schemas[n] = { type: "string", maxLength: 3 };
      names.forEach((n, i) => {
        d.paths[`/items/{id}/c${i}`] = {
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
          get: {
            operationId: `readC${i}`,
            responses: {
              "200": {
                description: "x",
                content: { "application/json": { schema: { $ref: `#/components/schemas/${n}` } } },
              },
            },
            "x-apixa": { resource: "items", name: `readC${i}` },
          },
        };
      });
    });
    const text = emitApiModule(plan, opts("edge"));
    const consts = [...text.matchAll(/^export const (\w+) =/gm)].map((m) => m[1]!);
    expect(new Set(consts).size).toBe(consts.length);
    for (const c of consts) expect(c).toMatch(IDENTIFIER);
    expect(emitApiModule(plan, opts("edge"))).toBe(text);
  });
  it("envelope and pagination facts are carried in the sidecar, not in the Core config", () => {
    const plan = planOf("store", (d) => {
      d["x-apixa"].resources.users.pagination = { strategy: "page", params: { page: "page" } };
    });
    const text = emitApiModule(plan, opts("store"));
    expect(text).toMatch(/contractResources = \{[^;]*"pagination":\{"strategy":"page"/);
    expect(
      text.slice(text.indexOf("storeConfig = {"), text.indexOf("as const satisfies")),
    ).not.toContain("pagination");
  });
});

describe("Bugbot (third review): described resource facts are never lost", () => {
  it("every DECLARED resource is in the sidecar, including one with no operation, with its facts verbatim", () => {
    const plan = planOf("store", (d) => {
      d["x-apixa"].resources.ghosts = {
        path: "/ghosts",
        envelope: { unwrap: "data" },
        pagination: { strategy: "cursor", fields: { nextCursor: "next" } },
      };
    });
    expect(plan.facts.ghosts).toEqual({
      path: "/ghosts",
      envelope: { unwrap: "data" },
      pagination: { strategy: "cursor", fields: { nextCursor: "next" } },
    });
    const text = emitApiModule(plan, opts("store"));
    expect(text).toMatch(
      /contractResources = \{[^;]*"ghosts":\{"path":"\/ghosts","envelope":\{"unwrap":"data"\}/,
    );
    expect(Object.keys(plan.facts).sort()).toEqual(["categories", "ghosts", "products", "users"]);
  });
  it("facts and idKey of a used resource are carried too", () => {
    const text = emitApiModule(planOf("edge"), opts("edge"));
    expect(text).toMatch(/contractResources = \{[^;]*"items":\{"path":"\/items","idKey":"id"\}/);
    expect(text).toMatch(/"archive":\{"path":"\/items-archive"\}/);
  });
});

describe("Bugbot (fourth review): malformed resource maps never reach the planner", () => {
  const BAD = [null, [], ["a"], "text", 0, 3, true, false];
  it.each(BAD.map((v) => [JSON.stringify(v), v] as const))(
    "x-apixa.resources = %s: planContract returns APX071 and no plan, and never throws",
    (_label, bad) => {
      const doc = structuredClone(read("store"));
      doc["x-apixa"].resources = bad;
      const result = planContract(doc, opts("store"));
      expect(result.plan).toBeUndefined();
      expect(errorsOf(result.diagnostics).map((d) => d.code)).toContain("APX071");
    },
  );
  it.each(BAD.map((v) => [JSON.stringify(v), v] as const))(
    "a resource entry = %s with NO operations: no exception, no sidecar entry under an index name",
    (_label, bad) => {
      const doc = structuredClone(read("store"));
      doc["x-apixa"].resources.ghosts = bad;
      let result: ReturnType<typeof planContract> | undefined;
      expect(() => (result = planContract(doc, opts("store")))).not.toThrow();
      expect(result!.plan).toBeUndefined();
      expect(errorsOf(result!.diagnostics).map((d) => d.code)).toContain("APX071");
    },
  );
  it("an array of resources is not indexed as resources named 0, 1, ...", () => {
    const doc = structuredClone(read("store"));
    doc["x-apixa"].resources = [{ path: "/a" }, { path: "/b" }];
    const result = planContract(doc, opts("store"));
    expect(result.plan).toBeUndefined();
    expect(JSON.stringify(result.diagnostics)).not.toMatch(/"\$\.x-apixa\.resources\.0"/);
  });
  it("valid contracts are unchanged: both fixtures still plan and emit identically", () => {
    for (const name of ["store", "edge"] as const) {
      const plan = planOf(name);
      expect(Object.keys(plan.facts).length).toBeGreaterThan(0);
      expect(emitApiModule(plan, opts(name))).toContain("contractResources");
    }
  });
});
