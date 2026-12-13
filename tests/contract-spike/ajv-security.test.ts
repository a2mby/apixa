// Ajv security review (PR #168): what the generated validators do with hostile input. Measured numbers are in
// the README ("Ajv security"); these tests pin the behaviours the review relied on.
import { SchemaValidationError, defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { storeConfig } from "./generated/store.api.js";
import type { StoreApi } from "./generated/store.api.js";
import * as E from "./generated/edge/validators.mjs";
import * as V from "./generated/validators.mjs";
import { fromJsonSchemaValidator } from "./support/standard-schema-adapter.js";
import type { AjvLikeError, AjvLikeValidate } from "./support/standard-schema-adapter.js";

const item = { id: 1, name: "n", role: "admin" };
const time = <T>(f: () => T): [T, number] => {
  const t = performance.now();
  const r = f();
  return [r, performance.now() - t];
};

describe("allErrors is OFF: a hostile response cannot be amplified into thousands of error objects", () => {
  it("a 100k-element invalid array yields ONE error, not 3 per element", () => {
    const hostile = Array.from({ length: 100_000 }, (_, i) => ({
      id: String(i),
      email: "x",
      extra: 1,
    }));
    const [ok, ms] = time(() => V.listUsers_query === undefined || E.item_list(hostile));
    expect(ok).toBe(false);
    expect(E.item_list.errors).toHaveLength(1);
    expect(ms).toBeLessThan(500); // generous: measured ~0.2 ms; with allErrors it is ~25 ms and 300k error objects
  });
  it("the adapter bounds the issue list anyway (defence in depth for an --all-errors build)", () => {
    const errors: AjvLikeError[] = Array.from({ length: 10_000 }, (_, i) => ({
      instancePath: `/${i}`,
      keyword: "type",
      params: { type: "string" },
    }));
    const flood = Object.assign((_: unknown): _ is never => false, {
      errors,
    }) as unknown as AjvLikeValidate;
    const issues = (
      fromJsonSchemaValidator(flood)["~standard"].validate([]) as { issues: unknown[] }
    ).issues;
    expect(issues).toHaveLength(100);
    const tight = fromJsonSchemaValidator(flood, { maxIssues: 3 })["~standard"].validate([]) as {
      issues: unknown[];
    };
    expect(tight.issues).toHaveLength(3);
  });
});

describe("expensive keywords are bounded by the contract, then short-circuited", () => {
  it("uniqueItems is quadratic, but maxItems (required by the secure profile) is checked first", () => {
    const tags = Array.from({ length: 50_000 }, (_, i) => ({ i }));
    const [ok, ms] = time(() => E.Item({ ...item, tags }));
    expect(ok).toBe(false);
    expect(E.Item.errors?.[0]?.keyword).toBe("maxItems");
    expect(ms).toBeLessThan(200);
  });
  it("format on a bounded string: maxLength rejects a megabyte string before the format regex runs", () => {
    const [ok, ms] = time(() =>
      V.User({
        id: 1,
        email: `${"a".repeat(1_000_000)}@x.io`,
        name: "n",
        deletedAt: null,
        role: "admin",
      }),
    );
    expect(ok).toBe(false);
    expect(V.User.errors?.[0]?.keyword).toBe("maxLength");
    expect(ms).toBeLessThan(100);
  });
});

describe("ownProperties: only OWN properties count", () => {
  it("an object that merely INHERITS the required fields is rejected", () => {
    const inherited = Object.create({ id: 1, name: "n", role: "admin" });
    expect(E.Item(inherited)).toBe(false);
    expect(E.Item({ ...item })).toBe(true);
  });
  it("a JSON.parse'd own `__proto__` key is just an unexpected property: rejected, and Object.prototype is untouched", () => {
    const payload = JSON.parse('{"id":1,"name":"n","role":"admin","__proto__":{"polluted":true}}');
    expect(E.Item(payload)).toBe(false);
    expect(E.Item.errors?.[0]?.keyword).toBe("additionalProperties");
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });
});

describe("recursion bombs fail CLOSED with a validation issue, never an untyped RangeError", () => {
  const nested = (depth: number) => {
    let node: unknown = { id: 1, name: "x", children: [] };
    for (let i = 0; i < depth; i++) node = { id: 1, name: "x", children: [node] };
    return node;
  };
  it("the raw standalone validator overflows the stack (this is why the adapter catches it)", () => {
    expect(() => V.Category(nested(50_000))).toThrow(RangeError);
  });
  it("the adapter turns the overflow into an issue", () => {
    const result = fromJsonSchemaValidator(V.Category)["~standard"].validate(nested(50_000));
    expect(result).toEqual({ issues: [{ message: "Value is nested too deeply to validate" }] });
  });
  it("reasonable depth still validates", () => {
    expect(V.Category(nested(500))).toBe(true);
  });
  it("through Core: a hostile deeply nested PARSED response is a SchemaValidationError (not a RangeError, not a pass)", async () => {
    // A minimal transport (not the fake helper, whose JSON.stringify would overflow first) hands Core a parsed body.
    const body = nested(8_000);
    const transport = {
      async request() {
        return {
          status: 200,
          headers: new Headers({ "content-type": "application/json" }),
          raw: new Response("{}"),
          body,
        };
      },
    };
    const api = defineApi<StoreApi>()({ ...storeConfig, transport }) as any;
    const error = await api.categories.getById(1).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(SchemaValidationError);
    expect((error as SchemaValidationError).phase).toBe("response");
    expect((error as SchemaValidationError).issues).toEqual([
      { message: "Value is nested too deeply to validate" },
    ]);
  });
  it("and a moderately deep response (2000 levels) still validates", async () => {
    const body = nested(2_000);
    const transport = {
      async request() {
        return {
          status: 200,
          headers: new Headers({ "content-type": "application/json" }),
          raw: new Response("{}"),
          body,
        };
      },
    };
    const api = defineApi<StoreApi>()({ ...storeConfig, transport }) as any;
    await expect(api.categories.getById(1)).resolves.toBeDefined();
  });
});

describe("the generated validators never compile code at run time", () => {
  it("no `new Function`, `eval` or `require` calls (the standalone bundle is plain code)", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(
      new URL("./generated/edge/validators.mjs", import.meta.url),
      "utf8",
    );
    expect(source).not.toMatch(/\bnew\s+Function\b|\beval\s*\(/);
    expect(source).not.toMatch(/^\s*import\s/m);
  });
});
