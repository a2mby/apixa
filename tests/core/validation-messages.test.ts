import { ValidationError, defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";
import {
  bytes,
  chunkedResponse,
  drain,
  transferClient,
  type StubFetch,
} from "../helpers/transfer.js";
import { file, rejection } from "../helpers/validation.js";

/**
 * FILE-011. A response-limit failure says what happened to the response; a request-file failure
 * keeps its message. Both are the same `ValidationError` with the same code and `violations`.
 * Violation paths are the keys as sent (after request key transforms): this suite pins that
 * convention for declared fields, aliases, nesting and bulk records.
 */

const limited = (max: number, fetchImpl: StubFetch, extra: Record<string, unknown> = {}) =>
  transferClient(fetchImpl, { operation: { maxResponseSize: max, ...extra } });
const parts = [bytes(4, 1), bytes(3, 2), bytes(5, 3)]; // 12 bytes

describe("a response over maxResponseSize says so", () => {
  it("counted while reading: names the limit and what was seen, not 'File validation'", async () => {
    const stub: StubFetch = async () => chunkedResponse(parts);
    const error = (await limited(10, stub)
      .docs.download({ params: { id: "1" } })
      .catch((e) => e)) as ValidationError;
    expect(error).toBeInstanceOf(ValidationError);
    expect(error.name).toBe("ValidationError");
    expect(error.code).toBe("RESPONSE_TOO_LARGE");
    expect(error.retryable).toBe(false);
    expect(error.message).toBe(
      "Response validation failed: the body is larger than maxResponseSize (10 bytes, at least 12 bytes)",
    );
    expect(error.message).not.toMatch(/file/i);
    expect(error.violations).toEqual([
      { code: "RESPONSE_TOO_LARGE", path: "$", limit: 10, actual: 12 },
    ]);
  });

  it("rejected early from Content-Length: the same wording, the declared size", async () => {
    const stub: StubFetch = async () =>
      new Response(new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(bytes(1)) }), {
        headers: { "content-type": "application/octet-stream", "content-length": "5000" },
      });
    const error = (await limited(100, stub)
      .docs.download({ params: { id: "1" } })
      .catch((e) => e)) as ValidationError;
    expect(error.message).toBe(
      "Response validation failed: the body is larger than maxResponseSize (100 bytes, at least 5000 bytes)",
    );
    expect(error.violations[0]).toMatchObject({
      code: "RESPONSE_TOO_LARGE",
      limit: 100,
      actual: 5000,
    });
  });

  it("a streamed response over the limit ends the stream with the same error", async () => {
    const stub: StubFetch = async () => chunkedResponse(parts);
    const stream = (await limited(10, stub).docs.feed()) as ReadableStream<Uint8Array>;
    const error = (await drain(stream).catch((e: unknown) => e)) as ValidationError;
    expect(error).toBeInstanceOf(ValidationError);
    expect(error.message).toContain(
      "Response validation failed: the body is larger than maxResponseSize (10 bytes",
    );
    expect(error.violations[0]).toMatchObject({ code: "RESPONSE_TOO_LARGE" });
  });

  it("is still never retried", async () => {
    let calls = 0;
    const stub: StubFetch = async () => {
      calls++;
      return chunkedResponse(parts);
    };
    const error = await limited(10, stub, { retry: { count: 3, delay: 1 } })
      .docs.download({ params: { id: "1" } })
      .catch((e) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect(calls).toBe(1);
  });

  it("a disallowed Content-Type says so, with the same class and code", async () => {
    const stub: StubFetch = async () =>
      new Response("x", { headers: { "content-type": "text/html" } });
    const error = (await limited(1000, stub, { responseAccept: ["application/pdf"] })
      .docs.download({ params: { id: "1" } })
      .catch((e) => e)) as ValidationError;
    expect(error).toBeInstanceOf(ValidationError);
    expect(error.message).toBe(
      "Response validation failed: the Content-Type is not accepted by responseAccept",
    );
    expect(error.violations[0]).toMatchObject({
      code: "RESPONSE_TYPE_NOT_ALLOWED",
      rule: "accept",
    });
  });

  it("a mocked text response over the limit reads the same", async () => {
    const api = defineApi<{ docs: { id: number } }>()({
      baseURL: "https://api.example.com",
      resources: {
        docs: {
          path: "/docs",
          mock: [{ id: 1 }],
          operations: {
            readme: {
              kind: "read",
              method: "GET",
              path: "/readme",
              responseType: "text",
              maxResponseSize: 10,
              mock: () => "x".repeat(50),
            },
          },
        },
      },
    } as never) as never as { docs: { readme(): Promise<unknown> } };
    const error = (await api.docs.readme().catch((e: unknown) => e)) as ValidationError;
    expect(error).toBeInstanceOf(ValidationError);
    expect(error.message).toMatch(
      /^Response validation failed: the body is larger than maxResponseSize \(10 bytes/,
    );
    expect(error.violations[0]).toMatchObject({ code: "RESPONSE_TOO_LARGE" });
  });
});

describe("request file violations keep their message", () => {
  const make = (resource: Record<string, unknown>) => {
    const api = defineApi<{ pets: { id: number } }>()({
      baseURL: "https://api.example.com",
      transport: createFakeTransport(() => ({ body: [] })),
      resources: { pets: { path: "/pets", ...resource } },
    } as never) as never as { pets: Record<string, (...args: unknown[]) => Promise<unknown>> };
    return api;
  };

  it("file rules still read 'File validation failed'", async () => {
    const api = make({ fileFields: { photo: { maxSize: 4 } } });
    const error = (await rejection(api.pets.create!({ photo: file(9) }))) as ValidationError;
    expect(error.message).toBe("File validation failed (1 violation): FILE_TOO_LARGE at $.photo");
  });

  it("request-wide limits too (total, count and raw body size)", async () => {
    const api = make({
      fileFields: { photo: {}, docs: {} },
      fileLimits: { maxTotalSize: 5, maxFiles: 1 },
    });
    const error = (await rejection(
      api.pets.create!({ photo: file(4), docs: [file(4)] }),
    )) as ValidationError;
    expect(error.message).toMatch(/^File validation failed \(2 violations\): /);
    expect(error.violations.map((v) => v.code)).toEqual(["TOO_MANY_FILES", "TOTAL_TOO_LARGE"]);
  });
});

describe("violation paths are the keys as sent", () => {
  const transforms = { transforms: { request: { keys: "snake_case" } } };
  const make = (resource: Record<string, unknown>) =>
    defineApi<{ pets: { id: number } }>()({
      baseURL: "https://api.example.com",
      transport: createFakeTransport(() => ({ body: [] })),
      ...transforms,
      resources: { pets: { path: "/pets", ...resource } },
    } as never) as never as { pets: Record<string, (...args: unknown[]) => Promise<unknown>> };
  const paths = (error: unknown) => (error as ValidationError).violations.map((v) => v.path);

  it("a declared field is reported under its wire name after a key transform", async () => {
    const api = make({ fileFields: { profilePhoto: { maxSize: 4 } } });
    expect(paths(await rejection(api.pets.create!({ profilePhoto: file(9) })))).toEqual([
      "$.profile_photo",
    ]);
  });

  it("an alias renames the part, not the path", async () => {
    const api = make({ fileFields: { profilePhoto: { name: "PhotoPart", maxSize: 4, max: 1 } } });
    expect(paths(await rejection(api.pets.create!({ profilePhoto: [file(9), file(1)] })))).toEqual([
      "$.profile_photo[0]",
      "$.profile_photo",
    ]);
  });

  it("bulk records keep their index in front of the wire name", async () => {
    const api = make({ fileFields: { extraDocs: { max: 1 } } });
    expect(
      paths(
        await rejection(
          api.pets.createMany!([{ extraDocs: [file(1)] }, { extraDocs: [file(1), file(1)] }]),
        ),
      ),
    ).toEqual(["$[1].extra_docs"]);
  });

  it("keys below a declared field are shown as sent too", async () => {
    const api = make({ fileFields: { galleryItems: { max: 5 } }, fileLimits: { maxFiles: 1 } });
    expect(
      paths(
        await rejection(
          api.pets.create!({ galleryItems: [{ photoUrl: file(1) }, { photoUrl: file(1) }] }),
        ),
      ),
    ).toEqual(["$"]);
  });

  it("without a key transform, wire and declared names are the same", async () => {
    const plain = defineApi<{ pets: { id: number } }>()({
      baseURL: "https://api.example.com",
      transport: createFakeTransport(() => ({ body: [] })),
      resources: { pets: { path: "/pets", fileFields: { profilePhoto: { maxSize: 4 } } } },
    } as never) as never as { pets: Record<string, (...args: unknown[]) => Promise<unknown>> };
    expect(paths(await rejection(plain.pets.create!({ profilePhoto: file(9) })))).toEqual([
      "$.profilePhoto",
    ]);
  });
});
