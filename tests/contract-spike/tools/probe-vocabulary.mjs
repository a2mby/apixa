// SPIKE PROBE (Apixa v4 M1 Phase 2). Not a parser, not run by CI, never published.
//
// Builds the table of docs/contracts/schema-reference.md: for each JSON Schema construct it reports
//   - what the PROFILE says (validateProfile, secure by default),
//   - what AJV says with the generator's exact options (strict, strictTypes, strictTuples, ajv-formats "full"),
//     including whether valid and invalid sample values behave,
//   - what openapi-typescript 7.13.0 emits as the TypeScript type.
// It also lists which of the 24 known formats the validators ASSERT (docs/contracts/schema-reference.md, SCH-14).
//
// Run from the repository root, with this file copied next to the spike tool dependencies (see README "Regenerating generated/"):
//   cp tests/contract-spike/tools/{probe-vocabulary.mjs,package.json} "$TOOLS" && (cd "$TOOLS" && npm install --no-package-lock)
//   node "$TOOLS/probe-vocabulary.mjs"
import AjvDraft2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import openapiTS, { astToString } from "openapi-typescript";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const load = (rel) => import(pathToFileURL(resolve(rel)).href);
const { BUILTIN_CONVENTIONS } = await load("packages/core/src/operation/conventions.ts");
const { validateProfile, errorsOf, KNOWN_FORMATS } = await load(
  "tests/contract-spike/support/contract-profile.ts",
);
const { planContract, schemaSet } = await load("tests/contract-spike/support/contract-plan.ts");

const mkdoc = (schema) => ({
  openapi: "3.1.0",
  info: { title: "T", version: "1.0.0" },
  servers: [{ url: "https://x.test" }],
  paths: {
    "/things": {
      get: {
        operationId: "listThings",
        responses: {
          200: {
            description: "ok",
            content: { "application/json": { schema: { $ref: "#/components/schemas/T" } } },
          },
        },
        "x-apixa": { resource: "things", name: "listThings" },
      },
    },
  },
  components: {
    schemas: {
      T: schema,
      Other: {
        type: "object",
        additionalProperties: false,
        properties: { id: { type: "integer" } },
      },
    },
  },
  "x-apixa": { profile: "1.0.0", resources: { things: { path: "/things" } } },
});
const opts = {
  builtins: BUILTIN_CONVENTIONS,
  name: "t",
  adapterImport: "./a.js",
  typesImport: "./t.js",
};
const S = (o) => ({ type: "string", maxLength: 20, ...o });
const O = (props, extra) => ({ type: "object", properties: props, ...extra });

