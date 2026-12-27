// Gate G-2 against the production generator: the generated acceptance client (real Ajv standalone validators and the
// generated config) runs on Core with a fake `Transport`. Store and edge have their own runtime tests in this folder;
// this file covers what they do not: mangled names on the wire, a query array, a DELETE with a
// body, inert envelope metadata, preserved extensions and collisions.
import { HttpError, SchemaValidationError, defineApi } from "@apixa/core";
import type { TransportRequest } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { generateClient } from "@apixa/contract/node";
import { createFakeTransport } from "../helpers/fake-transport.js";
import type { FakeResult } from "../helpers/fake-transport.js";
import contract from "./fixtures/acceptance.apixa.json";
import {
  acceptanceConfig,
  acceptanceNames,
  contractDialects,
  contractExtensions,
  contractResources,
  operationMeta,
} from "./generated/acceptance/acceptance.api.js";
import type { AcceptanceApi } from "./generated/acceptance/acceptance.api.js";

const account = { accountId: 7, name: "Ada", tier: "paid", closedAt: null };

function client(reply: FakeResult = { body: account }) {
  const calls: TransportRequest[] = [];
  const transport = createFakeTransport((request) => {
    calls.push(request);
    return reply;
  });
  return { api: defineApi<AcceptanceApi>()({ ...acceptanceConfig, transport }), calls };
}
const failure = (promise: Promise<unknown>): Promise<any> =>
  promise.then(
    () => expect.fail("expected the call to fail"),
    (error) => error,
  );

describe("mangled names: TypeScript sees the identifier, the wire sees the contract", () => {
  it("sends the contract's paths, methods, query names and bodies", async () => {
    const listed = client({ body: [account] });
    await listed.api.user_accounts.getAll({ query: { status: ["open", "late"], "page-size": 5 } });
    const { api, calls } = client({ status: 204 });
    await api.user_accounts.add_note({ text: "hi" }, { params: { id: 7 } });
    await api.user_accounts.class_({ before: "2026" }, { params: { id: 7 } });
    await api.user_accounts.delete(7);
    expect([...listed.calls, ...calls].map((c) => `${c.method} ${c.url}`)).toEqual([
      "GET https://acceptance.test/v1/user-accounts?status=open&status=late&page-size=5",
      "POST https://acceptance.test/v1/user-accounts/7/notes",
      "DELETE https://acceptance.test/v1/user-accounts/7/notes",
      "DELETE https://acceptance.test/v1/user-accounts/7",
    ]);
    expect(JSON.parse(String(calls[1]!.body))).toEqual({ before: "2026" });
  });

  it("the sidecar records every original name, and operationId as an identity", () => {
    expect(acceptanceNames.resources).toEqual({
      user_accounts: "user-accounts",
      v1_things: "v1.things",
    });
    expect(acceptanceNames.schemas).toEqual({
      User_Account: "User.Account",
      New_Account: "New-Account",
      _2nd_tier: "2nd-tier",
      class_: "class",
      S_: "S",
    });
    expect(acceptanceNames.operations).toEqual({
      "user_accounts.add_note": "add-note",
      "user_accounts.class_": "class",
      "v1_things.v1_list_things": "v1.list_things",
    });
    expect(operationMeta["user_accounts.add_note"].operationId).toBe("2fa.note");
  });
});

