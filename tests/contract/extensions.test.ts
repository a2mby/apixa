// Vendor extensions (EXT-1 to EXT-6, decision Q-1) and dialect identifiers (SCH-1, SCH-2, SCH-22, SCH-23, DOC-12, decision
// Q-4): the reader accepts and preserves them where the specification allows, and refuses them everywhere else; the
// generator never lets either reach a validator compiler or a type tool.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BUILTIN_CONVENTIONS } from "@apixa/core";
import {
  DIALECT_IDS,
  canonicalize,
  contractDigest,
  errorsOf,
  planContract,
  splitContract,
  validateProfile,
} from "@apixa/contract";
import { generateClient } from "@apixa/contract/node";

const advanced = (): any =>
  structuredClone(
    JSON.parse(
      readFileSync(
        new URL("../../docs/contracts/examples/advanced.apixa.json", import.meta.url),
        "utf8",
      ),
    ),
  );
const options = { builtins: BUILTIN_CONVENTIONS };
const codes = (doc: unknown) => errorsOf(validateProfile(doc, options)).map((d) => d.code);
const EXT = { "x-acme-gateway": { route: "a", nested: [1, { b: null }] } };

/** A document that has an object at every extension location (the first column of specification section 2.5). */
function rich(): any {
  const doc = advanced();
  doc.paths["/customers"].get.responses["200"].headers = {
    "X-Total": { description: "How many.", schema: { type: "integer", minimum: 0, maximum: 100 } },
  };
  doc.components.headers = {
    Retry: { description: "When.", schema: { type: "integer", minimum: 0, maximum: 100 } },
  };
  doc.components.schemas.Customer.externalDocs = { url: "https://docs.example.test" };
  doc.components.schemas.Customer.xml = { name: "customer" };
  return doc;
}

/** The location names of the table in specification section 2.5, each with the object that the extension is put on. */
const LOCATIONS: Record<string, (doc: any) => any> = {
  document: (d) => d,
  info: (d) => d.info,
  server: (d) => d.servers[0],
  tag: (d) => d.tags[0],
  paths: (d) => d.paths,
  "path-item": (d) => d.paths["/customers"],
  operation: (d) => d.paths["/customers"].get,
  parameter: (d) => d.paths["/orders"].get.parameters[0],
  "request-body": (d) => d.paths["/customers"].post.requestBody,
  "media-type": (d) => d.paths["/customers"].post.requestBody.content["application/json"],
  responses: (d) => d.paths["/customers"].get.responses,
  response: (d) => d.paths["/customers"].get.responses["200"],
  header: (d) => d.paths["/customers"].get.responses["200"].headers["X-Total"],
  components: (d) => d.components,
  "security-scheme": (d) =>
    d.components.securitySchemes[Object.keys(d.components.securitySchemes)[0]!],
  "oauth-flows": (d) => d.components.securitySchemes.oauth.flows,
  "oauth-flow": (d) => d.components.securitySchemes.oauth.flows.authorizationCode,
  schema: (d) => d.components.schemas.Customer,
  contact: (d) => d.info.contact,
  license: (d) => d.info.license,
  "server-variable": (d) => d.servers[1].variables.region,
  "schema-external-docs": (d) => d.components.schemas.Customer.externalDocs,
  "schema-xml": (d) => d.components.schemas.Customer.xml,
  "schema-discriminator": (d) => {
    d.components.schemas.Customer.discriminator = { propertyName: "kind" };
    return d.components.schemas.Customer.discriminator;
  },
};

describe("the location table of the specification is the table of these tests", () => {
  it("lists exactly the locations tested here", () => {
    const text = readFileSync(
      new URL("../../docs/contracts/specification-v1.md", import.meta.url),
      "utf8",
    );
    const table = text.slice(
      text.indexOf("<!-- ext-locations:start -->"),
      text.indexOf("<!-- ext-locations:end -->"),
    );
    const names = [...table.matchAll(/^\| `([a-z-]+)`/gm)].map((m) => m[1]);
    expect(names.sort()).toEqual(Object.keys(LOCATIONS).sort());
  });

  it("the document without extensions is a valid profile document", () => {
    expect(codes(rich())).toEqual([]);
  });
});

