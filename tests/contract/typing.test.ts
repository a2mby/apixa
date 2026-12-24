// SCH-10: the reader's typing rule (APX085) and Ajv's strict mode agree, in both directions: what passes the reader
// compiles, and what the reader refuses does not. The reader has no dependency; the comparison is what keeps it honest.
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { describe, expect, it } from "vitest";
import { BUILTIN_CONVENTIONS } from "@apixa/core";
import { validateProfile } from "@apixa/contract";
import minimal from "../../docs/contracts/examples/minimal.apixa.json";

const OTHER = "#/components/schemas/X";
const T = { type: "string", maxLength: 5 };
const VALID: Record<string, object> = {
  "a type beside its keywords": { type: "object", required: ["a"], properties: { a: T } },
  "no type and no typed keyword": { enum: ["a", 1, null] },
  "an empty schema": {},
  "a union type": { type: ["string", "null"], maxLength: 5 },
  "integer satisfies a number keyword": { type: "integer", minimum: 1, multipleOf: 2 },
  "allOf inherits the type of its parent": { type: "object", allOf: [{ required: ["a"] }] },
  "anyOf narrows a union": {
    type: ["string", "integer"],
    anyOf: [
      { type: "string", maxLength: 3 },
      { type: "integer", minimum: 1 },
    ],
  },
  "not, if and then inherit the type": {
    type: "object",
    not: { required: ["z"] },
    if: { required: ["a"] },
    then: { minProperties: 2 },
  },
  "dependentSchemas inherit the type": {
    type: "object",
    dependentSchemas: { a: { required: ["b"] } },
  },
  "propertyNames are strings": {
    type: "object",
    propertyNames: { maxLength: 5 },
    additionalProperties: T,
  },
  "a closed tuple": { type: "array", prefixItems: [T, T], minItems: 2, items: false },
  "a tuple bounded by maxItems": { type: "array", prefixItems: [T], minItems: 1, maxItems: 1 },
  "contains with bounds": { type: "array", contains: T, minContains: 0, maxContains: 2 },
  "a numeric format": { type: "integer", format: "int32" },
  "$ref with siblings": { type: "object", properties: { a: { $ref: OTHER, description: "d" } } },
  "a property that matches a pattern": {
    type: "object",
    propertyNames: { maxLength: 5 },
    properties: { ab: T },
    patternProperties: { "^a": T },
  },
};
const INVALID: Record<string, object> = {
  "properties without type": { properties: { a: T } },
  "required without type": { required: ["a"] },
  "maxLength without type": { maxLength: 3 },
  "pattern on a number": { type: "number", pattern: "^a$", maxLength: 3 },
  "minimum on a string": { type: "string", minimum: 1 },
  "a property does not inherit a type": { type: "object", properties: { a: { minLength: 1 } } },
  "an array item does not inherit a type": { type: "array", items: { required: ["a"] } },
  "an anyOf member without any type": { anyOf: [{ minLength: 1 }, { type: "null" }] },
  "a type the parent does not allow": { type: "string", maxLength: 3, allOf: [{ type: "number" }] },
  "a keyword of the narrowed-away type": {
    type: ["string", "integer"],
    allOf: [{ type: "integer", maxLength: 3 }],
  },
  "an open tuple": { type: "array", prefixItems: [T, T] },
  "a tuple with a rest": { type: "array", prefixItems: [T], minItems: 1, items: T },
  "if alone": { type: "string", if: { maxLength: 1 } },
  "then alone": { type: "string", then: { maxLength: 1 } },
  "else alone": { type: "string", else: { maxLength: 1 } },
  "minContains alone": { type: "array", minContains: 1 },
  "contains turned off": { type: "array", contains: T, minContains: 0 },
  "minContains above maxContains": { type: "array", contains: T, minContains: 3, maxContains: 1 },
};

const ajvAccepts = (schema: object): boolean => {
  const ajv = new Ajv2020({
    strict: true,
    strictTypes: true,
    strictTuples: true,
    allowMatchingProperties: true, // as the generator does
    strictRequired: false,
    allowUnionTypes: true,
    logger: false,
  });
  (addFormats as unknown as (ajv: Ajv2020) => void)(ajv);
  ajv.addSchema({ $id: "other:x", type: "boolean" });
  try {
    ajv.compile(JSON.parse(JSON.stringify(schema).replaceAll(OTHER, "other:x")));
    return true;
  } catch {
    return false;
  }
};
const readerCodes = (schema: object) => {
  const doc: any = structuredClone(minimal);
  doc.components.schemas.X = { type: "boolean" };
  doc.components.schemas.Probe = structuredClone(schema);
  return validateProfile(doc, { builtins: BUILTIN_CONVENTIONS, secure: false })
    .filter((d) => d.severity === "error")
    .map((d) => d.code);
};

describe("SCH-10: the reader and Ajv strict mode agree", () => {
  it.each(Object.entries(VALID))("accepted by both: %s", (_name, schema) => {
    expect(ajvAccepts(schema)).toBe(true);
    expect(readerCodes(schema)).toEqual([]);
  });
  it.each(Object.entries(INVALID))("refused by both: %s", (_name, schema) => {
    expect(ajvAccepts(schema)).toBe(false);
    expect(readerCodes(schema)).toContain("APX085");
  });
  it("never runs a pattern of the contract, so validating cannot backtrack", () => {
    const started = performance.now();
    // the ReDoS heuristic does not know this shape; running it against the name below takes hours
    readerCodes({
      type: "object",
      propertyNames: { maxLength: 50 },
      properties: { [`${"a".repeat(45)}!`]: { type: "boolean" } },
      patternProperties: { "^(a|a)*$": { type: "boolean" } },
    });
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
