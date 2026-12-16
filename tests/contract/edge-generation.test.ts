// Regression tests for the PR #168 review findings, run END TO END: the committed output of the EDGE contract
// (real Ajv standalone validators + the generated `defineApi` config) executing on the existing Core.
// Each test names the finding it pins. The pure generator decisions are covered in contract-plan.test.ts.
import { HttpError, SchemaValidationError, defineApi } from "@apixa/core";
import type { TransportRequest } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";
import type { FakeResult } from "../helpers/fake-transport.js";
import {
  ItemListSchema,
  ItemListSchema_2,
  contractServers,
  contractWarnings,
  edgeConfig,
  operationMeta,
  securitySchemes,
} from "./generated/edge/edge.api.js";
import type { EdgeApi } from "./generated/edge/edge.api.js";
import * as V from "./generated/edge/validators.mjs";

const item = { id: 1, name: "n", role: "admin" };

function client(handler: (request: TransportRequest) => FakeResult = () => ({ body: item })) {
  const calls: TransportRequest[] = [];
  const transport = createFakeTransport((request) => {
    calls.push(request);
    return handler(request);
  });
  return { api: defineApi<EdgeApi>()({ ...edgeConfig, transport }) as any, calls };
}

async function failure(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to fail");
}

describe("Bugbot #1: a REQUIRED query parameter is enforced when `query` is omitted", () => {
  it("rejects a missing query with phase 'query' and sends nothing", async () => {
    const { api, calls } = client(() => ({ body: [] }));
    const error = await failure(api.items.searchItems());
    expect(error).toBeInstanceOf(SchemaValidationError);
    expect(error.phase).toBe("query");
    expect(calls).toHaveLength(0);
  });
  it("accepts the query once the required parameter is present, rejects it when it is missing inside the object", async () => {
    const { api, calls } = client(() => ({ body: [] }));
    await api.items.searchItems({ query: { q: "x" } });
    expect(calls[0]?.url).toBe("https://edge.test/items/search?q=x");
    const error = await failure(api.items.searchItems({ query: {} }));
    expect(error.phase).toBe("query");
  });
  it("the generated validator for an all-optional query is the only one marked optional", () => {
    const source = String(
      edgeConfig.resources.items.operations.getAll.schema.query["~standard"].vendor,
    );
    expect(source).toBe("apixa-json-schema");
    expect(
      edgeConfig.resources.items.operations.getAll.schema.query["~standard"].validate(undefined),
    ).toEqual({
      value: undefined,
    });
    expect(
      edgeConfig.resources.items.operations.headItems.schema.query["~standard"].validate(undefined),
    ).toHaveProperty("issues");
  });
});

describe("Bugbot #2: an OPTIONAL request body (requestBody.required not true) may be omitted", () => {
  it("accepts an omitted body and still validates a given one", async () => {
    const { api, calls } = client();
    await api.items.create(undefined, { query: { limit: 1 } });
    expect(calls[0]?.method).toBe("POST");
    expect(calls[0]?.body ?? null).toBeNull();
    await api.items.create({ name: "x" }, { query: { limit: 1 } });
    const error = await failure(api.items.create({ nope: 1 }, { query: { limit: 1 } }));
    expect(error.phase).toBe("body");
  });
  it("a REQUIRED body is still required", async () => {
    const { api } = client(() => ({ status: 201, body: { id: 1, text: "t" } }));
    const error = await failure(api.items.addNote(undefined, { params: { id: 1 } }));
    expect(error.phase).toBe("body");
  });
});

describe("Bugbot #3: operation-level parameters override path-level ones (merged by in + name)", () => {
  it("GET overrides the path-level required `limit` (optional), HEAD inherits it (required)", async () => {
    const { api, calls } = client(() => ({ body: [item] }));
    await expect(api.items.getAll()).resolves.toEqual([item]);
    const error = await failure(api.items.headItems());
    expect(error.phase).toBe("query");
    await api.items.headItems({ query: { limit: 3 } });
    expect(calls.at(-1)?.method).toBe("HEAD");
    expect(calls.at(-1)?.url).toBe("https://edge.test/items?limit=3");
  });
  it("the override keeps the operation's own constraints", async () => {
    const { api } = client(() => ({ body: [item] }));
    const error = await failure(api.items.getAll({ query: { limit: 500 } }));
    expect(error.phase).toBe("query");
  });
});

