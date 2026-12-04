import { defineApi, emptyResponse, SchemaValidationError } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";

/**
 * Runtime `schema.response` on a declarative handler. Validation runs on the final payload
 * (a 204 null is checked as `undefined`; a paginated array is checked as the page). It runs
 * after the mock transaction commits, so a failed schema leaves a successful write in place.
 */
type Row = { id: number; name: string; role: string };
const seed = (): Row[] => [
  { id: 1, name: "Ada", role: "admin" },
  { id: 2, name: "Bob", role: "editor" },
  { id: 3, name: "Cy", role: "viewer" },
  { id: 4, name: "Di", role: "admin" },
];

describe("schema.response on a custom handler", () => {
  it("returns the parsed value, with transforms applied and unknown keys removed", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: seed(),
          operations: {
            stats: {
              kind: "read",
              method: "GET",
              path: "/stats",
              schema: { response: z.object({ total: z.number() }) },
              mock: ({ records }) => ({
                total: records.length,
                extra: true,
              }),
            },
            shout: {
              kind: "read",
              method: "GET",
              path: "/shout",
              schema: {
                response: z.object({
                  name: z.string().transform((value) => value.toUpperCase()),
                }),
              },
              mock: () => ({ name: "ada" }),
            },
          },
        },
      },
    });
    await expect(api.users.stats()).resolves.toEqual({ total: 4 });
    await expect(api.users.shout()).resolves.toEqual({ name: "ADA" });
  });

  it("rejects a read that breaks the schema and leaves the store unchanged", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: seed(),
          operations: {
            stats: {
              kind: "read",
              method: "GET",
              path: "/stats",
              schema: { response: z.object({ total: z.number() }) },
              mock: () => ({ count: 1 }) as never,
            },
          },
        },
      },
    });
    const error = await api.users.stats().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SchemaValidationError);
    expect(error).toMatchObject({
      phase: "response",
      resource: "users",
      operation: "stats",
      code: "VALIDATION_ERROR",
    });
    expect(await api.users.count()).toBe(4);
    expect((await api.users.getById(1)).name).toBe("Ada");
  });

  it("validates the paginated page, not the array the handler returned", async () => {
    const Page = z.object({
      data: z.array(z.object({ id: z.number(), name: z.string() })),
      total: z.number(),
      page: z.number(),
      pageSize: z.number(),
    });
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: seed(),
          operations: {
            everyone: {
              kind: "read",
              method: "GET",
              path: "/everyone",
              pagination: "page",
              schema: { response: Page },
              mock: ({ records }) => records,
            },
            raw: {
              kind: "read",
              method: "GET",
              path: "/raw",
              pagination: "page",
              schema: { response: z.array(z.object({ id: z.number() })) },
              mock: ({ records }) => records,
            },
          },
        },
      },
    });
    await expect(api.users.everyone({ query: { page: 1, pageSize: 1 } })).resolves.toEqual({
      data: [{ id: 1, name: "Ada" }],
      total: 4,
      page: 1,
      pageSize: 1,
    });
    const error = await api.users.raw().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SchemaValidationError);
    expect(error).toMatchObject({ phase: "response", operation: "raw" });
    expect(await api.users.count()).toBe(4);
  });

  it("accepts a 204 through emptyResponse and resolves to undefined", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: seed(),
          operations: {
            remove: {
              kind: "write",
              method: "DELETE",
              path: "/remove",
              hasBody: false,
              schema: { response: emptyResponse },
              mock: ({ store }) => {
                store.delete(1);
                return null;
              },
            },
          },
        },
      },
    });
    await expect(api.users.remove()).resolves.toBeUndefined();
    expect(await api.users.exists(1)).toBe(false);

    const again = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: seed(),
          operations: {
            remove: {
              kind: "write",
              method: "DELETE",
              path: "/remove",
              hasBody: false,
              schema: { response: emptyResponse },
              mock: ({ store }) => {
                store.delete(1);
                return null;
              },
            },
          },
        },
      },
    });
    const full = await again.users.remove({ full: true });
    expect(full.status).toBe(204);
    expect(full.data).toBeUndefined();
    expect(await again.users.exists(1)).toBe(false);
  });

  it("keeps a committed delete when the 204 payload fails an object schema", async () => {
    const api = defineApi({
      baseURL: "https://x.dev",
      resources: {
        users: {
          path: "/users",
          mock: seed(),
          operations: {
            remove: {
              kind: "write",
              method: "DELETE",
              path: "/remove",
              hasBody: false,
              schema: { response: z.object({ removed: z.literal(true) }) },
              mock: ({ store }) => {
                store.delete(1);
                return null;
              },
            },
          },
        },
      },
    });
    const error = await api.users.remove().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SchemaValidationError);
    expect(error).toMatchObject({
      phase: "response",
      resource: "users",
      operation: "remove",
      code: "VALIDATION_ERROR",
    });
    expect(await api.users.exists(1)).toBe(false);
    expect(await api.users.count()).toBe(3);
    expect((await api.users.getById(2)).name).toBe("Bob");
  });

  it("returns the parsed write result and keeps the record when validation passes", async () => {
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
              path: "/:id/rename",
              hasBody: false,
              schema: { response: z.object({ id: z.number(), name: z.string() }) },
              mock: ({ store, params }) => {
                const row = store.patch(params.id, { name: "Bea" });
                return { id: Number(row.id), name: String(row.name), extra: true };
              },
            },
          },
        },
      },
    });
    await expect(api.users.rename({ params: { id: 1 } })).resolves.toEqual({ id: 1, name: "Bea" });
    expect((await api.users.getById(1)).name).toBe("Bea");
  });
});
