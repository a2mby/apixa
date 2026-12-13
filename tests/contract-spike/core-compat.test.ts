// Test D: mocking, file handling, auth and "no second engine" over the GENERATED config. Everything is app-side overlay
// (object spread) on top of the contract-derived declarative part; nothing here needs a Core change.
import { MockError, defineApi, resetMock } from "@apixa/core";
import type { ApiRequest } from "@apixa/core";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";
import { operationMeta, storeConfig } from "./generated/store.api.js";
import type { StoreApi } from "./generated/store.api.js";

const ada = {
  id: 1,
  email: "ada@example.com",
  name: "Ada",
  deletedAt: null,
  role: "admin",
} as const;
const grace = {
  id: 2,
  email: "grace@example.com",
  name: "Grace",
  deletedAt: null,
  role: "member",
} as const;
const unused = () => ({ body: [] });

describe("mocking over the generated resource", () => {
  function mocked(extraOperations: Record<string, unknown> = {}) {
    const network: string[] = [];
    const transport = createFakeTransport((request) => {
      network.push(`${request.method} ${request.url}`);
      return unused();
    });
    const config = {
      ...storeConfig,
      transport,
      resources: {
        ...storeConfig.resources,
        users: {
          ...storeConfig.resources.users,
          mock: [ada, grace],
          operations: { ...storeConfig.resources.users.operations, ...extraOperations },
        },
      },
    };
    return { api: defineApi<StoreApi>()(config as never) as never as any, network };
  }

  it("simulates the builtins from inline data without touching the transport, validating results with the contract schema", async () => {
    const { api, network } = mocked();
    expect((await api.users.getAll()).map((u: { id: number }) => u.id)).toEqual([1, 2]);
    expect((await api.users.getById(2)).name).toBe("Grace");
    await api.users.delete(2);
    expect((await api.users.getAll()).length).toBe(1);
    resetMock(api.users);
    expect((await api.users.getAll()).length).toBe(2);
    expect(network).toEqual([]);
  });

  it("applies the contract's body schema to mocked writes", async () => {
    const { api } = mocked();
    await expect(api.users.create({ name: "no-email", role: "admin" })).rejects.toMatchObject({
      phase: "body",
    });
  });

  it("LIMITATION: a mocked create cannot invent server-computed required fields, so the contract's entity schema rejects it", async () => {
    // `deletedAt` is required (nullable) in the contract but assigned by the server, so the mock record built from the
    // create body lacks it. The mock needs a seed/handler that supplies it; this is not an adapter or Core bug.
    const { api } = mocked();
    await expect(
      api.users.create({ email: "x@y.co", name: "X", role: "member" }),
    ).rejects.toMatchObject({ phase: "response", issues: [{ path: ["deletedAt"] }] });
  });

  it("custom operations on a mock: MOCK_UNSUPPORTED without a handler, working with an app-supplied handler", async () => {
    const { api, network } = mocked();
    const error = await api.users
      .archive({ reason: "r" }, { params: { id: 1 } })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MockError);
    expect((error as MockError).code).toBe("MOCK_UNSUPPORTED");
    expect(network).toEqual([]);
    const { api: withHandler } = mocked({
      archive: {
        ...storeConfig.resources.users.operations.archive,
        mock: ({
          store,
          params,
        }: {
          store: { get(id: number): unknown };
          params: { id: number };
        }) => ({
          archivedAt: "2024-01-01T00:00:00Z",
          user: store.get(params.id),
        }),
      },
    });
    const out = await withHandler.users.archive({ reason: "r" }, { params: { id: 1 } });
    expect(out.user.id).toBe(1);
  });

  it("is per resource: an un-mocked resource of the same client still uses the transport", async () => {
    const { api, network } = mocked();
    await api.products.getAll().catch(() => undefined);
    expect(network).toEqual(["GET https://api.store.test/products"]);
  });
});

