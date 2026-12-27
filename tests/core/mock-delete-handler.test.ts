import { defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";

/**
 * A declarative DELETE handler. `runMockHandler` answers 204 when the handler returns
 * `null` (or `undefined`) and 200 when it returns any other value. The handler cannot
 * choose a status or headers; the call completes with that fixed result and the write
 * committed.
 */
type Row = { id: number; name: string };
const seed = (): Row[] => [
  { id: 1, name: "Ada" },
  { id: 2, name: "Bob" },
];

function client() {
  return defineApi({
    baseURL: "https://x.dev",
    resources: {
      users: {
        path: "/users",
        mock: seed(),
        operations: {
          purge: {
            kind: "write",
            method: "DELETE",
            path: "/purge",
            hasBody: false,
            mock: ({ store }) => {
              store.delete(1);
              return null;
            },
          },
          drop: {
            kind: "write",
            method: "DELETE",
            path: "/drop",
            hasBody: false,
            mock: ({ store }) => {
              store.delete(2);
              return { removed: 2 };
            },
          },
        },
      },
    },
  });
}

describe("DELETE handler returning null", () => {
  it("completes as 204 without a body and the record removed", async () => {
    const api = client();
    const response = await api.users.purge({ full: true });
    expect(response.status).toBe(204);
    expect(response.data).toBeUndefined();
    expect(response.request.mocked).toBe(true);
    expect(response.request.method).toBe("DELETE");
    expect(response.request.url).toBe("https://x.dev/users/purge");
    expect(await api.users.exists(1)).toBe(false);
    expect(await api.users.count()).toBe(1);
    expect((await api.users.getById(2)).name).toBe("Bob");
  });

  it("resolves the call to undefined, and a later delete sees the committed store", async () => {
    const api = client();
    await expect(api.users.purge()).resolves.toBeUndefined();
    expect(await api.users.exists(1)).toBe(false);
    await expect(api.users.purge()).rejects.toMatchObject({ code: "MOCK_NOT_FOUND" });
    expect(await api.users.count()).toBe(1);
    expect((await api.users.getById(2)).name).toBe("Bob");
  });
});

describe("DELETE handler returning a value", () => {
  it("completes as 200 with that value, and the delete stays committed", async () => {
    const api = client();
    const response = await api.users.drop({ full: true });
    expect(response.status).toBe(200);
    expect(response.data).toEqual({ removed: 2 });
    expect(await api.users.exists(2)).toBe(false);
    expect(await api.users.exists(1)).toBe(true);

    const plain = client();
    await expect(plain.users.drop()).resolves.toEqual({ removed: 2 });
    expect(await plain.users.exists(2)).toBe(false);
  });
});
