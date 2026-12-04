import { defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";

/**
 * A custom handler with no `schema.response`. The resource entity schema still validates
 * builtins. The custom result is returned as the handler produced it: no schema runs, extra
 * fields stay, and the caller receives the same object.
 */
type Row = { id: number; name: string; role: string };
const seed = (): Row[] => [
  { id: 1, name: "Ada", role: "admin" },
  { id: 2, name: "Bob", role: "editor" },
];
const box = { n: 1, nested: { ok: true } };

function client() {
  return defineApi({
    baseURL: "https://x.dev",
    resources: {
      users: {
        path: "/users",
        mock: seed(),
        schema: { response: z.object({ id: z.number(), name: z.string() }) },
        operations: {
          info: {
            kind: "read",
            method: "GET",
            path: "/info",
            mock: ({ records }: { records: readonly Row[] }) => ({
              count: records.length,
              note: "untouched",
            }),
          },
          empty: { kind: "read", method: "GET", path: "/empty", mock: () => null },
          label: { kind: "read", method: "GET", path: "/label", mock: () => "ok" },
          total: { kind: "read", method: "GET", path: "/total", mock: () => 7 },
          ids: { kind: "read", method: "GET", path: "/ids", mock: () => [1, 2] },
          passthrough: { kind: "read", method: "GET", path: "/box", mock: () => box },
        },
      },
    },
  });
}

describe("custom handler without schema.response", () => {
  it("returns the handler value while getById still uses the entity schema", async () => {
    const api = client();
    await expect(api.users.getById(1)).resolves.toEqual({ id: 1, name: "Ada" });
    await expect(api.users.info()).resolves.toEqual({ count: 2, note: "untouched" });
    expect((await api.users.getById(1)).name).toBe("Ada");
  });

  it("accepts null, a string, a number, and an array", async () => {
    const api = client();
    await expect(api.users.empty()).resolves.toBeNull();
    await expect(api.users.label()).resolves.toBe("ok");
    await expect(api.users.total()).resolves.toBe(7);
    await expect(api.users.ids()).resolves.toEqual([1, 2]);
  });

  it("returns the same object the handler returned", async () => {
    const api = client();
    await expect(api.users.passthrough()).resolves.toBe(box);
  });
});
