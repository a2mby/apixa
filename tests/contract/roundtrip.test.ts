// The round-trip gate: defineApi() -> OpenAPI -> generated client. The same scenarios run against the original client and
// the generated one on the same fake transport, and must give the same outcome. The compile-time half (equal call and result
// types) is roundtrip/types.ts, checked by `pnpm typecheck`.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { HttpError, SchemaValidationError, defineApi } from "@apixa/core";
import { format, resolveConfig } from "prettier";
import { describe, expect, it } from "vitest";
import { canonicalize, errorsOf, exportClient, validateProfile } from "@apixa/contract";
import { generateClient } from "@apixa/contract/node";
import { BUILTIN_CONVENTIONS } from "@apixa/core";
import { createFakeTransport, type FakeResult } from "../helpers/fake-transport.js";
import { users as usersClient, usersConfig } from "./generated/roundtrip/users.api.js";
import { createOriginal, overlay } from "./roundtrip/original.js";

const here = dirname(fileURLToPath(import.meta.url));
const idle = createFakeTransport(() => ({ body: {} }));

async function pretty(file: string, text: string): Promise<string> {
  return format(text, { ...((await resolveConfig(file)) ?? {}), filepath: file });
}

describe("round trip: export", () => {
  const exported = exportClient(createOriginal(idle), overlay);

  it("exports a contract without an error, and the profile accepts it in secure mode", () => {
    expect(errorsOf(exported.diagnostics)).toEqual([]);
    expect(
      errorsOf(validateProfile(exported.document, { builtins: BUILTIN_CONVENTIONS, secure: true })),
    ).toEqual([]);
  });

  it("matches the committed contract and generated client (UPDATE_GENERATED=1 rewrites them)", async () => {
    const contractPath = resolve(here, "roundtrip/users.contract.json");
    const contract = await pretty(contractPath, `${JSON.stringify(exported.document, null, 2)}\n`);
    const { files, diagnostics } = await generateClient(exported.document, { name: "users" });
    expect(errorsOf(diagnostics)).toEqual([]);
    const outputs = new Map<string, string>([[contractPath, contract]]);
    for (const [file, text] of files) {
      const target = resolve(here, "generated/roundtrip", file);
      outputs.set(target, await pretty(target, text));
    }
    for (const [target, text] of outputs) {
      if (process.env.UPDATE_GENERATED === "1") {
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, text);
      }
      expect(readFileSync(target, "utf8"), target).toBe(text);
    }
  });

  it("is stable: exporting twice gives the same canonical contract", () => {
    const again = exportClient(createOriginal(idle), overlay);
    expect(canonicalize(again.document)).toBe(canonicalize(exported.document));
  });
});

type Outcome =
  | { kind: "value"; value: unknown }
  | { kind: "http"; status: number; data: unknown }
  | { kind: "schema"; phase: string; status?: number };

async function outcome(call: () => Promise<unknown>): Promise<Outcome> {
  try {
    return { kind: "value", value: await call() };
  } catch (error) {
    if (error instanceof SchemaValidationError)
      return {
        kind: "schema",
        phase: error.phase,
        ...(error.status ? { status: error.status } : {}),
      };
    if (error instanceof HttpError)
      return { kind: "http", status: error.status ?? -1, data: error.data };
    throw error;
  }
}

describe("round trip: the generated client behaves like the original", () => {
  const user = { id: "u1", name: "Ada" };
  type Call = (api: any) => Promise<unknown>;
  const scenarios: [string, FakeResult, Call][] = [
    ["getById ok", { body: user }, (api) => api.users.getById("u1")],
    ["getById invalid response", { body: { id: 1 } }, (api) => api.users.getById("u1")],
    [
      "getById 404 matching",
      { status: 404, body: { missing: "u1" } },
      (api) => api.users.getById("u1"),
    ],
    [
      "getById 404 mismatched",
      { status: 404, body: { nope: true } },
      (api) => api.users.getById("u1"),
    ],
    [
      "getById 422 default matching",
      { status: 422, body: { title: "bad", status: 422 } },
      (api) => api.users.getById("u1"),
    ],
    [
      "getById 422 default mismatched",
      { status: 422, body: { x: 1 } },
      (api) => api.users.getById("u1"),
    ],
    ["getAll ok", { body: [user] }, (api) => api.users.getAll()],
    ["getAll invalid item", { body: [{ id: "u1" }] }, (api) => api.users.getAll()],
    ["create ok", { status: 201, body: user }, (api) => api.users.create({ name: "Ada" })],
    ["create invalid body", { status: 201, body: user }, (api) => api.users.create({ nope: 1 })],
    [
      "create 500 default",
      { status: 500, body: { title: "boom", status: 500 } },
      (api) => api.users.create({ name: "Ada" }),
    ],
    ["search ok", { body: [user] }, (api) => api.users.search({ query: { q: "a" } })],
    ["search invalid query", { body: [user] }, (api) => api.users.search({ query: { limit: 5 } })],
    [
      "search 404 is not validated",
      { status: 404, body: "<html>" },
      (api) => api.users.search({ query: { q: "a" } }),
    ],
    ["delete ok", { status: 204 }, (api) => api.users.delete("u1")],
  ];

  it.each(scenarios)("%s", async (_name, reply, call) => {
    const record = (): { transport: ReturnType<typeof createFakeTransport>; urls: string[] } => {
      const urls: string[] = [];
      return {
        urls,
        transport: createFakeTransport((request) => {
          urls.push(`${request.method} ${request.url}`);
          return reply;
        }),
      };
    };
    const a = record();
    const b = record();
    const original = createOriginal(a.transport);
    const imported = defineApi<any>()({ ...usersConfig, transport: b.transport });
    expect(await outcome(() => call(imported)), "outcome").toEqual(
      await outcome(() => call(original)),
    );
    expect(b.urls, "requests").toEqual(a.urls);
  });

  it("LIMITATION: a generated client cannot be exported again, because its validators are compiled Ajv code with no JSON Schema", () => {
    const again = exportClient(usersClient, overlay);
    expect(again.document).toBeUndefined();
    expect(errorsOf(again.diagnostics).every((d) => d.code === "APX304")).toBe(true);
    expect(again.diagnostics[0]!.message).toContain("Standard JSON Schema");
  });
});
