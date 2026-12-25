import { defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { emitApiModule, exportClient, planContract, validateProfile } from "@apixa/contract";
import { BUILTIN_CONVENTIONS } from "@apixa/core";
import { createFakeTransport } from "../helpers/fake-transport.js";

const Card = z.object({ id: z.string(), name: z.string().max(80) });
const NewCard = z.object({ name: z.string().max(80) });
const transport = createFakeTransport(() => ({ body: {} }));
const only = { preset: [] as [] };

function exported(resource: Record<string, unknown>, root: Record<string, unknown> = {}) {
  const api = defineApi({
    baseURL: "https://api.example.com",
    transport,
    ...root,
    resources: { cards: { path: "/cards", ...resource } },
  } as never);
  return exportClient(api, { info: { title: "Cards", version: "1.0.0" } });
}
function documentOf(result: ReturnType<typeof exported>) {
  expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return result.document as {
    "x-apixa": { profile: string };
    paths: Record<string, Record<string, any>>;
  };
}
function generated(document: unknown): string {
  const options = {
    name: "cards_api",
    adapterImport: "./adapter.js",
    typesImport: "./types.js",
    builtins: BUILTIN_CONVENTIONS,
  };
  const { plan, diagnostics } = planContract(document, options);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return emitApiModule(plan!, options);
}

describe("export and import of the R2 options (ADR 014 C4, C5, C9)", () => {
  it("F-043, F-008: records declared semantics, not the verb, and the generated client keeps them", () => {
    const document = documentOf(
      exported({
        operations: {
          ...only,
          search: {
            method: "POST",
            path: "/search",
            readOnly: true,
            safeToRetry: true,
            schema: { body: NewCard, response: z.array(Card) },
          },
        },
      }),
    );
    expect(document.paths["/cards/search"]!.post["x-apixa"]).toEqual({
      resource: "cards",
      name: "search",
      readOnly: true,
      safeToRetry: true,
    });
    expect(document["x-apixa"].profile).toBe("1.1.0");
    expect(generated(document)).toContain("readOnly: true, safeToRetry: true");
  });

  it("F-021: a literal colon stays literal on the way out and back", () => {
    const document = documentOf(
      exported({
        operations: {
          ...only,
          batch: {
            method: "POST",
            path: "\\:batchDelete",
            join: "append",
            schema: { body: NewCard, response: Card },
          },
          archive: {
            method: "POST",
            path: "/:id\\:archive",
            schema: { body: NewCard, response: Card },
          },
        },
      }),
    );
    expect(Object.keys(document.paths).sort()).toEqual([
      "/cards/{id}:archive",
      "/cards:batchDelete",
    ]);
    const source = generated(document);
    expect(source).toContain('path: "\\\\:batchDelete", join: "append"');
    expect(source).toContain('path: "/:id\\\\:archive"');
  });

  it("F-018: the request body is described as it travels, envelope included", () => {
    const { paths } = documentOf(
      exported({
        request: { envelope: "data" },
        operations: { ...only, create: { schema: { body: NewCard, response: Card } } },
      }),
    );
    expect(paths["/cards"]!.post.requestBody.content["application/json"].schema).toMatchObject({
      type: "object",
      required: ["data"],
      properties: { data: { type: "object", required: ["name"] } },
    });
  });

  it("F-031: schema.input is the request schema of create, and of each createMany record", () => {
    const { paths } = documentOf(
      exported({
        schema: { response: Card, input: NewCard },
        operations: { ...only, create: true, createMany: { path: "/bulk" } },
      }),
    );
    const schema = paths["/cards"]!.post.requestBody.content["application/json"].schema;
    expect(schema).toMatchObject({ type: "object", required: ["name"] });
  });

  it("F-025: a bulk operation is refused, never exported with a wrong response", () => {
    const { document, diagnostics } = exported({
      operations: {
        ...only,
        importAll: {
          method: "POST",
          path: "/import",
          bulk: { itemsPath: "results" },
          schema: { body: NewCard },
        },
      },
    });
    expect(document).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toContain("APX317");
  });

  it("declares profile 1.0.0 when nothing newer is used, and refuses a value that is not a boolean", () => {
    const document = documentOf(
      exported({ operations: { ...only, create: { schema: { body: NewCard, response: Card } } } }),
    );
    expect(document["x-apixa"].profile).toBe("1.0.0");
    document.paths["/cards"]!.post["x-apixa"].readOnly = "yes";
    expect(
      validateProfile(document, { builtins: BUILTIN_CONVENTIONS }).map((d) => d.code),
    ).toContain("APX004");
  });
});
