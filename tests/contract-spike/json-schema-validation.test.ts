// Test B: JSON Schema 2020-12 -> Ajv standalone validator -> Standard Schema V1 adapter.
// The validators under test are the committed, GENERATED standalone module: no Ajv is installed here,
// so this also proves the artefact is self-contained.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as V from "./generated/validators.mjs";
import { fromJsonSchemaValidator } from "./support/standard-schema-adapter.js";

const validatorsUrl = new URL("./generated/validators.mjs", import.meta.url);
const validatorsSource = readFileSync(validatorsUrl, "utf8");

const user = { id: 7, email: "ada@example.com", name: "Ada", deletedAt: null, role: "admin" };

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

const issuesOf = (schema: ReturnType<typeof fromJsonSchemaValidator>, value: unknown) => {
  const result = schema["~standard"].validate(value);
  if (result instanceof Promise) throw new Error("validators must be synchronous");
  return result.issues ?? [];
};

describe("JSON Schema 2020-12 vocabulary through the generated standalone validators", () => {
  it("accepts valid data, including a required-but-nullable field", () => {
    expect(V.User(user)).toBe(true);
    expect(V.User({ ...user, deletedAt: "2024-01-01T00:00:00Z", nickname: "ada" })).toBe(true);
  });

  it("reports required, additionalProperties, enum, format and type violations with child paths", () => {
    const schema = fromJsonSchemaValidator(V.User);
    expect(issuesOf(schema, { ...user, email: undefined })).toEqual([
      { message: 'Required property "email" is missing', path: ["email"] },
    ]);
    expect(issuesOf(schema, { ...user, extra: 1 })).toEqual([
      { message: 'Unexpected property "extra"', path: ["extra"] },
    ]);
    expect(issuesOf(schema, { ...user, role: "root" })).toEqual([
      { message: 'Expected one of "admin", "member", "guest"', path: ["role"] },
    ]);
    expect(issuesOf(schema, { ...user, email: "nope" }).map((i) => i.message)).toEqual([
      'Must match format "email"',
    ]);
    expect(issuesOf(schema, { ...user, id: "7" })).toEqual([
      { message: "Expected integer, received string", path: ["id"] },
    ]);
  });

  it("resolves $ref to a shared component and nested $ref chains (ArchiveResponse -> User -> Role)", () => {
    const body = { archivedAt: "2024-01-01T00:00:00Z", user };
    expect(V.ArchiveResponse(body)).toBe(true);
    const issues = issuesOf(fromJsonSchemaValidator(V.ArchiveResponse), {
      ...body,
      user: { ...user, role: "root" },
    });
    expect(issues.map((i) => i.path)).toEqual([["user", "role"]]);
  });

  it("evaluates a recursive $ref to arbitrary depth and reports the exact path of the first failure", () => {
    const tree = { id: 1, name: "a", children: [{ id: 2, name: "b", children: [] }] };
    expect(V.Category(tree)).toBe(true);
    const bad = { id: 1, name: "a", children: [{ id: 2, name: "b", children: [{ id: "x" }] }] };
    // Fail-fast (allErrors off, the secure default): ONE issue, located at the deepest node that failed.
    const issues = issuesOf(fromJsonSchemaValidator(V.Category), bad);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.path?.slice(0, 4)).toEqual(["children", 0, "children", 0]);
  });

  it("validates tuples (prefixItems + minItems/maxItems), constraints and unions", () => {
    expect(V.Product({ id: 1, name: "n", price: 2, dims: [1, 2] })).toBe(true);
    expect(V.Product({ id: 1, name: "n", price: 2, dims: [1] })).toBe(false);
    expect(V.Product({ id: 1, name: "n", price: 2, dims: [1, 2, 3] })).toBe(false);
    // listUsers_query: minimum/maximum from the `limit` query parameter schema.
    expect(V.listUsers_query({ limit: 100, search: "a" })).toBe(true);
    expect(V.listUsers_query({ limit: 0 })).toBe(false);
    expect(V.listUsers_query({ limit: 101 })).toBe(false);
    expect(V.listUsers_query({ search: "" })).toBe(false); // minLength 1
    // anyOf union of the two error bodies.
    expect(V.users_error({ code: "x", message: "m" })).toBe(true);
    expect(
      V.users_error({ code: "x", message: "m", issues: [{ path: ["a", 0], message: "m" }] }),
    ).toBe(true);
    expect(V.users_error({ nope: true })).toBe(false);
  });
});

