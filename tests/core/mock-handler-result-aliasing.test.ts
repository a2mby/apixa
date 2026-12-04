import { defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";

/**
 * Without a response schema, file rewrite, or response hook, the caller receives the
 * object the handler returned. Editing that object edits the handler's object. It does
 * not edit the store: store reads are already copies, and a shared constant is not a row.
 */
type Row = { id: number; name: string };
const seed = (): Row[] => [
  { id: 1, name: "Ada" },
  { id: 2, name: "Bob" },
];

describe("handler result aliasing", () => {
  it("returns a shared object constant, so a caller edit is the next result", async () => {
    const shared = { total: 1, meta: { source: "constant" } };
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: seed(),
          operations: {
            constant: {
              kind: "read",
              method: "GET",
              path: "/constant",
              mock: () => shared,
            },
          },
        },
      },
    });
    const first = (await api.users.constant()) as typeof shared;
    expect(first).toBe(shared);
    expect(first.meta).toBe(shared.meta);
    first.total = 5;
    first.meta.source = "caller";
    const second = await api.users.constant();
    expect(second).toBe(shared);
    expect(second).toEqual({ total: 5, meta: { source: "caller" } });
    expect(await api.users.count()).toBe(2);
    expect((await api.users.getById(1)).name).toBe("Ada");
  });

  it("returns a shared array constant on an operation that is not paginated", async () => {
    const shared = [{ id: 0, name: "constant" }];
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: seed(),
          operations: {
            list: { kind: "read", method: "GET", path: "/list", mock: () => shared },
          },
        },
      },
    });
    const first = (await api.users.list()) as Row[];
    expect(first).toBe(shared);
    first[0]!.name = "edited";
    expect(await api.users.list()).toBe(shared);
    expect((await api.users.list()) as Row[]).toEqual([{ id: 0, name: "edited" }]);
    expect((await api.users.getById(1)).name).toBe("Ada");
  });

  it("aliases the store copy the handler returned, then clones again on the next read", async () => {
    let returned: Row | undefined;
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: seed(),
          operations: {
            rename: {
              kind: "write",
              method: "POST",
              path: "/rename",
              hasBody: false,
              mock: ({ store }) => {
                returned = store.patch(1, { name: "Kept" });
                return returned;
              },
            },
          },
        },
      },
    });
    const result = (await api.users.rename()) as Row;
    expect(result).toBe(returned);
    result.name = "Aliased";
    expect((await api.users.getById(1)).name).toBe("Kept");
    const again = (await api.users.rename()) as Row;
    expect(again).not.toBe(result);
    expect(again.name).toBe("Kept");
    expect(result.name).toBe("Aliased");
  });
});