describe("file handling over contract-style operations", () => {
  const png = new File([new Uint8Array(4)], "a.png", { type: "image/png" });

  it("the generated config composes with multipart upload options added by the app", async () => {
    const parts: unknown[] = [];
    const transport = createFakeTransport((request) => {
      if (request.body instanceof FormData) {
        for (const [key, value] of request.body.entries()) {
          parts.push([
            key,
            typeof value === "string" ? value : `File(${value.name}|${value.type})`,
          ]);
        }
      }
      return { body: {} };
    });
    const api = defineApi({
      ...storeConfig,
      transport,
      resources: {
        ...storeConfig.resources,
        users: {
          ...storeConfig.resources.users,
          // File rules are declared on the resource (Core requires it), the operation only selects multipart.
          fileFields: { avatar: { accept: ["image/png"], maxSize: 100 } },
          operations: {
            ...storeConfig.resources.users.operations,
            uploadAvatar: { method: "POST", path: "/:id/avatar", dataFormat: "multipart" },
          },
        },
      },
    } as never) as never as any;
    await api.users.uploadAvatar({ avatar: png, note: "n" }, { params: { id: 3 } });
    expect(parts).toEqual([
      ["avatar", "File(a.png|image/png)"],
      ["note", "n"],
    ]);
    const tooBig = new File([new Uint8Array(101)], "b.png", { type: "image/png" });
    await expect(api.users.uploadAvatar({ avatar: tooBig }, { params: { id: 3 } })).rejects.toThrow(
      /File validation failed/,
    );
  });
});

describe("authentication: described by the contract, executed by application code", () => {
  it("Core has no declarative auth keys (the generator keeps security in a sidecar, never in config)", () => {
    for (const key of ["auth", "security", "securitySchemes"]) {
      expect(() =>
        defineApi({ baseURL: "https://x.dev", [key]: {}, resources: {} } as never),
      ).toThrow(/unknown option/);
    }
    expect(JSON.stringify(storeConfig)).not.toMatch(/bearer|security|authorization/i);
    expect(operationMeta["users.getAll"].security).toEqual([["bearerAuth"]]);
    expect(operationMeta["products.getAll"].security).toEqual([]);
  });

  it("one app middleware attaches the token only where the contract's `security` says so", async () => {
    const seen: Record<string, string> = {};
    const transport = createFakeTransport((request) => {
      seen[new URL(request.url).pathname] = request.headers.get("authorization") ?? "<none>";
      return { body: [] };
    });
    const attachBearer = (request: ApiRequest) => {
      const key = `${request.resource}.${request.operation}` as keyof typeof operationMeta;
      if (operationMeta[key]?.security.some((requirement) => requirement.includes("bearerAuth"))) {
        request.headers.set("Authorization", "Bearer token-1");
      }
    };
    const api = defineApi<StoreApi>()({
      ...storeConfig,
      transport,
      middleware: { onRequest: [attachBearer] },
    } as never) as never as any;
    await api.users.getAll();
    await api.products.getAll();
    expect(seen).toEqual({ "/users": "Bearer token-1", "/products": "<none>" });
  });
});

describe("no second networking engine", () => {
  it("the generated module imports only Core's defineApi and never fetches", () => {
    const source = readFileSync(new URL("./generated/store.api.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(
      /\bfetch\s*\(|XMLHttpRequest|axios|node:http|undici|createFetchTransport/,
    );
    expect(source).toMatch(/import \{ defineApi \} from "@apixa\/core"/);
  });

  it("every request goes through Core's pipeline into the injected Transport", async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error("must not be called")));
    vi.stubGlobal("fetch", fetchSpy);
    const stacks: string[] = [];
    const transport = createFakeTransport(() => {
      stacks.push(new Error().stack ?? "");
      return { body: [] };
    });
    await defineApi<StoreApi>()({ ...storeConfig, transport }).users.getAll();
    vi.unstubAllGlobals();
    expect(stacks[0]).toContain("packages/core/src/request/pipeline.ts");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
