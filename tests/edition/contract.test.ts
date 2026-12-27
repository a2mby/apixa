import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineApi, describeApi } from "apixa";
import { exportClient } from "@apixa/contract";
import { defineApi as defineLite } from "apixa/lite";

const User = z.object({ id: z.number(), name: z.string() });
const info = { title: "T", version: "1.0.0" };

describe('edition "next" in descriptions, contracts and apixa/lite', () => {
  const api = defineApi({
    baseURL: "https://api.test",
    edition: "next",
    resources: {
      me: {
        path: "/me",
        schema: { entity: User, input: User.omit({ id: true }) },
        operations: { update: { path: "/" }, remove: { method: "DELETE", path: "/session" } },
      },
    },
  });

  it("describes what is sent: the edition, declared signatures, DELETE without a body", () => {
    const description = describeApi(api);
    const { update, remove } = description.resources.me!.operations;
    expect(description.edition).toBe("next");
    expect(update).toMatchObject({ builtin: false, method: "PUT", path: "/me", hasBody: true });
    expect(remove).toMatchObject({ method: "DELETE", hasBody: false });
    expect(description.resources.me?.entity).toBe(User);
    expect(
      describeApi(defineApi({ baseURL: "https://api.test", resources: {} })),
    ).not.toHaveProperty("edition");
  });

  it.each([undefined, "next"] as const)(
    "resolves entity and result schemas apart (R-5): %s",
    (edition) => {
      const Page = z.object({ rows: z.array(User) });
      const client = defineApi({
        baseURL: "https://api.test",
        ...(edition ? { edition } : {}),
        resources: {
          users: {
            path: "/users",
            schema: { entity: User },
            operations: {
              getAll: { schema: { response: Page } },
              raw: { path: "/raw" },
              page: { path: "/page", schema: { response: Page } },
            },
          },
        },
      });
      const { operations, entity } = describeApi(client).resources.users!;
      const of = (name: string) => (operations[name] as { schema: object }).schema;
      expect(entity).toBe(User);
      expect(of("getById")).toEqual({ entity: { schema: User, mode: "entity" } });
      // An explicit result schema replaces the entity, and a custom operation never gets the entity by itself.
      expect(of("getAll")).toEqual({ response: Page });
      expect(of("page")).toEqual({ response: Page });
      expect(of("raw")).toEqual({});
    },
  );

  it("exports entity, input and response as three different things", () => {
    const Report = z.object({ total: z.number() });
    const { document, diagnostics } = exportClient(
      defineApi({
        baseURL: "https://api.test",
        edition: "next",
        resources: {
          users: {
            path: "/users",
            schema: { entity: User, input: User.omit({ id: true }) },
            operations: {
              report: { path: "/report", schema: { response: Report } },
              purge: { method: "DELETE", path: "/purge", schema: { response: Report } },
            },
          },
        },
      }),
      { info },
    );
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const paths = document!.paths as Record<string, Record<string, any>>;
    const json = (part: any) => part.content["application/json"].schema;
    expect(json(paths["/users"]!.post.requestBody).required).toEqual(["name"]);
    expect(json(paths["/users"]!.post.responses["2XX"]).required).toEqual(["id", "name"]);
    expect(json(paths["/users/report"]!.get.responses["2XX"]).required).toEqual(["total"]);
    expect(paths["/users/purge"]!.delete).not.toHaveProperty("requestBody");
  });

  it("works in apixa/lite", async () => {
    const lite = defineLite({
      baseURL: "https://api.test",
      edition: "next",
      transport: {
        request: async () => ({
          status: 200,
          headers: new Headers(),
          body: [{ id: 2, name: "b" }],
          raw: new Response(),
        }),
      },
      resources: { users: { path: "/users" } },
    });
    await expect(lite.users.findFirst({ query: { name: "a" } })).rejects.toThrow(
      'does not match "name"',
    );
  });
});
