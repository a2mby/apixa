import { defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { verifyContract } from "apixa/contract";
import { createFakeTransport } from "../helpers/fake-transport.js";

interface User {
  id: number;
  email: string;
}
const USERS: User[] = [
  { id: 1, email: "ada@x.test" },
  { id: 2, email: "bob@x.test" },
  { id: 3, email: "cy@x.test" },
];

/** A backend with a list endpoint. `honours` names the query parameters it applies; it drops the others. */
function backend(honours: readonly string[], rows: readonly User[] = USERS) {
  const requests: string[] = [];
  const transport = createFakeTransport((request) => {
    requests.push(`${request.method} ${request.url}`);
    const query = new URL(request.url).searchParams;
    const wanted = honours.filter((name) => query.has(name));
    return {
      body: rows.filter((row) =>
        wanted.every((name) => query.getAll(name).includes(String(row[name as keyof User]))),
      ),
    };
  });
  return { transport, requests };
}
const client = (transport: ReturnType<typeof backend>["transport"], extra: object = {}) =>
  defineApi<{ users: User }>()({
    baseURL: "https://api.test",
    transport,
    resources: { users: { path: "/users", ...extra } },
  });
const statuses = (result: Awaited<ReturnType<typeof verifyContract>>) =>
  Object.fromEntries(result.checks.map((c) => [c.operation, c.status]));

describe("verifyContract: backends that ignore filters (ADR 014 C8)", () => {
  it("passes a backend that filters, with reads only", async () => {
    const { transport, requests } = backend(["id"]);
    const result = await verifyContract(client(transport));
    expect(result.ok).toBe(true);
    expect(statuses(result)).toEqual({ getBy: "ok", findFirst: "ok", getMany: "ok" });
    expect(requests).toHaveLength(4);
    expect(requests.every((r) => r.startsWith("GET "))).toBe(true);
  });

  it("reports every lookup of a backend that drops the filter", async () => {
    const result = await verifyContract(client(backend([]).transport));
    expect(result.ok).toBe(false);
    expect(statuses(result)).toEqual({
      getBy: "ignored",
      findFirst: "ignored",
      getMany: "ignored",
    });
    expect(result.checks[0]!.message).toContain("asked for id=2 and got another record");
    // An operation that accepts any record is still compared here.
    const lenient = { operations: { preset: "all", getBy: { verify: false } } };
    const checks = (await verifyContract(client(backend([]).transport, lenient))).checks;
    expect(checks.find((c) => c.operation === "getBy")!.message).toContain("and got id=1");
  });

  it("looks up by the field it is given, and getMany always by the identity", async () => {
    const api = client(backend(["id"]).transport);
    const result = await verifyContract(api, { resources: { users: { field: "email" } } });
    expect(statuses(result)).toEqual({ getBy: "ignored", findFirst: "ignored", getMany: "ok" });
  });

  it("skips what it cannot compare: one record, a mocked resource, no getAll, a resource left out", async () => {
    const one = await verifyContract(client(backend([], [USERS[0]!]).transport));
    expect(one).toMatchObject({ ok: true, checks: [{ status: "skipped" }, {}, {}] });
    expect(one.checks[0]!.message).toContain("needs two records");
    const mocked = await verifyContract(client(backend([]).transport, { mock: USERS }));
    expect(mocked.checks.every((c) => c.status === "skipped")).toBe(true);
    const noList = client(backend([]).transport, { operations: { getAll: false } });
    expect((await verifyContract(noList)).checks[0]!.message).toContain("getAll is disabled");
    const out = await verifyContract(client(backend([]).transport), {
      resources: { users: false },
    });
    expect(out).toEqual({ ok: true, checks: [] });
  });

  it("reports a failing backend instead of throwing", async () => {
    const down = createFakeTransport(() => ({ status: 500, body: {} }));
    const result = await verifyContract(client(down));
    expect(result.ok).toBe(false);
    expect(result.checks.map((c) => c.status)).toEqual(["failed", "failed", "failed"]);
  });
});
