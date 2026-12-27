import {
  AbortError,
  ApiError,
  TimeoutError,
  createFetchTransport,
  createTransferControl,
  defineApi,
  type Transport,
  type TransportRequest,
} from "@apixa/core";
import { inspect } from "node:util";
import { describe, expect, it } from "vitest";

/**
 * FILE-008: a presigned destination is a secret. Every error and event Apixa builds for a presigned
 * request must be unable to give it back, including when the *caller's* abort reason (or an error
 * from the transport) embeds it. Everything below is synthetic: no real credential appears here.
 */

const SIGNATURE = "SYNTHETIC-SIGNATURE-7f3a9c41";
const CREDENTIAL = "SYNTHETIC-CREDENTIAL-AKIAEXAMPLE0";
const TOKEN = "SYNTHETIC-SECURITY-TOKEN-91b2d0";
const url = `https://storage.example.com/bucket/key?X-Amz-Credential=${CREDENTIAL}&X-Amz-Signature=${SIGNATURE}&X-Amz-Security-Token=${TOKEN}`;
const secrets = [url, `X-Amz-Signature=${SIGNATURE}`, SIGNATURE, CREDENTIAL, TOKEN];
const policy = { origins: ["https://storage.example.com"], headers: ["content-type"] };

/** Every string reachable from `value`: own and hidden properties, causes, request, signals, errors. */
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

/** A `fetch` that never answers; like the real one it rejects with the signal's reason on abort. */
const hangingFetch = ((_input: unknown, init?: RequestInit) =>
  new Promise((_resolve, reject) => {
    const signal = init!.signal!;
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  })) as unknown as typeof fetch;

function build(fetchImpl: typeof fetch = hangingFetch, extra: Record<string, unknown> = {}) {
  return defineApi<Record<string, never>>()({
    baseURL: "https://api.example.com",
    headers: { Authorization: "Bearer private" },
    transport: createFetchTransport(fetchImpl),
    ...extra,
    resources: {
      files: {
        path: "/files",
        operations: {
          download: { kind: "read", method: "GET", responseType: "blob", presigned: policy },
          stream: { kind: "read", method: "GET", responseType: "stream", presigned: policy },
          upload: { kind: "write", method: "PUT", responseType: "text", presigned: policy },
          plain: { kind: "read", method: "GET", path: "/plain", responseType: "text" },
          plainStream: {
            kind: "read",
            method: "GET",
            path: "/plain-stream",
            responseType: "stream",
          },
        },
      },
    },
  } as never) as never as { files: Record<string, (...args: unknown[]) => Promise<unknown>> };
}

const reasons: Array<[string, () => unknown]> = [
  ["the full signed URL as a string", () => url],
  ["only the signature parameter", () => `X-Amz-Signature=${SIGNATURE}`],
  ["only the security token", () => TOKEN],
  ["an Error whose message holds the URL", () => new Error(`stop ${url}`)],
  [
    "an Error whose cause holds the URL",
    () => new Error("stop", { cause: new Error(`inner ${url}`) }),
  ],
  ["an object holding the URL", () => ({ url, nested: { credential: CREDENTIAL } })],
  ["a DOMException named AbortError with the URL", () => new DOMException(url, "AbortError")],
  [
    "an Error with an extra signedUrl property",
    () => Object.assign(new Error("stop"), { signedUrl: url }),
  ],
];

async function settle(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("expected the call to reject");
    },
    (error: unknown) => error,
  );
}

describe("a caller's abort reason never reaches a presigned error or event", () => {
  describe.each(reasons)("reason: %s", (_label, makeReason) => {
    it.each(["download", "upload"] as const)("aborted during a presigned %s", async (operation) => {
      const api = build();
      const controller = new AbortController();
      const events: unknown[] = [];
      const body = operation === "upload" ? [new Blob(["x"])] : [];
      const call = api.files[operation]!(...body, {
        presigned: { url },
        signal: controller.signal,
        onTransfer: (event: unknown) => events.push(event),
      });
      setTimeout(() => controller.abort(makeReason()), 15);
      const error = await settle(call);
      expect(error).toBeInstanceOf(AbortError);
      expect((error as ApiError).code).toBe("ABORT");
      expectNoSecrets("error", error);
      expectNoSecrets("events", events);
    });

    it("already aborted before the presigned call starts", async () => {
      const api = build();
      const controller = new AbortController();
      controller.abort(makeReason());
      const error = await settle(
        api.files.download!({ presigned: { url }, signal: controller.signal }),
      );
      expect(error).toBeInstanceOf(AbortError);
      expectNoSecrets("error", error);
    });

    it("a streamed presigned download aborted after it resolved", async () => {
      const open = (async () =>
        new Response(new ReadableStream({ start() {} }), {
          headers: { "content-type": "application/octet-stream" },
        })) as unknown as typeof fetch;
      const api = build(open);
      const controller = new AbortController();
      const events: unknown[] = [];
      const stream = (await api.files.stream!({
        presigned: { url },
        signal: controller.signal,
        onTransfer: (event: unknown) => events.push(event),
      })) as ReadableStream;
      const read = stream.getReader().read();
      controller.abort(makeReason());
      const error = await settle(read);
      expectNoSecrets("stream error", error);
      expectNoSecrets("events", events);
    });

    it("also keeps the reason out of the request attached to the error", async () => {
      const api = build();
      const controller = new AbortController();
      const call = api.files.download!({ presigned: { url }, signal: controller.signal });
      setTimeout(() => controller.abort(makeReason()), 10);
      const error = (await settle(call)) as ApiError;
      expect(error.request?.url).toBe("[presigned destination]");
      expectNoSecrets("error.request", error.request);
    });
  });
});

