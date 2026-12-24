// A contract is self-contained (SCH-4): nothing in it may make validating or generating read a file or a URL.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BUILTIN_CONVENTIONS } from "@apixa/core";
import { foreignView, validateProfile } from "@apixa/contract";
import { generateClient } from "@apixa/contract/node";

const minimal = (): any =>
  JSON.parse(
    readFileSync(
      new URL("../../docs/contracts/examples/minimal.apixa.json", import.meta.url),
      "utf8",
    ),
  );
const requests: string[] = [];
const server = createServer((request, response) => {
  requests.push(request.url!);
  response.end('{"type":"string"}');
});
beforeAll(() => new Promise<void>((done) => server.listen(0, "127.0.0.1", done)));
afterAll(() => new Promise((done) => server.close(done)));
const url = () => `http://127.0.0.1:${(server.address() as AddressInfo).port}/x`;
const external = () => ({ $ref: url() });

const user = (doc: any) => doc.components.schemas.User;
const parameter = () => ({ name: "q", in: "query", schema: external() });
const REJECTED: Record<string, (doc: any) => void> = {
  "a path-level parameter that every operation overrides": (doc) => {
    const item = doc.paths["/users"];
    item.parameters = [parameter()];
    item.get.parameters = [{ name: "q", in: "query", schema: { type: "string" } }];
  },
  "a component parameter that every operation overrides": (doc) => {
    doc.components.parameters = { Q: parameter() };
    const item = doc.paths["/users"];
    item.parameters = [{ $ref: "#/components/parameters/Q" }];
    item.get.parameters = [{ name: "q", in: "query", schema: { type: "string" } }];
  },
  "a parameter of a path without operations": (doc) => {
    doc.paths["/empty"] = { parameters: [parameter()] };
  },
  "a discriminator mapping": (doc) => {
    user(doc).discriminator = { propertyName: "name", mapping: { a: url() } };
  },
};
const DATA: Record<string, (doc: any) => void> = {
  "a schema example": (doc) => (user(doc).example = external()),
  "schema examples": (doc) => (user(doc).examples = [external()]),
  "a schema default": (doc) => (user(doc).default = external()),
  "a const": (doc) => (user(doc).properties.k = { const: external() }),
  "an enum": (doc) => (user(doc).properties.k = { enum: [external()] }),
  "a media type example": (doc) =>
    (doc.paths["/users"].get.responses["200"].content["application/json"].example = external()),
  "a media type example object": (doc) =>
    (doc.paths["/users"].get.responses["200"].content["application/json"].examples = {
      one: external(),
    }),
  "the value of an example object": (doc) =>
    (doc.paths["/users"].get.responses["200"].content["application/json"].examples = {
      one: { value: external() },
    }),
  "an external example value": (doc) =>
    (doc.paths["/users"].get.responses["200"].content["application/json"].examples = {
      one: { externalValue: url() },
    }),
  "a parameter example": (doc) =>
    (doc.paths["/users"].get.parameters = [
      { name: "q", in: "query", schema: { type: "string" }, example: external() },
    ]),
  "a vendor extension": (doc) => (user(doc)["x-vendor"] = external()),
};

const codes = (doc: unknown) =>
  validateProfile(doc, { builtins: BUILTIN_CONVENTIONS }).map((d) => d.code);

describe("a contract never makes Apixa fetch anything", () => {
  it.each(Object.entries(REJECTED))("%s is checked, so its external $ref is refused", (_, edit) => {
    const doc = minimal();
    edit(doc);
    expect(codes(doc)).toContain("APX006");
  });

  it.each(Object.entries({ ...REJECTED, ...DATA }))(
    "%s: generating sends no request",
    async (name, edit) => {
      const doc = minimal();
      edit(doc);
      const { files } = await generateClient(doc, { name: "probe" });
      if (name in DATA) expect(files.size).toBeGreaterThan(0);
      // `<name>.openapi.json`, which `-b` hands to OpenAPI Generator
      if (name in DATA) expect(JSON.stringify(foreignView(doc))).not.toContain(url());
      expect(requests.splice(0)).toEqual([]);
    },
  );

  it.each(["mapped.json#/A", "./a.yaml", "file:///etc/hosts", "#%2F..%2Fa", "C:\\a", 5])(
    "a discriminator mapping of %j is refused",
    (value) => {
      const doc = minimal();
      user(doc).discriminator = { propertyName: "name", mapping: { a: value } };
      expect(codes(doc)).toEqual(["APX006"]);
      user(doc).discriminator.mapping.a = "#/components/schemas/Missing";
      expect(codes(doc)).toEqual(["APX005"]);
      for (const local of ["User", "#/components/schemas/User"]) {
        user(doc).discriminator.mapping.a = local;
        expect(codes(doc)).toEqual([]);
      }
    },
  );

  it("a reference into example data is refused: no rule has checked what is there", () => {
    for (const target of ["User/example", "User/properties", "User/required"]) {
      const doc = minimal();
      user(doc).example = { discriminator: { propertyName: "name", mapping: { a: url() } } };
      doc.components.schemas.Alias = { $ref: `#/components/schemas/${target}` };
      expect(codes(doc), target).toEqual(["APX006"]);
    }
    const inside = minimal();
    inside.components.schemas.Alias = { $ref: "#/components/schemas/User/properties/name" };
    expect(codes(inside)).toEqual([]);
    const doc = minimal();
    doc.components.parameters = {
      Q: { name: "q", in: "query", schema: { type: "string" }, example: parameter() },
    };
    doc.paths["/users"].get.parameters = [{ $ref: "#/components/parameters/Q/example" }];
    expect(codes(doc)).toContain("APX006");
  });

  it("a percent-encoded reference in example data is not read as a file name", async () => {
    const doc = minimal();
    // `#%2Finfo` resolves for this reader (RFC 6901 fragment), and is a file name to the type tool
    const secret = "#%2Finfo";
    writeFileSync(secret, '"read from disk"');
    try {
      user(doc).example = { $ref: secret };
      const { files } = await generateClient(doc, { name: "probe" });
      expect(files.size).toBeGreaterThan(0);
      expect([...files.values()].join("")).not.toContain("read from disk");
    } finally {
      rmSync(secret);
    }
  });
});
