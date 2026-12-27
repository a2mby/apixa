/** @vitest-environment jsdom */
import { AbortError, MockError, createFetchTransport, defineApi } from "@apixa/core";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createResourceQueryOptions, dehydrate } from "../../packages/react/src/advanced.js";
import { QueryClient } from "../../packages/react/src/query-client.js";
import { useResourceMutation } from "../../packages/react/src/use-resource-mutation.js";
import { useResourceQuery } from "../../packages/react/src/use-resource-query.js";
import { bytesOf } from "../helpers/framework-files.js";
import { wrap } from "../helpers/query.js";
import { reachable } from "../helpers/secrets.js";

/**
 * Scenario E: a presigned upload and download through TanStack, end to end. Signed URLs are
 * synthetic. Abort redaction at every TanStack state is covered in `presigned-cache-redaction`;
 * this file checks the successful workflow and how it meets the cache, SSR and mocking.
 */

afterEach(cleanup);

const SIGNATURE = "SYNTHETIC-SIGNATURE-e2e0f1a9";
const putUrl = `https://storage.example.com/up/key?X-Amz-Signature=${SIGNATURE}`;
const getUrl = `https://storage.example.com/down/key?X-Amz-Signature=${SIGNATURE}`;
const policy = { origins: ["https://storage.example.com"] };

type Sent = { url: string; method: string; authorization: string | null; body: unknown };

function makeLive() {
  const sent: Sent[] = [];
  const stored: { bytes?: string } = {};
  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    sent.push({
      url: String(input),
      method: init?.method ?? "GET",
      authorization: headers.get("authorization"),
      body: init?.body,
    });
    if (init?.method === "PUT") {
      stored.bytes = await new Response(init.body as BodyInit).text();
      return new Response(null, { status: 200 });
    }
    if (String(input).startsWith("https://storage.example.com/down")) {
      const response = new Response(stored.bytes ?? "", {
        headers: { "content-type": "application/octet-stream" },
      });
      // As in a browser, `blob()` yields the page's own Blob. Under jsdom on some Node versions
      // Node's Response returns a Node Blob, which jsdom's Blob/FileReader do not recognize.
      const bytes = stored.bytes ?? "";
      response.blob = async () => new Blob([bytes], { type: "application/octet-stream" });
      return response;
    }
    return Response.json([{ id: 1, name: "report.pdf" }]);
  }) as unknown as typeof fetch;
  const api = defineApi<{ files: { id: number; name: string } }>()({
    baseURL: "https://api.example.com",
    headers: { Authorization: "Bearer app-token" },
    transport: createFetchTransport(fetchImpl),
    resources: {
      files: {
        path: "/files",
        operations: {
          upload: { kind: "write", method: "PUT", path: "/u", presigned: policy },
          download: {
            kind: "read",
            method: "GET",
            path: "/d",
            responseType: "blob",
            presigned: policy,
          },
        },
      },
    },
  });
  return { api, sent, stored };
}

