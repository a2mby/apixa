import { createFetchTransport, HttpError, SchemaValidationError, defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeTransport } from "../helpers/fake-transport.js";

const baseURL = "https://api.example.com";
const Message = z.object({ message: z.string() });

function client(options: {
  status: number;
  body: unknown;
  errorSchema?: unknown;
  retry?: Record<string, unknown>;
}) {
  const calls = { n: 0 };
  const transport = createFakeTransport(() => {
    calls.n++;
    return { status: options.status, body: options.body };
  });
  const api = defineApi({
    baseURL,
    transport,
    retry: { count: 2, delay: 1, jitter: false, ...options.retry },
    resources: {
      items: {
        path: "/items",
        ...(options.errorSchema === undefined ? {} : { schema: { error: options.errorSchema } }),
      },
    },
  } as never) as unknown as { items: { getById(id: number): Promise<unknown> } };
  return { api, calls };
}

async function fail(call: Promise<unknown>): Promise<unknown> {
  try {
    await call;
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to fail");
}

describe("retry is decided by the HTTP status, not by the error body", () => {
  it("retries a 502 whose body does not match schema.error (F-006)", async () => {
    const { api, calls } = client({
      status: 502,
      body: { error: "bad gateway" },
      errorSchema: Message,
    });
    const error = await fail(api.items.getById(1));
    expect(calls.n).toBe(3);
    expect(error).toBeInstanceOf(SchemaValidationError);
    expect(error).toMatchObject({ status: 502, attempt: 2, phase: "error" });
  });

  it("makes the same number of attempts with and without schema.error", async () => {
    const without = client({ status: 502, body: { error: "bad gateway" } });
    const withSchema = client({
      status: 502,
      body: { error: "bad gateway" },
      errorSchema: Message,
    });
    const plain = await fail(without.api.items.getById(1));
    await fail(withSchema.api.items.getById(1));
    expect(plain).toBeInstanceOf(HttpError);
    expect(withSchema.calls.n).toBe(without.calls.n);
  });

  it("retries a 429 with a mismatched body, and honors statusCodes", async () => {
    const tooMany = client({ status: 429, body: "slow down", errorSchema: Message });
    await fail(tooMany.api.items.getById(1));
    expect(tooMany.calls.n).toBe(3);

    const only503 = client({
      status: 502,
      body: { error: "x" },
      errorSchema: Message,
      retry: { statusCodes: [503] },
    });
    await fail(only503.api.items.getById(1));
    expect(only503.calls.n).toBe(1);
  });

  it("does not retry a 4xx whose body does not match schema.error", async () => {
    const { api, calls } = client({ status: 404, body: { error: "x" }, errorSchema: Message });
    const error = await fail(api.items.getById(1));
    expect(calls.n).toBe(1);
    expect(error).toBeInstanceOf(SchemaValidationError);
  });

  it("lets a custom shouldRetry decide for a mismatched body", async () => {
    const seen: unknown[] = [];
    const { api, calls } = client({
      status: 502,
      body: { error: "x" },
      errorSchema: Message,
      retry: {
        shouldRetry: ({ error }: { error: unknown }) => {
          seen.push(error);
          return false;
        },
      },
    });
    await fail(api.items.getById(1));
    expect(calls.n).toBe(1);
    expect(seen[0]).toBeInstanceOf(SchemaValidationError);
  });

  it("still retries a 5xx with a matching body, and leaves a matched error as HttpError", async () => {
    const { api, calls } = client({
      status: 503,
      body: { message: "down" },
      errorSchema: Message,
    });
    const error = await fail(api.items.getById(1));
    expect(calls.n).toBe(3);
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).data).toEqual({ message: "down" });
  });
});

describe("an error body that is not the JSON its content type promises", () => {
  const html = "<html>Bad gateway</html>";
  const sending = (status: number, options: Record<string, unknown> = {}) => {
    const calls = { n: 0 };
    const transport = createFetchTransport(async () => {
      const failing = ++calls.n < 2;
      return new Response(failing ? html : JSON.stringify({ id: 1 }), {
        status: failing ? status : 200,
        headers: { "content-type": "application/json" },
      });
    });
    const api = defineApi({
      baseURL,
      transport,
      ...options,
      resources: { items: { path: "/items" } },
    });
    return { api, calls };
  };

  it("keeps the status and has the text as data", async () => {
    const error = await fail(sending(502).api.items.getById(1));
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 502, data: html });
  });

  it("is retried, refreshed and read as not found by its status", async () => {
    const retried = sending(503, { retry: { count: 1, delay: 0 } });
    expect(await retried.api.items.getById(1)).toEqual({ id: 1 });
    expect(retried.calls.n).toBe(2);

    let token = "old";
    const refresh = async () => void (token = "new");
    const refreshed = sending(401, { auth: { token: () => token, refresh } });
    expect(await refreshed.api.items.getById(1)).toEqual({ id: 1 });

    expect(await sending(404).api.items.exists(1)).toBe(false);
  });

  it("a successful response with such a body still fails to parse", async () => {
    await expect(sending(200).api.items.getById(1)).rejects.toMatchObject({ code: "PARSE" });
  });
});
