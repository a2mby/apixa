import { readFileSync } from "node:fs";
import { test } from "vitest";
import assert from "node:assert/strict";
import type { Contract } from "./contract.js";
import {
  findNonJson,
  canonicalStringify,
  reverseKeys,
  findDanglingRefs,
  collectRefs,
  resolvePointer,
  checkOperationIds,
  checkStructure,
  checkPathParams,
  findUnsafeKeys,
  listOperations,
  EXECUTION_VOCABULARY,
} from "./support/contract-checks.js";

const text = readFileSync(new URL("./fixtures/store.contract.json", import.meta.url), "utf8");
const contract = JSON.parse(text) as Contract;
const clone = () => structuredClone(contract) as any;

test("A1 serializable: JSON round-trip is identical", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(contract)), contract);
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(contract))), JSON.stringify(contract));
});

test("A2 no function / non-JSON value anywhere (recursive walk)", () => {
  assert.deepEqual(findNonJson(contract), []);
});

test("A3 deterministic: canonical output is identical for any authoring key order", () => {
  const a = canonicalStringify(contract),
    b = canonicalStringify(reverseKeys(contract));
  assert.notEqual(
    JSON.stringify(contract),
    JSON.stringify(reverseKeys(contract)),
    "precondition: raw key order really differs",
  );
  assert.equal(a, b);
});

test("A4 every $ref resolves; refs are local; none dangling", () => {
  const refs = collectRefs(contract);
  assert.ok(refs.length > 20, `expected many refs, got ${refs.length}`);
  assert.deepEqual(findDanglingRefs(contract), []);
  assert.equal(
    resolvePointer({ a: { "b/c": { "d~e": 1 } } }, "#/a/b~1c/d~0e").found,
    true,
    "RFC 6901 escapes",
  );
});

test("A5 operationIds are unique and present; path params declared", () => {
  assert.deepEqual(checkOperationIds(contract), []);
  assert.deepEqual(checkPathParams(contract), []);
  const ids = listOperations(contract).map((o) => o.op.operationId);
  assert.equal(new Set(ids).size, ids.length);
});

test("A6 metadata is separate from execution policy (closed-world structure, no execution vocabulary)", () => {
  assert.deepEqual(checkStructure(contract), []);
  // legitimate DATA that merely looks like execution vocabulary must not trigger a false RED:
  const c = clone();
  c.components.schemas.User.properties.timeout = { type: "integer" }; // a field called "timeout" is user data
  c.components.schemas.User.properties.retry = { type: "boolean" };
  c.paths["/users"].get.responses["200"].headers = { Retry: { schema: { type: "string" } } };
  assert.deepEqual(checkStructure(c), [], "property names / header names are data");
  // x-apixa hints use none of the execution words
  const text =
    JSON.stringify(contract["x-apixa"]) +
    JSON.stringify(listOperations(contract).map((o) => o.op["x-apixa"]));
  for (const w of EXECUTION_VOCABULARY)
    assert.ok(!new RegExp(`"${w}"\\s*:`).test(text), `x-apixa leaks "${w}"`);
});

/* ---------------- RED cases: each mutation must be DETECTED ---------------- */
test("RED-1 a function value is detected", () => {
  const c = clone();
  c.paths["/users"].get["x-apixa"].transform = (x: unknown) => x;
  const found = findNonJson(c);
  assert.equal(found.length, 1);
  assert.match(found[0] ?? "", /function value is not JSON/);
  assert.ok(
    checkStructure(c).some((m) => /unknown key/.test(m)),
    "also an unknown structural key",
  );
});
test("RED-2 a dangling $ref is detected", () => {
  const c = clone();
  c.paths["/users"].post.requestBody.content["application/json"].schema.$ref =
    "#/components/schemas/Usr";
  const found = findDanglingRefs(c);
  assert.deepEqual(found, [
    '#/paths/~1users/post/requestBody/content/application~1json/schema: dangling $ref "#/components/schemas/Usr"',
  ]);
});
test("RED-3 an execution-policy key is detected (operation + document level)", () => {
  const c = clone();
  c.paths["/users"].get.retry = { attempts: 3 };
  c.timeout = 5000;
  c.paths["/users"].get["x-apixa"].middleware = [];
  const found = checkStructure(c);
  assert.equal(found.filter((m) => /EXECUTION-POLICY/.test(m)).length, 3);
});
test("RED-4 duplicate operationId and external $ref are detected", () => {
  const c = clone();
  c.paths["/users"].post.operationId = "listUsers";
  c.components.schemas.User.properties.x = { $ref: "https://example.com/x.json" };
  assert.equal(checkOperationIds(c).length, 1);
  assert.equal(findDanglingRefs(c).length, 1);
});
test("A7 no prototype-poisoning keys anywhere (__proto__, constructor, prototype)", () => {
  assert.deepEqual(findUnsafeKeys(contract), []);
});
test("RED-6 __proto__ as a schema property name is detected (JSON.parse keeps it as an OWN key)", () => {
  const c = JSON.parse(
    JSON.stringify(contract).replace('"deletedAt":', '"__proto__":{"type":"boolean"},"deletedAt":'),
  ); // raw JSON text, so the key is real
  assert.equal(Object.hasOwn(c.components.schemas.User.properties, "__proto__"), true);
  const found = findUnsafeKeys(c);
  assert.equal(found.length, 1);
  assert.deepEqual(
    checkStructure(c),
    [],
    "structure check alone would NOT catch a property NAME: that is why A7 exists",
  );
});
test("RED-7 execution words / unknown keys BELOW x-apixa are detected (closed world, not just first level)", () => {
  const c = clone();
  const u = c["x-apixa"].resources.users;
  u.pagination = {
    strategy: "page",
    retry: 3,
    params: { page: "p", buildRequest: "fn" },
    fields: { data: "items", parseList: "x" },
  };
  u.envelope = { unwrap: "data", timeout: 1 };
  const found = checkStructure(c);
  assert.equal(found.filter((m) => /EXECUTION-POLICY/.test(m)).length, 4);
});
test("RED-5 non-deterministic raw serialization is still canonicalised", () => {
  const c = clone();
  const shuffled = reverseKeys(c) as Contract;
  assert.notEqual(JSON.stringify(c), JSON.stringify(shuffled));
  assert.equal(canonicalStringify(c), canonicalStringify(shuffled));
});
