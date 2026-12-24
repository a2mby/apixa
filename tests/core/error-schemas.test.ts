import {
  ConfigError,
  HttpError,
  SchemaValidationError,
  defineApi,
  type ErrorSchemaMap,
} from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeTransport } from "../helpers/fake-transport.js";

const baseURL = "https://api.example.com";

const NotFound = z.object({ kind: z.literal("not-found"), id: z.string() });
const Invalid = z.object({ kind: z.literal("invalid"), fields: z.array(z.string()) });
const Server = z.object({ kind: z.literal("server") });
const Problem = z.object({ kind: z.literal("problem") });

type Reply = { status: number; body: unknown };

/** Fails a `getAll` call and returns what it rejected with. */
async function failure(
  schema: unknown,
  reply: Reply,
  options: { operationSchema?: unknown } = {},
): Promise<unknown> {
  const transport = createFakeTransport(() => reply);
  const api = defineApi({
    baseURL,
    transport,
    resources: {
      products: {
        path: "/products",
        ...(schema === undefined ? {} : { schema: { error: schema } }),
        operations: {
          getAll: true,
          probe:
            options.operationSchema === undefined
              ? { path: "/probe", method: "GET" }
              : { path: "/probe", method: "GET", schema: { error: options.operationSchema } },
        },
      },
    },
  } as never) as unknown as {
    products: { getAll(): Promise<unknown>; probe(): Promise<unknown> };
  };
  const call = options.operationSchema === undefined ? api.products.getAll() : api.products.probe();
  try {
    await call;
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to fail");
}

function configMessage(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return (error as Error).message;
  }
  throw new Error("expected a ConfigError");
}

