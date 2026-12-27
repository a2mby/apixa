// Test D (core): the generated config runs on the EXISTING Core, with the generated standalone validators
// providing runtime validation through Standard Schema V1. No Core change, no second engine.
import { HttpError, SchemaValidationError, defineApi } from "@apixa/core";
import type { TransportRequest } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";
import type { FakeResult } from "../helpers/fake-transport.js";
import { storeConfig } from "./generated/store.api.js";
import type { StoreApi } from "./generated/store.api.js";

const user = { id: 7, email: "ada@example.com", name: "Ada", deletedAt: null, role: "admin" };

function client(handler: (request: TransportRequest) => FakeResult) {
  const calls: TransportRequest[] = [];
  const transport = createFakeTransport((request) => {
    calls.push(request);
    return handler(request);
  });
  return { api: defineApi<StoreApi>()({ ...storeConfig, transport }), calls };
}

async function failure(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to fail");
}

describe("request-side contract validation (before any request leaves the client)", () => {
  it("rejects an invalid body with phase 'body' and issue paths, and sends nothing", async () => {
    const { api, calls } = client(() => ({ body: user }));
    const error = (await failure(
      api.users.create({ name: "x", role: "admin" } as never),
    )) as SchemaValidationError;
    expect(error).toBeInstanceOf(SchemaValidationError);
    expect(error.phase).toBe("body");
    expect(error.issues).toEqual([
      { message: 'Required property "email" is missing', path: ["email"] },
    ]);
    expect(calls).toHaveLength(0);
  });

  it("rejects an invalid query synchronously-validated with phase 'query'", async () => {
    const { api, calls } = client(() => ({ body: [user] }));
    const error = (await failure(
      api.users.getAll({ query: { limit: 500 } }),
    )) as SchemaValidationError;
    expect(error.phase).toBe("query");
    expect(error.issues[0]?.path).toEqual(["limit"]);
    expect(calls).toHaveLength(0);
    // an absent query is fine (the generated query adapter is `optional`)
    await expect(api.users.getAll()).resolves.toEqual([user]);
  });

  it("sends the contract's Idempotency-Key header parameter as Core's idempotency option", async () => {
    const { api, calls } = client(() => ({ status: 201, body: user }));
    await api.users.create({ email: "ada@example.com", name: "Ada", role: "admin" });
    expect(calls[0]?.headers.get("idempotency-key")).toMatch(/\S{8,}/);
  });
});

describe("response-side contract validation", () => {
  it("rejects a malformed entity (phase 'response') with the offending paths", async () => {
    const { api } = client(() => ({ body: { id: "7", name: "Ada" } }));
    const error = (await failure(api.users.getById(7))) as SchemaValidationError;
    expect(error).toBeInstanceOf(SchemaValidationError);
    expect(error.phase).toBe("response");
    expect(error.resource).toBe("users");
    expect(error.operation).toBe("getById");
    // Fail-fast: the validators are generated with allErrors OFF, so a hostile or broken server cannot make
    // one response expand into an unbounded issue list. Exactly one issue, naming a real offending field.
    expect(error.issues).toHaveLength(1);
    expect(["id", "email", "deletedAt", "role"]).toContain(error.issues[0]?.path?.join("."));
  });

  it("validates every item of a list and the recursive tree to depth", async () => {
    const { api } = client((request) =>
      new URL(request.url).pathname.startsWith("/categories")
        ? {
            body: {
              id: 1,
              name: "root",
              children: [{ id: 2, name: "leaf", children: [{ id: "x" }] }],
            },
          }
        : { body: [user, { ...user, role: "root" }] },
    );
    const list = (await failure(api.users.getAll())) as SchemaValidationError;
    expect(list.phase).toBe("response");
    const tree = (await failure(api.categories.getById(1))) as SchemaValidationError;
    expect(tree.issues).toHaveLength(1);
    expect(tree.issues[0]?.path?.slice(0, 4)).toEqual(["children", 0, "children", 0]);
  });

  it("validates the custom operation's body and response from the contract", async () => {
    const { api, calls } = client(() => ({
      body: { archivedAt: "2024-01-01T00:00:00Z", user },
    }));
    const ok = await api.users.archive({ reason: "spam" }, { params: { id: 7 } });
    expect(ok.user.id).toBe(7);
    expect(calls[0]?.url).toBe("https://api.store.test/users/7/archive");
    const bad = (await failure(
      api.users.archive({ notify: true } as never, { params: { id: 7 } }),
    )) as SchemaValidationError;
    expect(bad.phase).toBe("body");
  });
});

describe("error responses (Core has ONE schema.error per resource: the contract's union)", () => {
  it("accepts either declared error shape as HttpError.data", async () => {
    const notFound = client(() => ({ status: 404, body: { code: "not_found", message: "no" } }));
    const e1 = (await failure(notFound.api.users.getById(1))) as HttpError;
    expect(e1).toBeInstanceOf(HttpError);
    expect(e1.status).toBe(404);
    const invalid = client(() => ({
      status: 422,
      body: { code: "invalid", message: "bad", issues: [{ path: ["email"], message: "bad" }] },
    }));
    const e2 = (await failure(
      invalid.api.users.create({ email: "ada@example.com", name: "Ada", role: "admin" }),
    )) as HttpError;
    expect(e2.status).toBe(422);
  });

  it("rejects an error body matching neither shape: an HttpError with bodyIssues", async () => {
    const { api } = client(() => ({ status: 404, body: { unexpected: true } }));
    const error = (await failure(api.users.getById(1))) as HttpError;
    expect(error.status).toBe(404);
    expect(error.bodyIssues).toBeDefined();
  });

  it("LIMITATION: status-specific responses collapse. A 422 body shaped like the 404 body is still accepted", async () => {
    // The contract says 404 -> ApiError and 422 -> ValidationProblem. Core validates every non-2xx body with the
    // single resource-level schema.error (an anyOf), so the status/shape pairing is NOT enforced client-side.
    const { api } = client(() => ({ status: 422, body: { code: "x", message: "m", issues: [] } }));
    const error = await failure(
      api.users.create({ email: "ada@example.com", name: "Ada", role: "admin" }),
    );
    expect(error).toBeInstanceOf(HttpError);
    const wrong = client(() => ({ status: 422, body: { code: "x", message: "m" } }));
    const accepted = await failure(
      wrong.api.users.create({ email: "ada@example.com", name: "Ada", role: "admin" }),
    );
    expect(accepted).toBeInstanceOf(HttpError); // plain ApiError accepted for a 422: pairing not enforced
  });
});