// [name, schema, valid samples, invalid samples]
const cases = [
  ["type string", S({}), ["a"], [1]],
  ["type integer", { type: "integer" }, [1], [1.5, "1"]],
  ["type [string,null] (nullable)", S({ type: ["string", "null"] }), ["a", null], [1]],
  ["type [string,integer] union", { type: ["string", "integer"], maxLength: 5 }, ["a", 1], [true]],
  [
    "object required/optional",
    O({ a: { type: "integer" }, b: S({}) }, { required: ["a"] }),
    [{ a: 1 }],
    [{ b: "x" }],
  ],
  [
    "object additionalProperties:false",
    O({ a: { type: "integer" } }, { additionalProperties: false }),
    [{ a: 1 }],
    [{ a: 1, z: 2 }],
  ],
  [
    "object additionalProperties:schema",
    O({}, { additionalProperties: { type: "integer" } }),
    [{ z: 1 }],
    [{ z: "a" }],
  ],
  [
    "properties w/o type:object",
    { properties: { a: { type: "integer" } } },
    [{ a: 1 }],
    [{ a: "x" }],
  ],
  ["required w/o type", { required: ["a"] }, [{ a: 1 }], [{}]],
  ["enum", { enum: ["a", "b"] }, ["a"], ["c"]],
  ["const", { const: "x" }, ["x"], ["y"]],
  [
    "allOf with a CLOSED $ref",
    { allOf: [{ $ref: "#/components/schemas/Other" }, O({ extra: { type: "boolean" } })] },
    [{ id: 1, extra: true }],
    [{ id: "x" }],
  ],
  [
    "allOf + additionalProperties:false",
    { allOf: [{ $ref: "#/components/schemas/Other" }], additionalProperties: false },
    [{ id: 1 }],
    [{ id: 1, z: 1 }],
  ],
  [
    "allOf + unevaluatedProperties:false",
    {
      type: "object",
      allOf: [{ $ref: "#/components/schemas/Other" }],
      unevaluatedProperties: false,
    },
    [{ id: 1 }],
    [{ id: 1, z: 1 }],
  ],
  ["anyOf", { anyOf: [{ type: "integer" }, S({})] }, [1, "a"], [true]],
  ["oneOf", { oneOf: [{ type: "integer" }, S({})] }, [1, "a"], [true]],
  [
    "oneOf + discriminator (annotation)",
    {
      oneOf: [
        O({ k: { const: "a" } }, { required: ["k"] }),
        O({ k: { const: "b" } }, { required: ["k"] }),
      ],
      discriminator: { propertyName: "k" },
    },
    [{ k: "a" }],
    [{ k: "c" }],
  ],
  ["not", { not: { type: "null" } }, [1], [null]],
  [
    "if/then/else",
    { if: { type: "string" }, then: { maxLength: 3 }, else: { type: "integer" } },
    ["ab", 1],
    ["abcd", true],
  ],
  [
    "dependentRequired",
    O({ a: { type: "integer" }, b: { type: "integer" } }, { dependentRequired: { a: ["b"] } }),
    [{ a: 1, b: 2 }],
    [{ a: 1 }],
  ],
  [
    "dependentSchemas",
    O({ a: { type: "integer" } }, { dependentSchemas: { a: { required: ["b"] } } }),
    [{ a: 1, b: 2 }],
    [{ a: 1 }],
  ],
  ["array items", { type: "array", maxItems: 5, items: { type: "integer" } }, [[1]], [["a"]]],
  [
    "array uniqueItems + maxItems",
    { type: "array", uniqueItems: true, maxItems: 5, items: { type: "integer" } },
    [[1, 2]],
    [[1, 1]],
  ],
  [
    "array uniqueItems without maxItems",
    { type: "array", uniqueItems: true, items: { type: "integer" } },
    [[1]],
    [[1, 1]],
  ],
  [
    "contains/minContains/maxContains",
    {
      type: "array",
      maxItems: 9,
      items: { type: "integer" },
      contains: { const: 1 },
      minContains: 1,
      maxContains: 2,
    },
    [[1]],
    [[2]],
  ],
  [
    "prefixItems + items:false",
    {
      type: "array",
      prefixItems: [{ type: "number" }, { type: "number" }],
      minItems: 2,
      maxItems: 2,
      items: false,
    },
    [[1, 2]],
    [[1]],
  ],
  [
    "unevaluatedItems (1-tuple)",
    { type: "array", prefixItems: [{ type: "integer" }], unevaluatedItems: false },
    [[1]],
    [[1, 2]],
  ],
  [
    "string pattern (bounded)",
    { type: "string", pattern: "^[a-z]+$", maxLength: 10 },
    ["abc"],
    ["ABC"],
  ],
  ["string pattern without maxLength", { type: "string", pattern: "^[a-z]+$" }, ["abc"], ["ABC"]],
  [
    "number min/max/exclusive/multipleOf",
    { type: "number", minimum: 0, exclusiveMaximum: 10, multipleOf: 0.5 },
    [1.5],
    [10, 0.3],
  ],
  ["object min/maxProperties", O({}, { minProperties: 1, maxProperties: 2 }), [{ a: 1 }], [{}]],
  [
    "propertyNames",
    O(
      {},
      {
        propertyNames: { type: "string", maxLength: 3 },
        additionalProperties: { type: "integer" },
      },
    ),
    [{ a: 1 }],
    [{ abcd: 1 }],
  ],
  [
    "patternProperties + propertyNames",
    O({}, { patternProperties: { "^x-": { type: "integer" } }, propertyNames: { maxLength: 8 } }),
    [{ "x-a": 1 }],
    [{ "x-a": "s" }],
  ],
  [
    "patternProperties without propertyNames",
    O({}, { patternProperties: { "^x-": { type: "integer" } } }),
    [{ "x-a": 1 }],
    [{ "x-a": "s" }],
  ],
  ["format unknown 'phone'", S({ format: "phone" }), ["x"], []],
  ["default (annotation)", S({ default: "a" }), ["a"], [1]],
  [
    "examples/example/title/description/deprecated/$comment",
    S({
      examples: ["a"],
      example: "a",
      title: "T",
      description: "D",
      deprecated: true,
      $comment: "c",
    }),
    ["a"],
    [1],
  ],
  ["readOnly", S({ readOnly: true }), ["a"], []],
  ["nullable:true (OAS 3.0)", S({ nullable: true }), [], []],
  [
    "contentEncoding/contentMediaType",
    S({ contentEncoding: "base64", contentMediaType: "application/json" }),
    ["e30="],
    [],
  ],
  [
    "xml / externalDocs annotations",
    S({ xml: { name: "x" }, externalDocs: { url: "https://x" } }),
    ["a"],
    [1],
  ],
  [
    "$defs via the full pointer",
    O({ a: { $ref: "#/components/schemas/T/$defs/D" } }, { $defs: { D: { type: "integer" } } }),
    [{ a: 1 }],
    [{ a: "x" }],
  ],
  [
    "$ref with siblings",
    { $ref: "#/components/schemas/Other", description: "d" },
    [{ id: 1 }],
    [{ id: "x" }],
  ],
  ["boolean schemas", O({ a: true, b: false }), [{ a: 1 }], [{ b: 1 }]],
  [
    "recursive via $ref",
    O({ child: { $ref: "#/components/schemas/T" } }),
    [{ child: { child: {} } }],
    [{ child: 1 }],
  ],
  ["$schema draft-07", S({ $schema: "http://json-schema.org/draft-07/schema#" }), [], []],
  ["$id", S({ $id: "x" }), [], []],
];