describe("per-status error schemas", () => {
  describe("which entry wins", () => {
    const map = { 404: NotFound, "4XX": Invalid, default: Problem };

    it("uses the exact status before its range and before default", async () => {
      const error = await failure(map, { status: 404, body: { kind: "not-found", id: "7" } });
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).data).toEqual({ kind: "not-found", id: "7" });
    });

    it("uses the range when no exact status matches", async () => {
      const error = await failure(map, { status: 422, body: { kind: "invalid", fields: ["a"] } });
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).data).toEqual({ kind: "invalid", fields: ["a"] });
    });

    it("uses default when neither the status nor its range matches", async () => {
      const error = await failure(map, { status: 503, body: { kind: "problem" } });
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).data).toEqual({ kind: "problem" });
    });

    it("never combines entries: a 404 body shaped like a 422 body is a schema error", async () => {
      const error = await failure(map, { status: 404, body: { kind: "invalid", fields: [] } });
      expect(error).toBeInstanceOf(SchemaValidationError);
      expect((error as SchemaValidationError).phase).toBe("error");
      expect((error as SchemaValidationError).status).toBe(404);
    });

    it("accepts numeric and string status keys", async () => {
      for (const key of [404, "404"] as const) {
        const error = await failure(
          { [key]: NotFound },
          { status: 404, body: { kind: "not-found", id: "1" } },
        );
        expect(error).toBeInstanceOf(HttpError);
      }
    });

    it("validates 3xx keys, both exact and as a range", async () => {
      const exact = await failure({ 301: Problem }, { status: 301, body: { kind: "x" } });
      expect(exact).toBeInstanceOf(SchemaValidationError);
      const range = await failure({ "3XX": Problem }, { status: 302, body: { kind: "x" } });
      expect(range).toBeInstanceOf(SchemaValidationError);
    });
  });

  describe("a status with no entry", () => {
    it("is a plain HttpError with the raw body", async () => {
      const raw = { anything: "goes" };
      const error = await failure({ 404: NotFound }, { status: 500, body: raw });
      expect(error).toBeInstanceOf(HttpError);
      expect(error).not.toBeInstanceOf(SchemaValidationError);
      expect((error as HttpError).data).toEqual(raw);
    });

    it("is not checked against the entry of another status", async () => {
      const error = await failure({ 404: NotFound }, { status: 400, body: { kind: "other" } });
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).data).toEqual({ kind: "other" });
    });
  });

  describe("false entries", () => {
    it("skips validation for that status and does not fall through to a wider entry", async () => {
      const error = await failure(
        { 404: false, default: Problem },
        { status: 404, body: { kind: "free-form" } },
      );
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).data).toEqual({ kind: "free-form" });
    });

    it("still validates the other statuses", async () => {
      const error = await failure(
        { 404: false, default: Problem },
        { status: 500, body: { kind: "free-form" } },
      );
      expect(error).toBeInstanceOf(SchemaValidationError);
    });
  });

  describe("a single validator", () => {
    it("is the default entry: every non-2xx status is validated as before", async () => {
      for (const status of [400, 404, 500]) {
        const ok = await failure(Problem, { status, body: { kind: "problem" } });
        expect(ok).toBeInstanceOf(HttpError);
        expect(ok).not.toBeInstanceOf(SchemaValidationError);
        const bad = await failure(Problem, { status, body: { kind: "nope" } });
        expect(bad).toBeInstanceOf(SchemaValidationError);
        expect((bad as SchemaValidationError).status).toBe(status);
      }
    });
  });

  describe("resource and operation levels", () => {
    it("merges an operation map over a resource map by key", async () => {
      const resource = { 404: NotFound, 500: Server };
      const operation = { 404: false as const, 422: Invalid };
      const overridden = await failure(
        resource,
        { status: 404, body: { whatever: true } },
        { operationSchema: operation },
      );
      expect(overridden).toBeInstanceOf(HttpError);
      expect((overridden as HttpError).data).toEqual({ whatever: true });

      const added = await failure(
        resource,
        { status: 422, body: { kind: "wrong" } },
        { operationSchema: operation },
      );
      expect(added).toBeInstanceOf(SchemaValidationError);

      const inherited = await failure(
        resource,
        { status: 500, body: { kind: "wrong" } },
        { operationSchema: operation },
      );
      expect(inherited).toBeInstanceOf(SchemaValidationError);
      expect((inherited as SchemaValidationError).status).toBe(500);
    });

    it("keeps a resource validator as the default under an operation map", async () => {
      const mapped = await failure(
        Problem,
        { status: 404, body: { kind: "not-found", id: "1" } },
        { operationSchema: { 404: NotFound } },
      );
      expect(mapped).toBeInstanceOf(HttpError);
      const fallback = await failure(
        Problem,
        { status: 500, body: { kind: "wrong" } },
        { operationSchema: { 404: NotFound } },
      );
      expect(fallback).toBeInstanceOf(SchemaValidationError);
    });

    it("lets an operation validator replace a whole resource map", async () => {
      const error = await failure(
        { 404: NotFound, 500: Server },
        { status: 404, body: { kind: "problem" } },
        { operationSchema: Problem },
      );
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).data).toEqual({ kind: "problem" });
    });

    it("turns every inherited entry off with false", async () => {
      const error = await failure(
        { 404: NotFound, default: Problem },
        { status: 404, body: { raw: 1 } },
        { operationSchema: false },
      );
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).data).toEqual({ raw: 1 });
    });

    it("applies a resource map to function operations", async () => {
      const transport = createFakeTransport(() => ({ status: 404, body: { kind: "wrong" } }));
      const api = defineApi({
        baseURL,
        transport,
        resources: {
          products: {
            path: "/products",
            schema: { error: { 404: NotFound } },
            operations: {
              fetch: {
                kind: "read" as const,
                run: (ctx: { request: (init: { path: string }) => Promise<unknown> }) =>
                  ctx.request({ path: "/x" }),
              },
            },
          },
        },
      } as never) as unknown as { products: { fetch(): Promise<unknown> } };
      await expect(api.products.fetch()).rejects.toBeInstanceOf(SchemaValidationError);
    });
  });

  describe("construction checks", () => {
    function build(error: unknown, operationError?: unknown) {
      return () =>
        defineApi({
          baseURL,
          transport: createFakeTransport(() => ({ body: {} })),
          resources: {
            products: {
              path: "/products",
              ...(error === undefined ? {} : { schema: { error } }),
              operations: {
                probe:
                  operationError === undefined
                    ? { path: "/probe", method: "GET" }
                    : { path: "/probe", method: "GET", schema: { error: operationError } },
              },
            },
          },
        } as never);
    }

    it("rejects an unknown key, naming it", () => {
      expect(configMessage(build({ "404x": NotFound }))).toContain("404x");
      expect(configMessage(build({ "6XX": NotFound }))).toContain("6XX");
      expect(configMessage(build({ "4xx": NotFound }))).toContain("4xx");
    });

    it("rejects success and informational statuses", () => {
      expect(configMessage(build({ 200: NotFound }))).toContain("schema.response");
      expect(configMessage(build({ "2XX": NotFound }))).toContain("2XX");
      expect(configMessage(build({ 101: NotFound }))).toContain("101");
    });

    it("rejects a value that is not a validator or false", () => {
      expect(configMessage(build({ 404: { parse: () => 1 } }))).toContain("404");
      expect(configMessage(build({ 404: true }))).toContain("404");
    });

    it("rejects an empty map", () => {
      expect(configMessage(build({}))).toContain("at least one");
    });

    it("accepts false on a resource and on an operation (ADR 014, F-002)", () => {
      expect(build(false)).not.toThrow();
      expect(build(NotFound, false)).not.toThrow();
    });

    it("checks operation maps the same way", () => {
      expect(configMessage(build(undefined, { "9XX": NotFound }))).toContain("9XX");
    });

    it("is ignored, not refused, for an operation without a JSON response (ADR 014, F-024)", async () => {
      const api = defineApi({
        baseURL,
        transport: createFakeTransport(() => ({ status: 404, body: "gone" })),
        resources: {
          products: {
            path: "/products",
            operations: {
              download: {
                path: "/file",
                method: "GET",
                responseType: "text",
                schema: { error: { 404: NotFound } },
              },
            },
          },
        },
      });
      const error = await api.products.download().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HttpError);
      expect(error).toMatchObject({ status: 404, data: "gone" });
    });
  });

  describe("types", () => {
    it("accepts a validator, a status map and false, and rejects the rest", () => {
      const transport = createFakeTransport(() => ({ body: {} }));
      const map: ErrorSchemaMap = { 404: NotFound, "5XX": Server, default: false };
      void map;
      defineApi({
        baseURL,
        transport,
        resources: {
          a: { path: "/a", schema: { error: Problem } },
          b: { path: "/b", schema: { error: { 404: NotFound, "4XX": Invalid, default: Problem } } },
          c: {
            path: "/c",
            schema: { error: Problem },
            operations: { probe: { path: "/p", method: "GET", schema: { error: false } } },
          },
          d: {
            path: "/d",
            operations: {
              probe: {
                path: "/p",
                method: "GET",
                schema: { error: { 404: NotFound, 500: false } },
              },
            },
          },
        },
      });
      expect(() =>
        defineApi({
          baseURL,
          transport,
          resources: {
            // @ts-expect-error a status key must be an exact status, a range or default
            e: { path: "/e", schema: { error: { notAStatus: NotFound } } },
          },
        }),
      ).toThrow(ConfigError);
      expect(() =>
        defineApi({
          baseURL,
          transport,
          resources: {
            // @ts-expect-error a status value must be a validator or false
            f: { path: "/f", schema: { error: { 404: "nope" } } },
          },
        }),
      ).toThrow(ConfigError);
    });
  });
});
