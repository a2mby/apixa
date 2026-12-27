import { defineApi } from "@apixa/core";
import { buildResourceQueryOptions } from "../../packages/react/src/query-options.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";

function client(resources: string[]) {
  return defineApi({
    baseURL: "https://api.example.com",
    transport: createFakeTransport(() => ({ status: 200, body: [] })),
    resources: Object.fromEntries(resources.map((name) => [name, { path: `/${name}` }])),
  } as never) as unknown as Record<string, object>;
}

describe("development warning: two clients share one resource identity (F-054)", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    warn.mockRestore();
    vi.unstubAllEnvs();
  });

  it("does not warn for two resources with one queryKey: their keys differ", () => {
    const api = client(["colA", "colB"]);
    buildResourceQueryOptions(api.colA as never, { queryKey: ["collide"] } as never);
    buildResourceQueryOptions(api.colB as never, { queryKey: ["collide"] } as never);
    buildResourceQueryOptions(api.colB as never, { queryKey: ["collide"] } as never);
    expect(warn).not.toHaveBeenCalled();
  });

  it("does not warn for one resource, a re-created client or different keys or scopes", () => {
    const first = client(["solo"]);
    buildResourceQueryOptions(first.solo as never, { queryKey: ["solo-key"] } as never);
    const again = client(["solo"]);
    buildResourceQueryOptions(again.solo as never, { queryKey: ["solo-key"] } as never);
    const two = client(["x1", "x2"]);
    buildResourceQueryOptions(two.x1 as never, { queryKey: ["k-1"] } as never);
    buildResourceQueryOptions(two.x2 as never, { queryKey: ["k-2"] } as never);
    buildResourceQueryOptions(two.x1 as never, { queryKey: ["k-3"], scope: ["a"] } as never);
    buildResourceQueryOptions(two.x2 as never, { queryKey: ["k-3"], scope: ["b"] } as never);
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns when two APIs have a resource with the same name and path", () => {
    const at = (baseURL: string) =>
      defineApi({ baseURL, resources: { twin: { path: "/twin" } } }).twin as never;
    buildResourceQueryOptions(at("https://a.test"), { queryKey: ["twin"] } as never);
    buildResourceQueryOptions(at("https://b.test"), { queryKey: ["twin"] } as never);
    buildResourceQueryOptions(at("https://b.test"), { queryKey: ["twin"] } as never);
    expect(warn).toHaveBeenCalledTimes(1);
    const text = String(warn.mock.calls[0]?.[0]);
    expect(text).toContain("twin (https://a.test/twin)");
    expect(text).toContain("twin (https://b.test/twin)");
    expect(text).toContain('["twin"]');
  });

  it("stays silent in production and for objects that are not Apixa resources", () => {
    vi.stubEnv("NODE_ENV", "production");
    const api = client(["prodA", "prodB"]);
    buildResourceQueryOptions(api.prodA as never, { queryKey: ["prod-key"] } as never);
    buildResourceQueryOptions(api.prodB as never, { queryKey: ["prod-key"] } as never);
    vi.unstubAllEnvs();
    const plain = { getAll: async () => [] };
    buildResourceQueryOptions(plain as never, { queryKey: ["plain-key"] } as never);
    buildResourceQueryOptions({ ...plain } as never, { queryKey: ["plain-key"] } as never);
    expect(warn).not.toHaveBeenCalled();
  });
});
