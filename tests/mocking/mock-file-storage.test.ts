import "../../packages/mocking/src/register.js";
import {
  defineApi,
  mockFileFixture,
  mockFiles,
  mockFixtureRef,
  MockError,
  resetMock,
} from "@apixa/core";
import { describe, expect, it } from "vitest";

const photo = () => new File(["bytes"], "photo.txt", { type: "text/plain" });

const make = () =>
  defineApi({
    baseURL: "https://example.test",
    resources: {
      users: {
        path: "/users",
        fileFields: ["email"],
        mock: {
          data: "users-mock",
          seed: { limit: 1 },
          storage: { disk: "avatars" },
        },
        operations: {
          upload: {
            kind: "write",
            method: "POST",
            path: "/:id/upload",
            hasBody: false,
            mock: ({ store, params }) => store.patch(params.id, { email: photo() }),
          },
          download: {
            kind: "read",
            method: "GET",
            path: "/:id/download",
            mock: ({ store, params, files }) => {
              const email = store.get(params.id).email;
              if (typeof email !== "string") throw new Error("expected a stored file reference");
              return files.get(email).text();
            },
          },
          failWrite: {
            kind: "write",
            method: "POST",
            path: "/fail-write",
            hasBody: false,
            mock: async ({ store }) => {
              await store.patch("1", { email: new Blob(["bad"]) });
              throw new Error("failed");
            },
          },
          failDelete: {
            kind: "write",
            method: "POST",
            path: "/fail-delete",
            hasBody: false,
            mock: ({ store }) => {
              store.delete("1");
              throw new Error("failed rows");
            },
          },
        },
      },
    },
  });

describe("inline named datasets use the same file storage and managed lifecycle", () => {
  it("uploads, downloads and resets through the client file store", async () => {
    const api = make();
    const before = await api.users.getById("1");
    const row = await api.users.upload({ params: { id: "1" } });
    if (
      typeof row !== "object" ||
      row === null ||
      !("email" in row) ||
      typeof row.email !== "string"
    ) {
      throw new Error("upload did not return a file reference");
    }
    expect(row.email).toMatch(/^mock-file:\/\//);
    expect(mockFiles(api).get(row.email)?.meta.disk).toBe("avatars");
    expect(mockFiles(api).get(row.email)?.meta.name).toBe("photo.txt");
    expect(await api.users.download({ params: { id: "1" } })).toBe("bytes");
    expect(mockFiles(api.users)).toBe(mockFiles(api));
    resetMock(api.users);
    expect(mockFiles(api).size).toBe(0);
    expect(await api.users.getById("1")).toEqual(before);
  });

  it("discards managed writes when a custom handler throws", async () => {
    const api = make();
    const before = await api.users.getAll();
    await expect(api.users.failWrite()).rejects.toThrow("failed");
    await expect(api.users.failDelete()).rejects.toThrow("failed rows");
    expect(await api.users.getAll()).toEqual(before);
    expect(mockFiles(api).size).toBe(0);
  });

  it("keeps clients isolated and reports a missing record as MockError", async () => {
    const a = make();
    const b = make();
    const beforeB = await b.users.getById("1");
    const row = await a.users.patch("1", { email: new Blob(["a"]) });
    expect(mockFiles(b).has(row.email)).toBe(false);
    await expect(a.users.getById("missing")).rejects.toBeInstanceOf(MockError);
    await expect(a.users.getById("missing")).rejects.toMatchObject({ code: "MOCK_NOT_FOUND" });
    resetMock(a);
    expect(mockFiles(a).size).toBe(0);
    expect(await b.users.getById("1")).toEqual(beforeB);
    expect(mockFiles(b).size).toBe(0);
  });

  it("does not treat ordinary dataset strings as fixture references", async () => {
    const api = defineApi({
      baseURL: "https://example.test",
      resources: {
        users: {
          path: "/users",
          fileFields: ["email"],
          mock: {
            data: "users-mock",
            seed: { limit: 1 },
            fixtures: { x: mockFileFixture("x", { name: "x.txt" }) },
          },
        },
      },
    });
    expect((await api.users.getById("1")).email).toContain("@");
    expect(mockFiles(api).size).toBe(0);
    expect(mockFixtureRef("x")).toEqual({ $apixaFixture: "x" });
  });
});