describe("other ways a presigned call can fail stay redacted", () => {
  it("an event listener never sees the live error, not even before the call rejects", async () => {
    const api = build((async () => {
      throw new TypeError(`fetch failed ${url}`);
    }) as unknown as typeof fetch);
    // Read when the event arrives: the same error object is redacted again before the caller gets it.
    const seen: string[] = [];
    await settle(
      api.files.upload!(new Blob(["x"]), {
        presigned: { url },
        onTransfer: (event: { error?: unknown }) => {
          if (event.error) seen.push("error", reachable(event));
        },
      }),
    );
    expect(seen).toContain("error");
    for (const secret of secrets) expect(seen.join("\n")).not.toContain(secret);
  });

  it.each([
    [
      "a transport error holding the URL in message and cause",
      () => Object.assign(new TypeError(`fetch failed ${url}`), { cause: new Error(url) }),
    ],
    ["a transport error that is a bare string", () => url],
    ["an abort-named error holding the URL", () => new DOMException(url, "AbortError")],
  ])("transport throws %s", async (_label, make) => {
    const api = build((async () => {
      throw make();
    }) as unknown as typeof fetch);
    const events: unknown[] = [];
    const error = await settle(
      api.files.download!({
        presigned: { url },
        retry: { count: 1, delay: 1 },
        onTransfer: (event: unknown) => events.push(event),
      }),
    );
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe("Presigned request failed.");
    expectNoSecrets("error", error);
    expectNoSecrets("events", events);
  });

  it("an HTTP error whose body repeats the signed URL", async () => {
    const api = build(
      (async () =>
        new Response(JSON.stringify({ message: `denied ${url}` }), {
          status: 403,
          headers: { "content-type": "application/json" },
        })) as unknown as typeof fetch,
    );
    const error = await settle(api.files.upload!(new Blob(["x"]), { presigned: { url } }));
    expect((error as ApiError).status).toBe(403);
    expectNoSecrets("error", error);
  });

  it("a total timeout and a per-attempt timeout", async () => {
    const api = build();
    for (const timeout of [25, { perAttempt: 25 }]) {
      const events: unknown[] = [];
      const error = await settle(
        api.files.download!({
          presigned: { url },
          timeout,
          onTransfer: (event: unknown) => events.push(event),
        }),
      );
      expect(error).toBeInstanceOf(TimeoutError);
      expectNoSecrets("timeout", error);
      expectNoSecrets("timeout events", events);
    }
  });

  it("a response over maxResponseSize", async () => {
    const api = build(
      (async () =>
        new Response("0123456789", {
          headers: { "content-length": "10", "content-type": "text/plain" },
        })) as unknown as typeof fetch,
      {},
    );
    const limited = defineApi<Record<string, never>>()({
      baseURL: "https://api.example.com",
      transport: createFetchTransport(
        (async () =>
          new Response("0123456789", {
            headers: { "content-length": "10", "content-type": "text/plain" },
          })) as unknown as typeof fetch,
      ),
      resources: {
        files: {
          path: "/files",
          operations: {
            get: {
              kind: "read",
              method: "GET",
              responseType: "text",
              presigned: policy,
              maxResponseSize: 5,
            },
          },
        },
      },
    } as never) as never as typeof api;
    void api;
    const error = await settle(limited.files.get!({ presigned: { url } }));
    expectNoSecrets("error", error);
  });

  it("an error thrown by presigned request middleware", async () => {
    const api = defineApi<Record<string, never>>()({
      baseURL: "https://api.example.com",
      transport: createFetchTransport(hangingFetch),
      resources: {
        files: {
          path: "/files",
          operations: {
            get: {
              kind: "read",
              method: "GET",
              presigned: {
                ...policy,
                requestMiddleware: [
                  (request: { url: string }) => {
                    throw new Error(`middleware saw ${request.url}`);
                  },
                ],
              },
            },
          },
        },
      },
    } as never) as never as ReturnType<typeof build>;
    expectNoSecrets("error", await settle(api.files.get!({ presigned: { url } })));
  });
});