describe("Standard Schema V1 adapter", () => {
  it("returns the SAME reference for valid data and never mutates frozen input", () => {
    const input = deepFreeze({ ...user, nickname: "ada" });
    const result = fromJsonSchemaValidator(V.User)["~standard"].validate(input);
    expect(result).toEqual({ value: input });
    expect((result as { value: unknown }).value).toBe(input);
  });

  it("is synchronous, versioned and vendor-tagged", () => {
    const schema = fromJsonSchemaValidator(V.User)["~standard"];
    expect(schema.version).toBe(1);
    expect(schema.vendor).toBe("apixa-json-schema");
    expect(schema.validate(user)).not.toBeInstanceOf(Promise);
  });

  it("maps JSON Pointer escapes and array indexes to Standard Schema paths", () => {
    const issues = issuesOf(fromJsonSchemaValidator(V.ValidationProblem), {
      code: "c",
      message: "m",
      issues: [{ path: ["a", {}], message: "m" }],
    });
    expect(issues.map((i) => i.path)).toEqual(expect.arrayContaining([["issues", 0, "path", 1]]));
  });

  it("treats an absent query as valid only when `optional` is set (Core validates a missing query as undefined)", () => {
    const strict = fromJsonSchemaValidator(V.listUsers_query);
    const optional = fromJsonSchemaValidator(V.listUsers_query, { optional: true });
    expect(strict["~standard"].validate(undefined)).toHaveProperty("issues");
    expect(optional["~standard"].validate(undefined)).toEqual({ value: undefined });
  });

  it("refuses a validator that mutates its input when mutationGuard is 'detect'", () => {
    const mutating = Object.assign(
      (data: unknown): data is object => {
        (data as { coerced?: boolean }).coerced = true; // what Ajv coerceTypes/useDefaults would do
        return true;
      },
      { errors: null },
    );
    const schema = fromJsonSchemaValidator(mutating, { mutationGuard: "detect" });
    expect(() => schema["~standard"].validate({})).toThrow(/mutated its input/);
  });
});

describe("standalone generation: self-contained, eval-free, CSP-compatible", () => {
  it("has no import statements, no Function constructor and no eval", () => {
    expect(validatorsSource).not.toMatch(/^\s*import\s/m);
    expect(validatorsSource).not.toMatch(/\bnew\s+Function\b/);
    expect(validatorsSource).not.toMatch(/\beval\s*\(/);
    // The only `require(` text is a string constant Ajv would use when generating code at runtime.
    const calls = validatorsSource.match(/\brequire\s*\(/g) ?? [];
    const insideStrings = validatorsSource.match(/['"]require\(/g) ?? [];
    expect(calls.length).toBe(insideStrings.length);
  });

  it("runs with code generation from strings disabled (the Node proxy for a CSP without unsafe-eval)", () => {
    const script = `
      import * as V from ${JSON.stringify(validatorsUrl.href)};
      let evalBlocked = false;
      try { new Function("return 1"); } catch (error) { evalBlocked = error instanceof EvalError; }
      const ok = V.User(${JSON.stringify(user)});
      const bad = V.User({ nope: true });
      const recursion = V.Category({ id: 1, name: "a", children: [{ id: 2, name: "b", children: [] }] });
      console.log(JSON.stringify({ evalBlocked, ok, bad, recursion }));
    `;
    const out = execFileSync(
      process.execPath,
      ["--disallow-code-generation-from-strings", "--input-type=module", "-e", script],
      { encoding: "utf8", cwd: fileURLToPath(new URL(".", import.meta.url)) },
    );
    expect(JSON.parse(out)).toEqual({ evalBlocked: true, ok: true, bad: false, recursion: true });
  });
});