console.log("construct | profile | Ajv (generator options) | openapi-typescript");
for (const [name, schema, valid, invalid] of cases) {
  const doc = mkdoc(schema);
  const diagnostics = validateProfile(doc, { builtins: BUILTIN_CONVENTIONS });
  const errors = errorsOf(diagnostics).map((d) => d.code);
  const plan = planContract(structuredClone(doc), opts);
  let ajvResult = "-";
  let tsResult = "-";
  if (plan.plan) {
    try {
      const { schemas } = schemaSet(doc, plan.plan);
      const ajv = new AjvDraft2020({
        allErrors: false,
        ownProperties: true,
        strict: true,
        strictTypes: true,
        strictTuples: true,
        strictRequired: false,
        allowUnionTypes: true,
        multipleOfPrecision: 8,
        schemas,
      });
      addFormats(ajv, { mode: "full" });
      for (const keyword of ["example", "discriminator", "xml", "externalDocs"])
        ajv.addKeyword({ keyword });
      const validate = ajv.getSchema("apixa-contract:/schemas/T");
      const wrong = [
        ...valid.filter((x) => !validate(x)).map((x) => `rejects-valid ${JSON.stringify(x)}`),
        ...invalid.filter((x) => validate(x)).map((x) => `accepts-invalid ${JSON.stringify(x)}`),
      ];
      ajvResult = wrong.length ? `BEHAVIOR ${wrong.join("; ")}` : "ok";
    } catch (error) {
      ajvResult = `THROWS ${error.message.split("\n")[0].slice(0, 110)}`;
    }
    try {
      const text = astToString(await openapiTS(doc));
      const m = /\n\s{8}T: ([\s\S]*?);\n\s{8}Other:/.exec(text);
      tsResult = m ? m[1].replace(/\s+/g, " ").slice(0, 120) : "ok";
    } catch (error) {
      tsResult = `THROWS ${error.message.split("\n")[0].slice(0, 80)}`;
    }
  }
  console.log(
    `${name} | ${errors.join(",") || "ok"} | ${plan.plan ? ajvResult : "(no plan)"} | ${tsResult}`,
  );
}

// Which of the 24 known formats do the validators ASSERT? (SCH-14, SCH-15)
const ajv = new AjvDraft2020({ strict: true, strictTypes: true, allowUnionTypes: true });
addFormats(ajv, { mode: "full" });
const samples = {
  date: ["2020-01-01", "2020-13-01"],
  time: ["12:00:00Z", "99:00:00Z"],
  "date-time": ["2020-01-01T00:00:00Z", "yesterday"],
  duration: ["P1D", "1 day"],
  uri: ["https://a.b/c", "not a uri"],
  "uri-reference": ["/a/b", "http://[::1"],
  "uri-template": ["/a/{b}", "/a/{b"],
  url: ["https://example.com", "nope"],
  email: ["a@b.co", "nope"],
  hostname: ["a.example", "-bad-"],
  ipv4: ["1.2.3.4", "999.1.1.1"],
  ipv6: ["::1", "zz"],
  regex: ["^a+$", "("],
  uuid: ["123e4567-e89b-12d3-a456-426614174000", "x"],
  "json-pointer": ["/a/b", "a/b"],
  "json-pointer-uri-fragment": ["#/a", "a"],
  "relative-json-pointer": ["1/a", "/a"],
  byte: ["aGVsbG8=", "!!"],
};
console.log("\nformat | asserted?");
for (const format of KNOWN_FORMATS) {
  if (["int32", "int64", "float", "double"].includes(format)) {
    const v = ajv.compile({ type: "number", format });
    const sample = { int32: 2 ** 31, int64: 2 ** 70, float: 1e39, double: 1e999 }[format];
    console.log(
      `${format} | number; ${Number.isFinite(sample) ? `rejects ${sample}: ${!v(sample)}` : "no range check"}`,
    );
  } else if (samples[format]) {
    const v = ajv.compile({ type: "string", format });
    console.log(
      `${format} | ${v(samples[format][0]) ? "accepts a valid value" : "REJECTS THE VALID SAMPLE"}; rejects an invalid one: ${!v(samples[format][1])}`,
    );
  } else console.log(`${format} | annotation (always valid)`);
}