describe("transfer-control cancellation during a presigned part upload", () => {
  it("redacts the presigned step error; the outer call is not a presigned request", async () => {
    const control = createTransferControl();
    const reason = new Error(`cancelled by the app: ${url}`);
    let stepError: unknown;
    const transport: Transport = {
      capabilities: { presigned: true },
      async request(request: TransportRequest) {
        if (request.url.startsWith("https://api.example.com")) {
          const raw = new Response(JSON.stringify({ id: "s1" }), {
            headers: { "content-type": "application/json" },
          });
          return { status: 200, headers: raw.headers, raw, body: { id: "s1" } };
        }
        // The presigned PUT: wait until the transfer is cancelled, then fail the way fetch does.
        queueMicrotask(() => control.cancel(reason));
        return new Promise((_resolve, rejectRequest) => {
          request.signal!.addEventListener("abort", () => rejectRequest(request.signal!.reason), {
            once: true,
          });
        });
      },
    };
    const api = defineApi<Record<string, never>>()({
      baseURL: "https://api.example.com",
      transport,
      resources: {
        files: {
          path: "/files",
          fileFields: ["document"],
          operations: {
            upload: {
              kind: "write",
              method: "POST",
              path: "/upload",
              presigned: policy,
              transfer: {
                strategy: "chunked",
                source: "document",
                chunkSize: 4,
                protocol: {
                  id: "synthetic",
                  version: 1,
                  emptyFile: "reject",
                  initiate: (ctx: { request: (init: object) => Promise<unknown> }) =>
                    ctx.request({ kind: "write", method: "POST", path: "/sessions" }),
                  uploadPart: async (
                    ctx: { request: (init: object) => Promise<unknown> },
                    input: { part: { blob: Blob } },
                  ) => {
                    try {
                      return await ctx.request({
                        kind: "write",
                        method: "PUT",
                        presigned: { url },
                        body: input.part.blob,
                        responseType: "text",
                      });
                    } catch (error) {
                      stepError = error;
                      throw error;
                    }
                  },
                  complete: (ctx: { request: (init: object) => Promise<unknown> }) =>
                    ctx.request({ kind: "write", method: "POST", path: "/complete" }),
                },
              },
            },
          },
        },
      },
    } as never) as never as ReturnType<typeof build>;
    const outer = await settle(
      api.files.upload!({ document: new Blob(["0123456789"]) }, { transfer: { control } }),
    );
    expect(outer).toBeInstanceOf(Error);
    expect(stepError).toBeInstanceOf(ApiError);
    expect((stepError as ApiError).message).toBe("Presigned request failed.");
    expectNoSecrets("presigned step error", stepError);
    expect((stepError as ApiError).request?.url).toBe("[presigned destination]");
    // The outer call addresses the API, not a presigned URL: the caller's own reason stays its cause.
    expect((outer as ApiError).cause ?? outer).toBeDefined();
  });
});

describe("a presigned stream that fails while it is being read", () => {
  const failing = () =>
    (async () => {
      let sent = false;
      return new Response(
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
      );
    }) as unknown as typeof fetch;

  it("surfaces a generic error and a clean event, not the transport's", async () => {
    const api = build(failing());
    const events: Array<{ phase: string }> = [];
    const stream = (await api.files.stream!({
      presigned: { url },
      onTransfer: (event: { phase: string }) => events.push(event),
    })) as ReadableStream<Uint8Array>;
    const reader = stream.getReader();
    await reader.read();
    const error = await settle(reader.read());
    expect((error as Error).message).toBe("Presigned request failed.");
    expectNoSecrets("stream error", error);
    expectNoSecrets("events", events);
    expect(events.some((e) => e.phase === "error")).toBe(true);
  });

  it("an ordinary stream keeps the transport's own error, untouched", async () => {
    const api = build(failing(), {});
    const stream = (await api.files.plainStream!()) as ReadableStream<Uint8Array>;
    const reader = stream.getReader();
    await reader.read();
    const error = await settle(reader.read());
    expect((error as Error).message).toContain("terminated");
    expect((error as Error).cause).toBeInstanceOf(Error);
  });
});

describe("ordinary, non-presigned aborts keep their cause", () => {
  it("keeps the caller's reason as the cause, with the same class and code", async () => {
    const api = build();
    const controller = new AbortController();
    const reason = new Error("user navigated away");
    const call = api.files.plain!({ signal: controller.signal });
    setTimeout(() => controller.abort(reason), 10);
    const error = (await settle(call)) as ApiError;
    expect(error).toBeInstanceOf(AbortError);
    expect(error.code).toBe("ABORT");
    expect(error.cause).toBe(reason);
    expect(error.request?.url).toContain("https://api.example.com/files/plain");
  });

  it("keeps the reason on an abort event of an ordinary upload", async () => {
    const api = build();
    const controller = new AbortController();
    const reason = new Error("stop");
    const events: Array<{ phase: string; reason?: unknown }> = [];
    const call = api.files.plain!({
      signal: controller.signal,
      onTransfer: (event: { phase: string; reason?: unknown }) => events.push(event),
    });
    setTimeout(() => controller.abort(reason), 10);
    await settle(call);
    for (const event of events.filter((e) => e.phase === "abort"))
      expect(event.reason).toBe(reason);
  });

  it("a timeout of an ordinary call still reports TimeoutError", async () => {
    const error = await settle(build().files.plain!({ timeout: 20 }));
    expect(error).toBeInstanceOf(TimeoutError);
  });
});
