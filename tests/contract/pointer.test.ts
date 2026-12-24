import { readFileSync } from "node:fs";
import { BUILTIN_CONVENTIONS } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { pointerFromDisplay, validateProfile } from "@apixa/contract";

const read = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../contract-spike/fixtures/${name}.apixa.json`, import.meta.url), "utf8"),
  );

/** Resolves an RFC 6901 pointer against a document (the reference implementation for these tests). */
function resolve(doc: unknown, pointer: string): { found: boolean; value?: unknown } {
  let node: unknown = doc;
  if (pointer === "") return { found: true, value: node };
  for (const raw of pointer.slice(1).split("/")) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (node === null || typeof node !== "object" || !Object.hasOwn(node, key))
      return { found: false };
    node = (node as Record<string, unknown>)[key];
  }
  return { found: true, value: node };
}

describe("pointers on reader diagnostics (ERR-5, ERR-6)", () => {
  it("converts display paths against the document, so dots and slashes in member names are exact", () => {
    const doc = { paths: { "/v1.0/things": { get: { parameters: [{ name: "a" }] } } } };
    expect(pointerFromDisplay(doc, "$")).toBe("");
    expect(pointerFromDisplay(doc, "$.paths./v1.0/things.get.parameters[0]")).toBe(
      "/paths/~1v1.0~1things/get/parameters/0",
    );
    // an absent member has no pointer of its own: ERR-6 names the object that should have held it
    expect(pointerFromDisplay(doc, "$.paths./missing")).toBe("/paths");
  });

  it("names a parameter by its index, in the operation's list, in the path item's, and through a $ref", () => {
    const doc = {
      paths: {
        "/a/{id}": {
          parameters: [{ $ref: "#/components/parameters/Id" }, { name: "limit", in: "query" }],
          get: { parameters: [{ name: "q", in: "query", schema: {} }] },
        },
      },
      components: { parameters: { Id: { name: "id", in: "path" } } },
    };
    expect(pointerFromDisplay(doc, "$.paths./a/{id}.get.parameters.q.schema")).toBe(
      "/paths/~1a~1{id}/get/parameters/0/schema",
    );
    expect(pointerFromDisplay(doc, "$.paths./a/{id}.get.parameters.limit")).toBe(
      "/paths/~1a~1{id}/parameters/1",
    );
    // a $ref element is the deepest value a pointer can name
    expect(pointerFromDisplay(doc, "$.paths./a/{id}.get.parameters.id.schema")).toBe(
      "/paths/~1a~1{id}/parameters/0",
    );
  });

  it("gives every diagnostic a pointer, and the pointer reaches the offending value when it exists", () => {
    const doc = structuredClone(read("store"));
    const op = doc.paths["/users/{id}"].get;
    op.responses["404"] = {
      description: "x",
      content: { "text/plain": { schema: { type: "string" } } },
    };
    doc.paths["/users"].post.requestBody.content["application/json"].schema = {
      type: "string",
      format: "no-such-format",
    };
    doc.openapi = "3.0.3";
    const diagnostics = validateProfile(doc, { builtins: BUILTIN_CONVENTIONS });
    expect(diagnostics.length).toBeGreaterThan(2);
    for (const d of diagnostics) {
      expect(typeof d.pointer, d.code).toBe("string");
      expect(d.pointer === "" || d.pointer.startsWith("/"), d.code).toBe(true);
    }
    const openapi = diagnostics.find((d) => d.code === "APX001")!;
    expect(openapi.pointer).toBe("/openapi");
    expect(resolve(doc, openapi.pointer)).toEqual({ found: true, value: "3.0.3" });
    const body = diagnostics.find((d) => d.pointer.includes("/responses/404"));
    expect(body, "a diagnostic points into the 404 response").toBeDefined();
    expect(resolve(doc, body!.pointer).found).toBe(true);
  });

  it("keeps `path` as a display string next to the pointer", () => {
    const doc = structuredClone(read("store"));
    doc.openapi = "4.0.0";
    const d = validateProfile(doc, { builtins: BUILTIN_CONVENTIONS })[0]!;
    expect(d.path).toBe("$.openapi");
    expect(d.pointer).toBe("/openapi");
  });
});