console.log(
  "url https://a.b is valid?",
  ajv.compile({ type: "string", format: "url" })("https://a.b"),
  "(a stricter rule than uri: see SCH-15)",
);

// Phase 2 corrections (2026-12-16): the approved decisions on vendor extensions (Q-1) and dialect identifiers (Q-4).
// What do the generator's real tools do with an `x-*` keyword and with the OpenAPI dialect id? (EXT-6, SCH-23)
{
  const OAS = "https://spec.openapis.org/oas/3.1/dialect/base";
  const JS = "https://json-schema.org/draft/2020-12/schema";
  const strictOptions = {
    allErrors: false,
    ownProperties: true,
    strict: true,
    strictTypes: true,
    strictTuples: true,
    strictRequired: false,
    allowUnionTypes: true,
    multipleOfPrecision: 8,
  };
  const attempt = (label, schema, samples) => {
    try {
      const a = new AjvDraft2020(strictOptions);
      addFormats(a, { mode: "full" });
      for (const keyword of ["example", "discriminator", "xml", "externalDocs"])
        a.addKeyword({ keyword });
      const v = a.compile(schema);
      const wrong = samples.filter(([value, expected]) => v(value) !== expected);
      console.log(`${label} | ${wrong.length ? "BEHAVIOR " + JSON.stringify(wrong) : "ok"}`);
    } catch (error) {
      console.log(`${label} | THROWS ${error.message.split("\n")[0].slice(0, 100)}`);
    }
  };
  const base = { type: "string", maxLength: 3 };
  const samples = [
    ["abc", true],
    ["abcd", false],
  ];
  console.log("\nphase 2 corrections: Ajv (generator options) with `$schema` and `x-*`");
  attempt("Ajv: no $schema", base, samples);
  attempt("Ajv: $schema = JSON Schema 2020-12", { ...base, $schema: JS }, samples);
  attempt("Ajv: $schema = OAS 3.1 base dialect", { ...base, $schema: OAS }, samples);
  attempt("Ajv: x-vendor keyword", { ...base, "x-vendor": { a: 1 } }, samples);
  attempt(
    "Ajv: x-vendor inside a subschema",
    { type: "object", properties: { a: { ...base, "x-vendor": 1 } } },
    [
      [{ a: "abc" }, true],
      [{ a: "abcd" }, false],
    ],
  );
  attempt(
    "Ajv: $schema OAS + x-vendor removed first",
    (({ $schema, ...rest }) => rest)({ ...base, $schema: OAS }),
    samples,
  );
  attempt(
    "Ajv: OAS-only annotations (discriminator, xml, example, externalDocs)",
    { ...base, example: "a", xml: { name: "x" }, externalDocs: { url: "https://x" } },
    samples,
  );
  const dialectDoc = mkdoc({ ...base, $schema: OAS, "x-vendor": { a: 1 } });
  dialectDoc.jsonSchemaDialect = OAS;
  try {
    const text = astToString(await openapiTS(dialectDoc));
    const m = /\n\s{8}T: ([\s\S]*?);\n\s{8}Other:/.exec(text);
    console.log(
      `openapi-typescript: $schema OAS, jsonSchemaDialect and x-vendor | accepted; T = ${m ? m[1].replace(/\s+/g, " ") : "?"}`,
    );
  } catch (error) {
    console.log(
      `openapi-typescript: $schema OAS, jsonSchemaDialect and x-vendor | THROWS ${error.message.split("\n")[0].slice(0, 80)}`,
    );
  }
}
