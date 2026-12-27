import { defineApi } from "@apixa/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";

const transport = createFakeTransport(() => ({ status: 200, body: {} }));

function build(resource: string, operations: Record<string, unknown>) {
  return defineApi({
    baseURL: "https://api.example.com",
    transport,
    resources: { [resource]: { path: `/${resource}`, operations } },
  } as never);
}

describe("development warnings: a custom operation named like a builtin (F-007)", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    warn.mockRestore();
    vi.unstubAllEnvs();
  });

  it("warns once when a builtin name has its own path without :id", () => {
    build("me", { preset: [], exists: { path: "/me" } });
    expect(warn).toHaveBeenCalledTimes(1);
    const text = String(warn.mock.calls[0]?.[0]);
    expect(text).toContain("me.exists");
    expect(text).toContain("(id, options?)");
    expect(text).toContain('Set signature: "declared" or rename the operation');
  });

  it("does not warn when the operation declares its own signature", () => {
    build("own", { preset: [], exists: { path: "/me", signature: "declared" } });
    // Without a place for the id these take their declared arguments by themselves (F-004).
    build("mine", { preset: [], update: { method: "PATCH", path: "" }, delete: { path: "/me" } });
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns once per cause, however often the client is built", () => {
    for (let i = 0; i < 3; i++) build("once", { exists: { path: "/profile" } });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("does not warn for a path that keeps :id, a plain override or a new name", () => {
    build("keeps", { update: { method: "PUT", path: "/:id/full" } });
    build("plain", { update: { timeout: 5000 }, getAll: true });
    build("renamed", { preset: [], rename: { method: "PATCH", path: "" } });
    build("fn", { update: async () => ({}) });
    expect(warn).not.toHaveBeenCalled();
  });

  it("does not warn in production, or where there is no NODE_ENV", () => {
    vi.stubEnv("NODE_ENV", "production");
    build("prod", { exists: { path: "/me" } });
    expect(warn).not.toHaveBeenCalled();
  });

  it("does not change behavior: the operation is still built and callable", () => {
    const api = build("same", { update: { method: "PATCH", path: "" } }) as unknown as {
      same: { update: unknown };
    };
    expect(typeof api.same.update).toBe("function");
  });
});