describe("every validation phase runs", () => {
  it.each([
    ["query", (api: any) => api.user_accounts.getAll({ query: { "page-size": 500 } }), 0],
    ["query", (api: any) => api.user_accounts.getAll({ query: { status: "open" } }), 0],
    ["body", (api: any) => api.user_accounts.create({ tier: "paid" }), 0],
    ["body", (api: any) => api.user_accounts.class_(undefined, { params: { id: 7 } }), 0],
  ])("an invalid %s is refused before a request", async (phase, call, requests) => {
    const { api, calls } = client();
    const error = await failure(call(api));
    expect(error).toBeInstanceOf(SchemaValidationError);
    expect(error.phase).toBe(phase);
    expect(calls).toHaveLength(requests);
  });

  it("an invalid response is refused, and null stays null", async () => {
    await expect(client().api.user_accounts.getById(7)).resolves.toEqual(account);
    const { closedAt: _, ...lost } = account;
    const error = await failure(client({ body: lost }).api.user_accounts.getById(7));
    expect(error.phase).toBe("response");
  });

  it("an error body is validated by its own status, and an undeclared one is a plain HttpError", async () => {
    const create = (reply: FakeResult) =>
      failure(client(reply).api.user_accounts.create({ name: "Ada" }));
    expect((await create({ status: 409, body: { taken: true } })).data).toEqual({ taken: true });
    expect((await create({ status: 422, body: { code: "bad" } })).data).toEqual({ code: "bad" });
    expect((await create({ status: 409, body: { code: "bad" } })).bodyIssues).toHaveLength(1);
    const undeclared = await create({ status: 500, body: { anything: 1 } });
    expect(undeclared).toBeInstanceOf(HttpError);
    expect(undeclared.data).toEqual({ anything: 1 });
  });

  it("an optional body may be omitted, and is validated when given", async () => {
    const { api, calls } = client({ status: 204 });
    await api.user_accounts.add_note(undefined, { params: { id: 7 } });
    expect(calls[0]!.body ?? null).toBeNull();
    const error = await failure(
      api.user_accounts.add_note({ nope: 1 } as never, { params: { id: 7 } }),
    );
    expect(error.phase).toBe("body");
  });

  it("Idempotency-Key is sent for the operation that declares it, and only there", async () => {
    const { api, calls } = client();
    await api.user_accounts.create({ name: "Ada" });
    await api.user_accounts.getById(7);
    const keys = calls.map((c) => new Headers(c.headers as HeadersInit).get("idempotency-key"));
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBeNull();
  });
});

describe("metadata is carried and never executed", () => {
  it("envelope and pagination do not change what a call returns", async () => {
    const body = [{ pair: ["a", 1] }];
    await expect(client({ body }).api.v1_things.v1_list_things()).resolves.toEqual(body);
    expect(contractResources.v1_things.envelope).toEqual({ unwrap: "data.items" });
    expect(JSON.stringify(acceptanceConfig)).not.toMatch(/unwrap|pagination|x-acme/);
  });

  it("carries every vendor extension and dialect identifier of the contract", () => {
    const written = JSON.stringify(contract).match(/"x-acme[^"]*"/g)!;
    expect(contractExtensions.map((e) => JSON.stringify(e.name)).sort()).toEqual(written.sort());
    expect(contractDialects.map((d) => d.pointer)).toEqual([
      "",
      "/components/schemas/User.Account",
    ]);
  });
});

describe("a collision stops generation", () => {
  it.each([
    ["APX025", (d: any) => (d.components.schemas.User_Account = { type: "boolean" })],
    ["APX025", (d: any) => (d["x-apixa"].resources.v1_things = { path: "/other" })],
    [
      "APX024",
      (d: any) => (d.paths["/user-accounts/{id}/notes"].delete["x-apixa"].name = "add_note"),
    ],
  ])("%s names both originals and writes nothing", async (code, mutate) => {
    const doc = structuredClone(contract);
    mutate(doc);
    const { files, diagnostics } = await generateClient(doc, { name: "acceptance" });
    expect(files.size).toBe(0);
    const found = diagnostics.find((d) => d.code === code)!;
    expect(found.message).toMatch(
      /"User\.Account".*"User_Account"|"v1\.things".*"v1_things"|"add-note".*"add_note"|"add_note".*"add-note"/,
    );
  });

  it("a component that takes a name made from the contract name", async () => {
    const doc: any = structuredClone(contract);
    doc.components.schemas.AcceptanceApi = { type: "boolean" };
    doc.components.schemas.acceptanceNames = { type: "boolean" };
    const { files, diagnostics } = await generateClient(doc, { name: "acceptance" });
    expect(files.size).toBe(0);
    expect(diagnostics.filter((d) => d.code === "APX025")).toHaveLength(2);
  });
});
