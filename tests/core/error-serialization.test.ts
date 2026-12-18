import {
  ApiError,
  HttpError,
  NetworkError,
  SchemaValidationError,
  defineApi,
  type Transport,
} from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeTransport } from "../helpers/fake-transport.js";

const baseURL = "https://api.example.com";

async function fail(call: Promise<unknown>): Promise<unknown> {
  try {
    await call;
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to fail");
}

function ownUndefined(error: object): string[] {
  return Object.entries(error)
    .filter(([, value]) => value === undefined)
    .map(([key]) => key);
}

describe("error shape", () => {
  it("defines advancedTransfer, transfer and cause only when set (F-065)", async () => {
    const api = defineApi({
      baseURL,
      transport: createFakeTransport(() => ({ status: 500, body: { message: "x" } })),
      resources: { items: { path: "/items" } },
    });
    const error = (await fail(api.items.getById(1))) as HttpError;
    expect(error).toBeInstanceOf(HttpError);
    for (const key of ["advancedTransfer", "transfer", "cause"]) {
      expect(Object.keys(error)).not.toContain(key);
    }
    expect("cause" in error).toBe(false);
    expect(ownUndefined(error)).not.toContain("advancedTransfer");
  });

  it("keeps a cause and a transfer when they are set", () => {
    const cause = new Error("socket hang up");
    const error = new NetworkError("down", { cause });
    expect(error.cause).toBe(cause);
    error.transfer = { direction: "upload", loaded: 5, total: 10 };
    expect(error.toJSON().transfer).toEqual({ direction: "upload", loaded: 5, total: 10 });
  });
});

describe("toJSON()", () => {
  it("omits empty values, the request and the response", async () => {
    const api = defineApi({
      baseURL,
      transport: createFakeTransport(() => ({ status: 500, body: { message: "x" } })),
      resources: { items: { path: "/items" } },
    });
    const error = (await fail(
      api.items.getById(1, { headers: { authorization: "Bearer secret" } }),
    )) as HttpError;
    const json = error.toJSON();
    expect(json).toMatchObject({
      name: "HttpError",
      code: "HTTP",
      status: 500,
      data: { message: "x" },
      retryable: false,
      attempt: 0,
    });
    expect(Object.values(json)).not.toContain(undefined);
    expect(Object.keys(json)).not.toContain("request");
    expect(Object.keys(json)).not.toContain("response");
    expect(JSON.stringify(error)).not.toContain("secret");
    expect(JSON.parse(JSON.stringify(error))).toEqual(json);
  });

  it("summarizes a cause by name and message, and drops the checkpoint", () => {
    const error = new ApiError("failed", { cause: new TypeError("fetch failed") });
    error.advancedTransfer = {
      reason: "interrupted",
      phase: "uploading",
      checkpoint: { token: "presigned-secret" },
    } as never;
    const json = error.toJSON();
    expect(json.cause).toEqual({ name: "TypeError", message: "fetch failed" });
    expect(json.advancedTransfer).toEqual({ reason: "interrupted", phase: "uploading" });
    expect(JSON.stringify(error)).not.toContain("presigned-secret");
  });

  it("keeps the fields a subclass adds", async () => {
    const api = defineApi({
      baseURL,
      transport: createFakeTransport(() => ({ status: 400, body: { nope: true } })),
      resources: {
        items: { path: "/items", schema: { error: z.object({ message: z.string() }) } },
      },
    });
    const error = await fail(api.items.getById(1));
    expect(error).toBeInstanceOf(SchemaValidationError);
    expect((error as SchemaValidationError).toJSON()).toMatchObject({
      name: "SchemaValidationError",
      phase: "error",
      resource: "items",
      operation: "getById",
      status: 400,
    });
  });
});

describe("NetworkError from an operation", () => {
  const failing: Transport = {
    request() {
      throw new TypeError("fetch failed");
    },
  };

  it("names resource.operation and the attempt, and keeps the URL out (F-036)", async () => {
    const api = defineApi({
      baseURL: "https://user:pass@api.example.com",
      transport: failing,
      retry: { count: 2, delay: 1, jitter: false },
      resources: { items: { path: "/items" } },
    });
    const error = (await fail(api.items.getAll())) as NetworkError;
    expect(error).toBeInstanceOf(NetworkError);
    expect(error.message).toBe("items.getAll: network request failed (attempt 3/3): fetch failed");
    expect(error.message).not.toContain("api.example.com");
    expect(error.message).not.toContain("pass");
    expect((error.cause as Error).message).toBe("fetch failed");
  });

  it("reports attempt 1/1 when retry is off", async () => {
    const api = defineApi({
      baseURL,
      transport: failing,
      resources: { items: { path: "/items" } },
    });
    const error = (await fail(api.items.getAll())) as NetworkError;
    expect(error.message).toBe("items.getAll: network request failed (attempt 1/1): fetch failed");
  });
});