describe("per-status error schemas (RSP-9 to RSP-12) run on Core", () => {
  it("validates a declared status with the entry of THAT status: the inline 404 body", async () => {
    const { api } = client(() => ({ status: 404, body: { code: "missing" } }));
    const error = await failure(api.items.getById(1));
    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(404);
    expect(error.data).toEqual({ code: "missing" });
  });

  it("rejects a body that does not match the entry of its own status (phase 'error')", async () => {
    const { api } = client(() => ({ status: 404, body: { bogus: true } }));
    const error = await failure(api.items.getById(1));
    expect(error).toBeInstanceOf(SchemaValidationError);
    expect(error.phase).toBe("error");
    expect(error.status).toBe(404);
  });

  it("does not accept another status's body: a 404 entry never sees a 401 shape, so the union is gone", async () => {
    // searchItems declares 401 (ApiError) and a body-less 500; a 401 body shaped like the 500's `null` is rejected
    const wrong = client(() => ({ status: 401, body: { title: "problem shape", status: 401 } }));
    const error = await failure(wrong.api.items.searchItems({ query: { q: "x" } }));
    expect(error).toBeInstanceOf(SchemaValidationError);
    expect(error.status).toBe(401);
    const right = client(() => ({ status: 401, body: { code: "auth", message: "no" } }));
    const ok = await failure(right.api.items.searchItems({ query: { q: "x" } }));
    expect(ok).toBeInstanceOf(HttpError);
    expect(ok.data).toEqual({ code: "auth", message: "no" });
  });

  it("uses `default` for every status that has no entry of its own (createItem declares only `default`)", async () => {
    for (const status of [400, 409, 503]) {
      const good = client(() => ({ status, body: { title: "boom", status } }));
      const error = await failure(good.api.items.create({ name: "x" }, { query: { limit: 1 } }));
      expect(error).toBeInstanceOf(HttpError);
      expect(error.status).toBe(status);
      const bad = client(() => ({ status, body: { nope: true } }));
      expect(
        await failure(bad.api.items.create({ name: "x" }, { query: { limit: 1 } })),
      ).toBeInstanceOf(SchemaValidationError);
    }
  });

  it("a DECLARED body-less error (searchItems 500) stays an HttpError with null data", async () => {
    const { api } = client(() => ({ status: 500 }));
    const error = await failure(api.items.searchItems({ query: { q: "x" } }));
    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(500);
    expect(error.data).toBeNull();
  });

  it("a status the contract does NOT declare (no default) is a plain HttpError with the raw body (RSP-11)", async () => {
    const { api } = client(() => ({ status: 502, body: "<html>bad gateway</html>" }));
    const error = await failure(api.items.getById(1));
    expect(error).toBeInstanceOf(HttpError);
    expect(error).not.toBeInstanceOf(SchemaValidationError);
    expect(error.status).toBe(502);
    expect(error.data).toBe("<html>bad gateway</html>");
  });
});

describe("Bugbot #5: generated constants never collide", () => {
  it("item_list and itemList get distinct constants backed by distinct validators", () => {
    expect(ItemListSchema).not.toBe(ItemListSchema_2);
    const eleven = Array.from({ length: 11 }, (_, i) => ({ ...item, id: i }));
    expect(ItemListSchema["~standard"].validate(eleven)).toEqual({ value: eleven }); // maxItems 1000
    expect(ItemListSchema_2["~standard"].validate(eleven)).toHaveProperty("issues"); // maxItems 10
  });
  it("each operation uses the constant of ITS schema", async () => {
    const eleven = Array.from({ length: 11 }, (_, i) => ({ ...item, id: i }));
    const { api } = client(() => ({ body: eleven }));
    await expect(api.items.searchItems({ query: { q: "x" } })).resolves.toHaveLength(11);
    const error = await failure(api.archive.listArchived());
    expect(error.phase).toBe("response");
  });
});

describe("Bugbot #6: a resource path only claims paths on a segment boundary", () => {
  it("/items-archive belongs to `archive`, and is requested at the right URL", async () => {
    const { api, calls } = client(() => ({ body: [item] }));
    await api.archive.listArchived();
    expect(calls[0]?.url).toBe("https://edge.test/items-archive");
    expect(edgeConfig.resources.archive.operations.listArchived.path).toBe("");
    expect(edgeConfig.resources.items.operations.searchItems.path).toBe("/search");
  });
});

describe("Bugbot #7: range (2XX) and several success statuses validate the response", () => {
  it("validates a 2XX range body (getById) and rejects a malformed one", async () => {
    const ok = client(() => ({ status: 200, body: item }));
    await expect(ok.api.items.getById(1)).resolves.toEqual(item);
    const bad = client(() => ({ status: 200, body: { id: "x" } }));
    expect((await failure(bad.api.items.getById(1))).phase).toBe("response");
  });
  it("200 and 201 sharing one schema both validate (create)", async () => {
    for (const status of [200, 201]) {
      const { api } = client(() => ({ status, body: item }));
      await expect(api.items.create({ name: "x" }, { query: { limit: 1 } })).resolves.toEqual(item);
    }
  });
});

