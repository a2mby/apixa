import {
  AbortError,
  NetworkError,
  ValidationError,
  createFetchTransport,
  defineApi,
} from "@apixa/core";
import { inspect } from "node:util";
import { describe, expect, it } from "vitest";

/**
 * A presigned stream is read after the call resolved, so a failure while reading it is sanitized
 * (the transport's error may name the signed destination). A `maxResponseSize` overflow is not such
 * a failure: it is Apixa's own `ValidationError` and holds no destination, so it must keep its
 * class, code and violations exactly as the `Content-Length` pre-check reports them. Everything
 * below is synthetic: no real credential appears here.
 */

const SIGNATURE = "SYNTHETIC-SIGNATURE-5d1e8b20";
const url = `https://storage.example.com/bucket/key?X-Amz-Signature=${SIGNATURE}`;
const secrets = [url, `X-Amz-Signature=${SIGNATURE}`, SIGNATURE];
const policy = { origins: ["https://storage.example.com"] };
const LIMIT = 10;

function reachable(value: unknown): string {
  const seen = new Set<unknown>();
  const out: string[] = [];
  const visit = (node: unknown, depth: number) => {
    if (depth > 8) return;
    if (typeof node === "string") return void out.push(node);
    if (node === null || (typeof node !== "object" && typeof node !== "function")) return;
    if (seen.has(node)) return;
    seen.add(node);
    for (const key of Reflect.ownKeys(node as object)) {
      let child: unknown;
      try {
        child = (node as Record<PropertyKey, unknown>)[key];
      } catch {
        continue;
      }
      if (typeof key === "string") out.push(key);
      visit(child, depth + 1);
    }
    if (node instanceof AbortSignal) visit(node.reason, depth + 1);
    if (node instanceof Headers) node.forEach((v, k) => out.push(k, v));
    if (node instanceof URL) out.push(node.href);
  };
  visit(value, 0);
  out.push(inspect(value, { depth: 12, showHidden: true, maxStringLength: Infinity }));
  out.push(String(value), String((value as { stack?: string })?.stack ?? ""));
  try {
    out.push(JSON.stringify(value, Object.getOwnPropertyNames(value as object)));
  } catch {
    /* cyclic or opaque: the walk above already covered it */
  }
  return out.join("\n");
}

function expectNoSecrets(label: string, value: unknown) {
  const text = reachable(value);
  for (const secret of secrets) expect(text, `${label}: ${secret}`).not.toContain(secret);
}

function build(fetchImpl: typeof fetch, extra: Record<string, unknown> = {}) {
  return defineApi<Record<string, never>>()({
    baseURL: "https://api.example.com",
    transport: createFetchTransport(fetchImpl),
    resources: {
      files: {
        path: "/files",
        operations: {
          stream: {
            kind: "read",
            method: "GET",
            responseType: "stream",
            presigned: policy,
            maxResponseSize: LIMIT,
            ...extra,
          },
          plainStream: {
            kind: "read",
            method: "GET",
            path: "/plain",
            responseType: "stream",
            maxResponseSize: LIMIT,
          },
        },
      },
    },
  } as never) as never as { files: Record<string, (...args: unknown[]) => Promise<unknown>> };
}

const chunks = (...sizes: number[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const size of sizes) controller.enqueue(new Uint8Array(size));
      controller.close();
    },
  });

async function settle(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("expected a rejection");
    },
    (error: unknown) => error,
  );
}

async function drain(stream: ReadableStream<Uint8Array>): Promise<unknown> {
  const reader = stream.getReader();
  for (;;) {
    try {
      const { done } = await reader.read();
      if (done) throw new Error("expected the stream to fail");
    } catch (error) {
      return error;
    }
  }
}

const violation = (actual?: number) => ({
  code: "RESPONSE_TOO_LARGE",
  path: "$",
  limit: LIMIT,
  ...(actual !== undefined ? { actual } : {}),
});

