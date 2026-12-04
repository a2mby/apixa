import { createResource, defineApi, defineApis } from "@apixa/core";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { CreateBodyOf } from "../helpers/types.js";
import { createFakeTransport } from "../helpers/fake-transport.js";
import { z } from "zod";

type User = { id: string; name: string; email: string };
type Other = { id: string; name: string; email: string; role: string };

describe("createResource", () => {
  it("returns the same resource object", () => {
    const users = { path: "/users", paginationConfig: "laravel" as const };
    expect(createResource<User>()(users)).toBe(users);
  });

  it("infers the entity from createResource without defineApi<ApiState>()", async () => {
    const api = defineApi({
      baseURL: "https://api.example.com",
      transport: createFakeTransport(() => ({
        body: { id: "1", name: "Ada", email: "ada@example.com" },
      })),
      resources: {
        users: createResource<User>()({ path: "/users" }),
      },
    });

    expectTypeOf(api.users.create).parameter(0).toEqualTypeOf<CreateBodyOf<User>>();
    expectTypeOf(await api.users.getById("1")).toEqualTypeOf<User>();
    expect((await api.users.getById("1")).name).toBe("Ada");
  });

  it("keeps an explicit ApiState entry ahead of the resource brand", async () => {
    const api = defineApi<{ users: Other }>()({
      baseURL: "https://api.example.com",
      transport: createFakeTransport(() => ({ body: { id: "1", name: "Ada", email: "a@b.c" } })),
      resources: {
        users: createResource<User>()({ path: "/users" }),
      },
    });

    expectTypeOf(await api.users.getById("1")).toEqualTypeOf<Other>();
  });

  it("leaves a plain resource unknown", async () => {
    const api = defineApi({
      baseURL: "https://api.example.com",
      transport: createFakeTransport(() => ({ body: { id: "1" } })),
      resources: {
        users: { path: "/users" },
      },
    });

    expectTypeOf(await api.users.getById("1")).toEqualTypeOf<unknown>();
  });

  it("checks mock data against the carried entity, like defineApi<ApiState>() does", async () => {
    const base = { baseURL: "https://api.example.com" } as const;
    const ok = defineApi({
      ...base,
      resources: {
        users: createResource<User>()({
          path: "/users",
          mock: [{ id: "1", name: "Ada", email: "ada@example.com" }],
        }),
      },
    });
    expectTypeOf(await ok.users.getById("1")).toEqualTypeOf<User>();
    expect((await ok.users.getAll()).map((user) => user.name)).toEqual(["Ada"]);

    const check = () => {
      defineApi({
        ...base,
        resources: {
          // @ts-expect-error mock ids are numbers but the entity declares string ids
          users: createResource<User>()({
            path: "/users",
            mock: [{ id: 1, name: "Ada", email: "ada@example.com" }],
          }),
        },
      });
      defineApi({
        ...base,
        resources: {
          // @ts-expect-error a mock provider is checked the same way
          users: createResource<User>()({
            path: "/users",
            mock: async () => [{ id: 1, name: "Ada", email: "ada@example.com" }],
          }),
        },
      });
      defineApis({
        one: {
          ...base,
          resources: {
            // @ts-expect-error defineApis checks the carried entity too
            users: createResource<User>()({
              path: "/users",
              mock: [{ id: 1, name: "Ada", email: "ada@example.com" }],
            }),
          },
        },
      });
    };
    expect(check).toBeTypeOf("function");
  });

  it("checks schema.response against the carried entity and still lets the schema carry it", () => {
    const check = () => {
      defineApi({
        baseURL: "https://api.example.com",
        resources: {
          // @ts-expect-error the schema output is not the declared entity
          users: createResource<User>()({
            path: "/users",
            schema: { response: z.object({ id: z.number() }) },
          }),
        },
      });
      const schemaOnly = defineApi({
        baseURL: "https://api.example.com",
        resources: {
          users: createResource({
            path: "/users",
            schema: { response: z.object({ id: z.string(), name: z.string() }) },
          }),
        },
      });
      expectTypeOf(schemaOnly.users.getById).returns.resolves.toEqualTypeOf<{
        id: string;
        name: string;
      }>();
    };
    expect(check).toBeTypeOf("function");
  });
});