describe("Bugbot #8: HEAD operations are generated, not skipped", () => {
  it("emits method HEAD and sends it", async () => {
    expect(edgeConfig.resources.items.operations.headItems.method).toBe("HEAD");
    expect(operationMeta["items.headItems"].method).toBe("HEAD");
  });
});

describe("Bugbot #9: nested $ref pointers keep working", () => {
  it("`#/components/schemas/Item/properties/role` resolves to the role enum", () => {
    expect(V.readRole_response("admin")).toBe(true);
    expect(V.readRole_response("root")).toBe(false);
  });
  it("is enforced through Core", async () => {
    const ok = client(() => ({ body: "member" }));
    await expect(ok.api.items.readRole({ params: { id: 1 } })).resolves.toBe("member");
    const bad = client(() => ({ body: "root" }));
    expect((await failure(bad.api.items.readRole({ params: { id: 1 } }))).phase).toBe("response");
  });
});

describe("OAuth scopes, public operations, servers and security schemes are carried, not dropped", () => {
  it("keeps the FULL requirement (scheme + scopes), including a public operation", () => {
    expect(operationMeta["items.addNote"].security).toEqual([{ oauth: ["notes:write"] }]);
    expect(operationMeta["items.getAll"].security).toEqual([{ apiKey: [] }]);
    expect(operationMeta["archive.listArchived"].security).toEqual([]);
  });
  it("describes the schemes, with the scope NAMES of every OAuth flow", () => {
    expect(securitySchemes.oauth).toEqual({
      type: "oauth2",
      flows: {
        authorizationCode: {
          authorizationUrl: "https://edge.test/oauth/authorize",
          tokenUrl: "https://edge.test/oauth/token",
          scopes: ["notes:read", "notes:write"],
        },
      },
    });
    expect(securitySchemes.apiKey).toEqual({ type: "apiKey", name: "X-Key", in: "header" });
  });
  it("keeps every `servers` entry (the first is baseURL)", () => {
    expect(contractServers).toEqual([{ url: "https://edge.test", description: "Test server" }]);
  });
  it("records documentation-only contract facts as warnings instead of dropping them", () => {
    expect(contractWarnings.map((w) => w.code)).toEqual(["APX090"]);
  });
  it("sends Idempotency-Key for the declared header parameter", async () => {
    const { api, calls } = client(() => ({ status: 201, body: { id: 1, text: "t" } }));
    await api.items.addNote({ text: "t" }, { params: { id: 1 } });
    expect(calls[0]?.headers.get("idempotency-key")).toMatch(/\S{8,}/);
    expect(calls[0]?.url).toBe("https://edge.test/items/1/notes");
  });
});

describe("inline schemas on an optional body, a 2XX response and a default error (types proven by tsc in edge-types.test.ts)", () => {
  it("accepts the body omitted, validates it when given, and validates the inline 2XX response", async () => {
    const { api, calls } = client(() => ({ body: { ok: true } }));
    await expect(api.items.tagItem(undefined, { params: { id: 1 } })).resolves.toEqual({
      ok: true,
    });
    expect(calls[0]?.url).toBe("https://edge.test/items/1/tag");
    await api.items.tagItem({ tag: "new" }, { params: { id: 1 } });
    expect((await failure(api.items.tagItem({ tag: 1 }, { params: { id: 1 } }))).phase).toBe(
      "body",
    );
    const bad = client(() => ({ body: { ok: "yes" } }));
    expect((await failure(bad.api.items.tagItem({ tag: "x" }, { params: { id: 1 } }))).phase).toBe(
      "response",
    );
  });
  it("the inline `default` error joins the resource union", async () => {
    const { api } = client(() => ({ status: 409, body: { reason: "conflict" } }));
    const error = await failure(api.items.tagItem({ tag: "x" }, { params: { id: 1 } }));
    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(409);
  });
});

describe("Bugbot (re-review): array-level constraints of a builtin list response are enforced", () => {
  it("getAll rejects more than the declared maxItems (the per-item entity schema alone would accept it)", async () => {
    const tooMany = Array.from({ length: 1001 }, (_, i) => ({ ...item, id: i }));
    const { api } = client(() => ({ body: tooMany }));
    const error = await failure(api.items.getAll());
    expect(error).toBeInstanceOf(SchemaValidationError);
    expect(error.phase).toBe("response");
  });
});