describe("EXT-1: a vendor extension is accepted at every extension location", () => {
  it.each(Object.keys(LOCATIONS))("at %s", (name) => {
    const doc = rich();
    const target = LOCATIONS[name]!(doc);
    if (name === "paths" || name === "responses") target["x-acme-gateway"] = EXT["x-acme-gateway"];
    else Object.assign(target, EXT);
    expect(codes(doc)).toEqual([]);
  });

  it("is rejected at a location that is not an extension location (APX004)", () => {
    for (const place of [
      (d: any) => (d["x-apixa"].resources.customers["x-acme"] = 1),
      (d: any) => (d["x-apixa"]["x-acme"] = 1),
      (d: any) => (d.paths["/customers"].get["x-apixa"]["x-acme"] = 1),
    ]) {
      const doc = rich();
      place(doc);
      expect(codes(doc)).toContain("APX004");
    }
  });

  it("is rejected next to a $ref: a Reference Object takes no siblings", () => {
    const doc = rich();
    doc.paths["/orders/{id}"].get.parameters ??= [];
    doc.paths["/orders/{id}"].get.parameters.push({
      $ref: "#/components/parameters/OrderId",
      "x-acme": 1,
    });
    expect(codes(doc)).toContain("APX004");
  });

  it("a name that starts with x- in a map the author names is a name, not an extension", () => {
    const doc = rich();
    doc.components.schemas.Customer.properties["x-note"] = { type: "string", maxLength: 10 };
    expect(codes(doc)).toEqual([]);
    expect(splitContract(doc).extensions).toEqual([]);
  });

  it("x-apixa is reserved: not an extension, and neither is x-apixa-<anything>, even where nothing is inspected", () => {
    for (const place of [
      (d: any) => (d["x-apixa-next"] = 1),
      (d: any) => (d.info["x-apixa-next"] = 1),
      (d: any) => (d.info.contact["x-apixa-next"] = 1),
      (d: any) => (d.info.license["x-apixa"] = 1),
      (d: any) => (d.servers[1].variables.region["x-apixa-next"] = 1),
      (d: any) => (d.components.securitySchemes.oauth.flows["x-apixa-next"] = 1),
      (d: any) => (d.components.schemas.Customer["x-apixa-next"] = 1),
      (d: any) => (d.paths["x-apixa-next"] = {}),
    ]) {
      const doc = rich();
      place(doc);
      expect(codes(doc)).toContain("APX004");
    }
  });
});

describe("EXT-2: the value of an extension is opaque, but nothing unsafe hides in it", () => {
  it("accepts any JSON value, including keys that look like keywords or like another extension", () => {
    const doc = rich();
    Object.assign(doc.info, {
      "x-a": { type: "banana", $ref: "#/nowhere", properties: 7, "x-apixa": { resources: 1 } },
      "x-b": [1, "two", null, true, { three: 3 }],
      "x-c": "text",
      "x-d": null,
    });
    expect(codes(doc)).toEqual([]);
  });

  it("rejects an execution-policy key at any depth (DOC-4, Q-13)", () => {
    for (const word of ["retry", "middleware", "transport", "timeout"]) {
      const doc = rich();
      doc.info["x-acme"] = { deep: [{ [word]: 1 }] };
      expect(codes(doc), word).toContain("APX004");
    }
  });

  it("rejects an unsafe key at any depth (DAT-2) and a non-JSON value (DAT-1)", () => {
    const unsafe = rich();
    unsafe.info["x-acme"] = JSON.parse('{"deep":{"__proto__":{"polluted":true}}}');
    expect(codes(unsafe)).toContain("APX003");
    const notJson = rich();
    notJson.info["x-acme"] = { when: undefined, f: () => 1 };
    expect(codes(notJson)).toContain("APX002");
  });
});

describe("EXT-3: an extension is preserved and addressed by the pointer of the object that holds it", () => {
  it("is carried by the plan with its holder's pointer and its value, verbatim", () => {
    const doc = rich();
    doc.paths["/customers"].get["x-acme-gateway"] = { route: "/c" };
    doc.components.schemas.Customer["x-acme-model"] = { owner: "team" };
    doc["x-acme-root"] = [1, 2];
    const found = splitContract(doc).extensions;
    expect(found).toContainEqual({
      pointer: "/paths/~1customers/get",
      name: "x-acme-gateway",
      value: { route: "/c" },
    });
    expect(found).toContainEqual({
      pointer: "/components/schemas/Customer",
      name: "x-acme-model",
      value: { owner: "team" },
    });
    expect(found).toContainEqual({ pointer: "", name: "x-acme-root", value: [1, 2] });
  });

  it("is not lost by reading: the input is unchanged and the view has none", () => {
    const doc = rich();
    Object.assign(doc.info, EXT);
    const before = canonicalize(doc);
    const { view } = splitContract(doc);
    expect(canonicalize(doc)).toBe(before);
    expect(JSON.stringify(view)).not.toContain("x-acme-gateway");
  });

  it("changes the digest of the contract, so the contract that carries it is another contract", async () => {
    const plain = rich();
    const withExtension = rich();
    Object.assign(withExtension.info, EXT);
    expect(await contractDigest(withExtension)).not.toBe(await contractDigest(plain));
  });
});