describe("presigned stream: maxResponseSize keeps its ValidationError", () => {
  it("Case A: a declared Content-Length over the limit rejects the call", async () => {
    const api = build(
      (async () =>
        new Response(chunks(5), {
          headers: { "content-length": "50", "content-type": "application/octet-stream" },
        })) as unknown as typeof fetch,
    );
    const error = await settle(api.files.stream!({ presigned: { url } }));
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).code).toBe("RESPONSE_TOO_LARGE");
    expect((error as ValidationError).violations).toEqual([violation(50)]);
    expectNoSecrets("pre-check", error);
  });

  it.each([
    ["an absent Content-Length", {}],
    ["an understated Content-Length", { "content-length": "4" }],
  ])("Case B: %s, and the streamed body overflows", async (_label, headers) => {
    const api = build(
      (async () =>
        new Response(chunks(6, 6), {
          headers: { "content-type": "application/octet-stream", ...headers },
        })) as unknown as typeof fetch,
    );
    const events: Array<{ phase: string }> = [];
    const stream = (await api.files.stream!({
      presigned: { url },
      onTransfer: (event: { phase: string }) => events.push(event),
    })) as ReadableStream<Uint8Array>;
    const error = await drain(stream);
    expect(error).toBeInstanceOf(ValidationError);
    expect(error).not.toBeInstanceOf(NetworkError);
    expect((error as ValidationError).code).toBe("RESPONSE_TOO_LARGE");
    expect((error as ValidationError).violations).toEqual([violation(12)]);
    expect((error as ValidationError).message).toContain("larger than maxResponseSize");
    expectNoSecrets("mid-stream overflow", error);
    expectNoSecrets("events", events);
    expect(events.some((e) => e.phase === "error")).toBe(true);
  });

  it("Case B: the class, code and violations match the ordinary (non-presigned) stream", async () => {
    const make = () =>
      (async () =>
        new Response(chunks(6, 6), {
          headers: { "content-type": "application/octet-stream" },
        })) as unknown as typeof fetch;
    const presigned = await drain(
      (await build(make()).files.stream!({ presigned: { url } })) as ReadableStream<Uint8Array>,
    );
    const ordinary = await drain(
      (await build(make()).files.plainStream!()) as ReadableStream<Uint8Array>,
    );
    expect((presigned as ValidationError).code).toBe((ordinary as ValidationError).code);
    expect((presigned as ValidationError).violations).toEqual(
      (ordinary as ValidationError).violations,
    );
    expect((presigned as ValidationError).message).toBe((ordinary as ValidationError).message);
  });

  it("Case C: a transport failure while reading is still sanitized, even right after an overflow-free read", async () => {
    let sent = false;
    const api = build(
      (async () =>
        new Response(
          new ReadableStream({
            pull(controller) {
              if (!sent) {
                sent = true;
                controller.enqueue(new Uint8Array([1, 2, 3]));
                return;
              }
              controller.error(
                Object.assign(new TypeError(`terminated ${url}`), { cause: new Error(url) }),
              );
            },
          }),
          { headers: { "content-type": "application/octet-stream" } },
        )) as unknown as typeof fetch,
    );
    const stream = (await api.files.stream!({ presigned: { url } })) as ReadableStream<Uint8Array>;
    const error = await drain(stream);
    expect(error).toBeInstanceOf(NetworkError);
    expect((error as Error).message).toBe("Presigned request failed.");
    expectNoSecrets("network failure", error);
  });

  it("Case C: a failure that merely looks like a validation error is still sanitized", async () => {
    const lookalike = Object.assign(new ValidationError(`bad ${url}`, { violations: [] }), {
      cause: new Error(url),
    });
    let sent = false;
    const api = build(
      (async () =>
        new Response(
          new ReadableStream({
            pull(controller) {
              if (!sent) {
                sent = true;
                controller.enqueue(new Uint8Array([1]));
                return;
              }
              controller.error(lookalike);
            },
          }),
          { headers: { "content-type": "application/octet-stream" } },
        )) as unknown as typeof fetch,
    );
    const stream = (await api.files.stream!({ presigned: { url } })) as ReadableStream<Uint8Array>;
    const error = await drain(stream);
    expect(error).toBeInstanceOf(NetworkError);
    expect((error as Error).message).toBe("Presigned request failed.");
    expectNoSecrets("lookalike", error);
  });

  it("Case D: aborting while the stream is consumed reports AbortError without the reason", async () => {
    const api = build(
      (async () =>
        new Response(new ReadableStream({ start() {} }), {
          headers: { "content-type": "application/octet-stream" },
        })) as unknown as typeof fetch,
    );
    const controller = new AbortController();
    const stream = (await api.files.stream!({
      presigned: { url },
      signal: controller.signal,
    })) as ReadableStream<Uint8Array>;
    const read = stream.getReader().read();
    controller.abort(new Error(`stop ${url}`));
    const error = await settle(read);
    expect(error).toBeInstanceOf(AbortError);
    expect((error as AbortError).code).toBe("ABORT");
    expectNoSecrets("abort", error);
  });

  it("Case D: an overflow that races an abort still reports the abort", async () => {
    const api = build(
      (async () =>
        new Response(chunks(20), {
          headers: { "content-type": "application/octet-stream" },
        })) as unknown as typeof fetch,
    );
    const controller = new AbortController();
    const stream = (await api.files.stream!({
      presigned: { url },
      signal: controller.signal,
    })) as ReadableStream<Uint8Array>;
    controller.abort(new Error(`stop ${url}`));
    const error = await drain(stream);
    expect(error).toBeInstanceOf(AbortError);
    expectNoSecrets("abort before read", error);
  });

  it("Case E: every reachable representation of the overflow error is free of the destination", async () => {
    const api = build(
      (async () =>
        new Response(chunks(11), {
          headers: { "content-type": "application/octet-stream" },
        })) as unknown as typeof fetch,
    );
    const error = await drain(
      (await api.files.stream!({ presigned: { url } })) as ReadableStream<Uint8Array>,
    );
    expect(error).toBeInstanceOf(ValidationError);
    expectNoSecrets("overflow", error);
    for (const secret of secrets) {
      expect(String(error)).not.toContain(secret);
      expect((error as Error).stack ?? "").not.toContain(secret);
      expect(inspect(error, { depth: 12, showHidden: true })).not.toContain(secret);
      expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain(secret);
    }
  });
});

describe("a failed presigned response and the issues of its schema", () => {
  it.each([false, "next"] as const)("quotes nothing of the body (edition %s)", async (edition) => {
    const quoting = {
      "~standard": {
        version: 1 as const,
        vendor: "test",
        validate: (value: unknown) => ({ issues: [{ message: `got ${JSON.stringify(value)}` }] }),
      },
    };
    const api = defineApi({
      baseURL: "https://api.example.com",
      ...(edition ? { edition } : {}),
      transport: createFetchTransport(async () => Response.json({ signed: url }, { status: 403 })),
      resources: {
        files: {
          path: "/files",
          operations: {
            get: { method: "GET", path: "/get", presigned: policy, schema: { error: quoting } },
          },
        },
      },
    });
    const error = await api.files.get({ presigned: { url, method: "GET" } } as never).then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
    expect(error).toMatchObject({ message: "Presigned request failed.", status: 403 });
    expectNoSecrets("schema issues", error);
  });
});