describe("Scenario E: presigned upload and download through TanStack", () => {
  it("uploads, invalidates, downloads under a non-secret key, and keeps binaries out of SSR state", async () => {
    const { api, sent, stored } = makeLive();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () => ({
        list: useResourceQuery(api.files, { queryKey: ["files"] }),
        files: useResourceMutation(api.files, { queryKey: ["files"] }),
        download: useResourceQuery(api.files, {
          queryKey: ["files"],
          operation: "download",
          args: [{ presigned: { url: getUrl } }],
          keyParts: ["download", "report.pdf"],
          enabled: Boolean(stored.bytes),
        }),
      }),
      { wrapper: wrap(client) },
    );
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));

    // 1. Upload to the signed destination: no app credentials, and the resource list is refreshed.
    await act(async () => {
      // Raw bytes as the whole body (jsdom's Blob cannot be read by Node's fetch; see the guide).
      await result.current.files.upload(new TextEncoder().encode("pdf-bytes"), {
        presigned: { url: putUrl },
      });
    });
    const put = sent.find((s) => s.method === "PUT")!;
    expect(put.url).toBe(putUrl);
    expect(put.authorization).toBeNull();
    expect(stored.bytes).toBe("pdf-bytes");
    await waitFor(() => expect(sent.filter((s) => s.url.endsWith("/files"))).toHaveLength(2));

    // 2. Download it through a query whose identity is the caller's keyParts, never the URL.
    const options = createResourceQueryOptions(api.files, {
      queryKey: ["files"],
      operation: "download",
      args: [{ presigned: { url: getUrl } }],
      keyParts: ["download", "report.pdf"],
    });
    const blob = await client.fetchQuery(options);
    expect(new TextDecoder().decode(await bytesOf(blob))).toBe("pdf-bytes");
    expect(sent.find((s) => s.url === getUrl)!.authorization).toBeNull();
    for (const query of client.getQueryCache().getAll()) {
      expect(JSON.stringify(query.queryKey)).not.toContain(SIGNATURE);
    }

    // 5. SSR: the Blob is left out of the dehydrated state; the list is kept, with no signature.
    const state = dehydrate(client);
    expect(state.queries.map((q) => q.queryKey)).toEqual([["files", "files:/files", "list"]]);
    expect(JSON.stringify(state)).not.toContain(SIGNATURE);
  });

  it("a signed URL copied into keyParts is refused before any request", () => {
    const { api, sent } = makeLive();
    expect(() =>
      createResourceQueryOptions(api.files, {
        queryKey: ["files"],
        operation: "download",
        args: [{ presigned: { url: getUrl } }],
        keyParts: ["download", getUrl],
      }),
    ).toThrow(/without signed URLs/);
    expect(sent).toHaveLength(0);
  });

  it("3-4. cancelling a presigned upload rejects with a redacted AbortError in the mutation state", async () => {
    const hanging = createFetchTransport(
      ((_input: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason), {
            once: true,
          });
        })) as unknown as typeof fetch,
    );
    const api = defineApi<Record<string, never>>()({
      baseURL: "https://api.example.com",
      transport: hanging,
      resources: {
        files: {
          path: "/files",
          operations: { upload: { kind: "write", method: "PUT", path: "/u", presigned: policy } },
        },
      },
    });
    const client = new QueryClient();
    const { result } = renderHook(() => useResourceMutation(api.files, { queryKey: ["files"] }), {
      wrapper: wrap(client),
    });
    const controller = new AbortController();
    let failure: unknown;
    await act(async () => {
      const call = result.current
        .upload(new Blob(["x"]), { presigned: { url: putUrl }, signal: controller.signal })
        .catch((e: unknown) => (failure = e));
      controller.abort(new Error(`user cancelled ${putUrl}`));
      await call;
    });
    expect(failure).toBeInstanceOf(AbortError);
    expect(reachable(failure)).not.toContain(SIGNATURE);
    const mutation = client.getMutationCache().getAll()[0]!;
    expect(mutation.state.status).toBe("error");
    expect(reachable(mutation.state.error)).not.toContain(SIGNATURE);
  });

  it("6. on a mocked resource the hook surfaces the specific MOCK_UNSUPPORTED explanation", async () => {
    const api = defineApi<{ files: { id: number } }>()({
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
          },
        },
      },
    });
    const { result } = renderHook(
      () =>
        useResourceQuery(api.files, {
          queryKey: ["files"],
          operation: "download",
          args: [{ presigned: { url: getUrl } }],
          keyParts: ["download", "1"],
        }),
      { wrapper: wrap(new QueryClient({ defaultOptions: { queries: { retry: false } } })) },
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    const error = result.current.error;
    expect(error).toBeInstanceOf(MockError);
    expect((error as MockError).code).toBe("MOCK_UNSUPPORTED");
    expect((error as Error).message).toContain(
      "cannot send a presigned request on a mocked resource",
    );
    const visible = [
      (error as Error).message,
      (error as Error).stack,
      String(error),
      String((error as Error).cause),
      (error as MockError).request?.url,
      JSON.stringify(error, ["name", "code", "message", "status", "data"]),
    ].join("\n");
    expect(visible).not.toContain(SIGNATURE);
  });
});