describe("dialects: SCH-1, SCH-2, SCH-22, DOC-12", () => {
  const [OAS, JSON_SCHEMA] = DIALECT_IDS;

  it("accepts either identifier in jsonSchemaDialect and in a root schema's $schema", () => {
    for (const id of DIALECT_IDS) {
      const atDocument = rich();
      atDocument.jsonSchemaDialect = id;
      expect(codes(atDocument), `jsonSchemaDialect ${id}`).toEqual([]);
      const atComponent = rich();
      atComponent.components.schemas.Customer.$schema = id;
      expect(codes(atComponent), `component ${id}`).toEqual([]);
      const atMedia = rich();
      atMedia.paths["/customers"].post.requestBody.content["application/json"].schema = {
        $schema: id,
        $ref: "#/components/schemas/NewCustomer",
      };
      expect(codes(atMedia), `media type ${id}`).toEqual([]);
      const atParameter = rich();
      atParameter.paths["/orders"].get.parameters[0].schema = {
        $schema: id,
        type: "string",
        maxLength: 40,
      };
      expect(codes(atParameter), `parameter ${id}`).toEqual([]);
    }
  });

  it("rejects every near miss with APX080", () => {
    const wrong = [
      "https://json-schema.org/draft-07/schema",
      "https://json-schema.org/draft/2019-09/schema",
      "http://json-schema.org/draft/2020-12/schema",
      "https://json-schema.org/draft/2020-12/schema#",
      "https://JSON-schema.org/draft/2020-12/schema",
      "https://spec.openapis.org/oas/3.1/dialect/base/",
      "https://spec.openapis.org/oas/3.0/schema",
      "relative.json",
      "",
      7,
      null,
    ];
    for (const id of wrong) {
      const atDocument = rich();
      atDocument.jsonSchemaDialect = id;
      expect(codes(atDocument), `jsonSchemaDialect ${String(id)}`).toContain("APX080");
      const atComponent = rich();
      atComponent.components.schemas.Customer.$schema = id;
      expect(codes(atComponent), `$schema ${String(id)}`).toContain("APX080");
    }
  });

  it("rejects $schema in a subschema, whichever identifier it names (SCH-2)", () => {
    for (const id of DIALECT_IDS) {
      const doc = rich();
      doc.components.schemas.Customer.properties.nested = {
        $schema: id,
        type: "string",
        maxLength: 10,
      };
      expect(codes(doc), id).toContain("APX080");
    }
  });

  it("the plan carries the dialect by pointer and the view has none (SCH-23)", () => {
    const doc = rich();
    doc.jsonSchemaDialect = OAS;
    doc.components.schemas.Customer.$schema = JSON_SCHEMA;
    const split = splitContract(doc);
    expect(split.dialects).toEqual([
      { pointer: "", id: OAS },
      { pointer: "/components/schemas/Customer", id: JSON_SCHEMA },
    ]);
    expect(JSON.stringify(split.view)).not.toContain("jsonSchemaDialect");
    expect(JSON.stringify(split.view)).not.toContain("$schema");
  });
});

describe("the generator never passes an extension or a $schema to Ajv or the type tool (EXT-6, SCH-23)", () => {
  const planOptions = {
    ...options,
    name: "orders",
    adapterImport: "./standard-schema-adapter.js",
    typesImport: "./orders.types.js",
  };

  /** The same contract with extensions at many locations and both dialect identifiers. */
  function decorated(): any {
    const doc = rich();
    doc["x-acme-root"] = { a: 1 };
    Object.assign(doc.info, EXT);
    doc.paths["/customers"].get["x-acme-gateway"] = { route: "/c" };
    doc.paths["/customers"].get.responses["200"]["x-acme"] = true;
    doc.components.schemas.Customer["x-acme-model"] = { owner: "team" };
    doc.components.schemas.Customer.properties.name["x-acme-pii"] = true;
    doc.components.schemas.Order.$schema = DIALECT_IDS[0];
    doc.components.schemas.Money.$schema = DIALECT_IDS[1];
    doc.jsonSchemaDialect = DIALECT_IDS[0];
    return doc;
  }

  it("plans the decorated contract with no error and carries what it set aside", () => {
    const { diagnostics, plan } = planContract(decorated(), planOptions);
    expect(errorsOf(diagnostics)).toEqual([]);
    expect(plan!.extensions.length).toBeGreaterThanOrEqual(6);
    expect(plan!.dialects).toHaveLength(3);
  });

  it("generates the same api, types and validators with and without extensions and dialects; only the sidecar differs", async () => {
    const plain = await generateClient(rich(), { name: "orders" });
    const decoratedFiles = await generateClient(decorated(), { name: "orders" });
    expect(errorsOf(plain.diagnostics)).toEqual([]);
    expect(errorsOf(decoratedFiles.diagnostics)).toEqual([]);
    const names = [...plain.files.keys()].sort();
    expect([...decoratedFiles.files.keys()].sort()).toEqual(names);
    for (const name of names) {
      const a = plain.files.get(name)!;
      const b = decoratedFiles.files.get(name)!;
      if (name === "orders.api.ts") continue; // the sidecar lives in the api module, compared below
      expect(b, name).toBe(a);
    }
    const api = (files: ReadonlyMap<string, string>) => files.get("orders.api.ts")!;
    const sidecar =
      /\/\*\* Vendor extensions[\s\S]*?as const;\n\n\/\*\* The JSON Schema dialect[\s\S]*?as const;\n\n/;
    expect(api(decoratedFiles.files)).toMatch(sidecar);
    expect(api(decoratedFiles.files).replace(sidecar, "")).toBe(api(plain.files));
    expect(api(plain.files)).not.toContain("contractExtensions");
    expect(api(decoratedFiles.files)).toContain('"x-acme-gateway"');
    expect(api(decoratedFiles.files)).toContain("contractDialects");
  });
});
