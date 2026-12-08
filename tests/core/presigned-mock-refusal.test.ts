import { MockError, defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { reachable } from "../helpers/secrets.js";

/**
 * INT-005: a presigned call on a mocked resource is refused before any request exists. The refusal
 * names only the resource and the operation, so it keeps its explanation through the presigned
 * redaction, while the signed URL stays out of every representation. Synthetic values only.
 */

const SIGNATURE = "SYNTHETIC-SIGNATURE-a11ce000";
const url = `https://storage.example.com/key?X-Amz-Signature=${SIGNATURE}`;
function build(requestMiddleware?: (request: unknown) => void) {
  const policy = requestMiddleware
    ? { origins: ["https://storage.example.com"], requestMiddleware: [requestMiddleware] }
    : { origins: ["https://storage.example.com"] };
  return defineApi({
    baseURL: "https://api.example.com",
    resources: {
      files: {
        path: "/files",
        mock: [{ id: 1 }],
        operations: {
          download: {
            kind: "read",
            method: "GET",
            path: "/d",
            responseType: "blob",
            presigned: policy,
            mock: () => new Blob(["x"]),
          },
          custom: {
            kind: "read",
            presigned: policy,
            run: (ctx: { request: (init: object) => Promise<unknown> }) =>
              ctx.request({ responseType: "blob", presigned: { url } }),
          },
        },
      },
    },
  } as never) as never as { files: Record<string, (...args: unknown[]) => Promise<unknown>> };
}

const expectRefusal = (error: unknown, operation: string) => {
  expect(error).toBeInstanceOf(MockError);
  expect((error as MockError).code).toBe("MOCK_UNSUPPORTED");
  expect((error as Error).message).toContain(
    `files.${operation} cannot send a presigned request on a mocked resource`,
  );
  expect((error as Error).cause).toBeUndefined();
  const text = reachable(error);
  expect(text).not.toContain(SIGNATURE);
  expect(text).not.toContain(url);
};

describe("INT-005: a presigned call on a mocked resource explains itself", () => {
  it("declarative operation", async () => {
    const error = await build().files.download!({ presigned: { url } }).catch((e: unknown) => e);
    expectRefusal(error, "download");
  });

  it("function operation through ctx.request", async () => {
    const error = await build().files.custom!().catch((e: unknown) => e);
    expectRefusal(error, "custom");
  });

  it("any other MockError raised during a presigned call (presigned middleware) is still redacted", async () => {
    const api = build(() => {
      throw new MockError("MOCK_INVALID_INPUT", `middleware saw ${url}`);
    });
    const error = await api.files.download!({ presigned: { url } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MockError);
    expect((error as Error).message).toBe("Presigned request failed.");
    expect(reachable(error)).not.toContain(SIGNATURE);
  });
});
