import { createResource, defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";

/**
 * Inline mock records are inferred deeply `readonly` (`["a"]` becomes `readonly ["a"]`). A readonly
 * array is not assignable to a mutable `T[]`, so checking them against the declared entity used to
 * reject every array-valued field: list file fields (`docs?: string[]`), tags, ids. The check now
 * compares the records without `readonly` and nothing else: literal types are kept, so wrong values
 * are still compile errors.
 */

type Doc = { id: number; title: string; files?: string[]; tags: string[] };
type Role = "admin" | "member";
type Member = { id: number; role: Role; roles: Role[]; matrix: number[][] };

describe("typed inline mock data with array fields", () => {
  it("accepts empty and non-empty arrays, file list fields and nested arrays", async () => {
    const api = defineApi<{ docs: Doc; members: Member }>()({
      baseURL: "https://api.example.test",
      resources: {
        docs: {
          path: "/docs",
          fileFields: ["files"],
          mock: [
            { id: 1, title: "Empty", files: [], tags: [] },
            { id: 2, title: "Stored", files: ["mock-file://stored"], tags: ["a", "b"] },
          ],
        },
        members: {
          path: "/members",
          mock: [{ id: 1, role: "admin", roles: ["admin", "member"], matrix: [[1], []] }],
        },
      },
    });
    expect(await api.docs.count()).toBe(2);
    expect((await api.members.getById(1)).roles).toEqual(["admin", "member"]);
  });

  it("accepts the object form, a provider, and createResource<T>()", () => {
    defineApi<{ docs: Doc }>()({
      baseURL: "https://api.example.test",
      resources: {
        docs: { path: "/docs", mock: { data: [{ id: 1, title: "x", tags: ["t"] }], idKey: "id" } },
      },
    });
    defineApi<{ docs: Doc }>()({
      baseURL: "https://api.example.test",
      resources: {
        docs: { path: "/docs", mock: async () => [{ id: 1, title: "x", tags: [] as string[] }] },
      },
    });
    defineApi({
      baseURL: "https://api.example.test",
      resources: {
        docs: createResource<Doc>()({ path: "/docs", mock: [{ id: 1, title: "x", tags: ["t"] }] }),
      },
    });
  });

  it("still rejects records that do not match the entity", () => {
    defineApi<{ docs: Doc; members: Member }>()({
      baseURL: "https://api.example.test",
      resources: {
        docs: {
          path: "/docs",
          // @ts-expect-error an array of numbers is not string[]
          mock: [{ id: 1, title: "x", tags: [1] }],
        },
        members: {
          path: "/members",
          // @ts-expect-error "owner" is not a Role, inside an array too
          mock: [{ id: 1, role: "admin", roles: ["owner"], matrix: [] }],
        },
      },
    });
    defineApi<{ docs: Doc }>()({
      baseURL: "https://api.example.test",
      resources: {
        docs: {
          path: "/docs",
          // @ts-expect-error a string is not an array
          mock: [{ id: 1, title: "x", tags: "t" }],
        },
      },
    });
    defineApi<{ members: Member }>()({
      baseURL: "https://api.example.test",
      resources: {
        members: {
          path: "/members",
          // @ts-expect-error a literal outside the union is still refused outside arrays
          mock: [{ id: 1, role: "owner", roles: [], matrix: [] }],
        },
      },
    });
  });
});
