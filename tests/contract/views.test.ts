// SCH-20 (ADR 010, Q-6): one schema with readOnly and writeOnly properties becomes a request and a response view, in
// the generated types and in the generated validators, by the real tools.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { BUILTIN_CONVENTIONS } from "@apixa/core";
import { validateProfile } from "@apixa/contract";
import { generateClient } from "@apixa/contract/node";

type Json = Record<string, any>;
const text = { type: "string", maxLength: 80 };
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: Json) => ({ content: { "application/json": { schema } } });

function contract(schemas: Json, body: Json = ref("User"), response: Json = ref("User")): Json {
  return {
    openapi: "3.1.0",
    info: { title: "Users", version: "1.0.0" },
    servers: [{ url: "https://api.example.com" }],
    paths: {
      "/users": {
        post: {
          operationId: "createUser",
          "x-apixa": { resource: "users", builtin: "create" },
          requestBody: { required: true, ...json(body) },
          responses: { "201": { description: "Created.", ...json(response) } },
        },
      },
    },
    components: { schemas },
    "x-apixa": { profile: "1.1.0", resources: { users: { path: "/users" } } },
  };
}
const User = {
  type: "object",
  properties: {
    id: ref("Id"),
    name: text,
    password: { ...text, writeOnly: true },
    address: ref("Address"),
  },
  required: ["id", "name", "password"],
  additionalProperties: false,
};
const schemas = {
  Id: { type: "string", maxLength: 40, readOnly: true },
  User,
  Address: {
    type: "object",
    properties: { city: text, verified: { type: "boolean", readOnly: true } },
    required: ["city", "verified"],
  },
  Untouched: { type: "object", properties: { readOnly: { type: "boolean" } } },
};
const problems = (doc: Json) =>
  validateProfile(doc, { builtins: BUILTIN_CONVENTIONS })
    .filter((d) => d.severity === "error")
    .map((d) => `${d.code} ${d.path}`);

describe("readOnly and writeOnly", () => {
  it("gives each direction its own validator and type, nested schemas included", async () => {
    const { files, diagnostics } = await generateClient(contract(schemas), { name: "users_api" });
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);

    const folder = mkdtempSync(join(tmpdir(), "apixa-views-"));
    const file = join(folder, "validators.mjs");
    writeFileSync(file, files.get("validators.mjs")!);
    const validators = (await import(pathToFileURL(file).href)) as Record<
      string,
      (v: unknown) => boolean
    >;
    rmSync(folder, { recursive: true });
    const sent = { name: "Ada", password: "pw", address: { city: "London" } };
    const received = { id: "1", name: "Ada", address: { city: "London", verified: true } };
    expect(validators.UserRequest!(sent)).toBe(true);
    expect(validators.UserRequest!({ ...sent, id: "1" })).toBe(false);
    expect(validators.User!(received)).toBe(true);
    expect(validators.User!({ ...received, password: "pw" })).toBe(false);
    expect(validators.User!({ ...received, address: { city: "London" } })).toBe(false);

    const types = files.get("users_api.types.ts")!;
    const typeOf = (name: string) =>
      new RegExp(`\\n        ${name}: \\{([\\s\\S]*?)\\n        \\}`).exec(types)![1]!;
    expect(typeOf("UserRequest")).not.toContain("id");
    expect(typeOf("UserRequest")).toContain('address?: components["schemas"]["AddressRequest"]');
    expect(typeOf("User")).toContain('id: components["schemas"]["Id"]');
    expect(typeOf("User")).not.toContain("password");
    expect(typeOf("Untouched")).toContain("readOnly?: boolean");
    expect(files.get("users_api.api.ts")).toContain("schema: { body: UserRequestSchema");
  });

  it("keeps the name of a schema that only one direction uses", async () => {
    const { files } = await generateClient(
      contract(
        { NewUser: User, Person: User, Id: schemas.Id, Address: schemas.Address },
        ref("NewUser"),
        ref("Person"),
      ),
      { name: "users_api" },
    );
    const api = files.get("users_api.api.ts")!;
    expect(api).toContain("body: NewUserSchema");
    expect(api).not.toContain("NewUserRequest");
  });

  it("refuses a view it cannot derive exactly", () => {
    const broken = (User: Json, more: Json = {}) =>
      problems(contract({ ...schemas, User, ...more }));
    expect(broken(User)).toEqual([]);
    expect(
      broken({
        ...User,
        properties: { ...User.properties, name: { ...text, readOnly: true, writeOnly: true } },
      }),
    ).toEqual(["APX081 $.components.schemas.User.properties.name"]);
    expect(
      broken({ type: "array", items: { type: "string", maxLength: 9, readOnly: true } }),
    ).toEqual(["APX081 $.components.schemas.User.items"]);
    expect(
      broken({
        allOf: [
          { type: "object", properties: { id: ref("Id") } },
          { type: "object", required: ["id"] },
        ],
      }),
    ).toEqual(["APX081 $.components.schemas.User"]);
    expect(broken(User, { UserRequest: { type: "object" } })).toEqual([
      "APX081 $.components.schemas.User",
    ]);
  });

  it("splits a composition whose parts are complete", async () => {
    const { files, diagnostics } = await generateClient(
      contract({
        Base: { type: "object", properties: { id: schemas.Id }, required: ["id"] },
        User: {
          allOf: [ref("Base"), { type: "object", properties: { name: text }, required: ["name"] }],
        },
      }),
      { name: "users_api" },
    );
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(files.get("users_api.types.ts")).toContain(
      'UserRequest: components["schemas"]["BaseRequest"] &',
    );
  });
});
