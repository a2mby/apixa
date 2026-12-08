/** @vitest-environment jsdom */
import { AbortError, createFetchTransport, defineApi } from "@apixa/core";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createResourceQueryOptions } from "../../packages/react/src/advanced.js";
import { useResourceMutation } from "../../packages/react/src/use-resource-mutation.js";
import { useResourceQuery } from "../../packages/react/src/use-resource-query.js";
import { newClient, wrap } from "../helpers/query.js";
import { reachable } from "../helpers/secrets.js";

/**
 * INT-003 at the TanStack level: Core redacts a presigned call's errors (#147). The error then sits
 * in TanStack state (`mutation.state.error`, `query.state.error`, `failureReason`) where devtools,
 * loggers and error boundaries read it, so that state must hold no signed URL either. Synthetic
 * values only.
 */

const SIGNATURE = "SYNTHETIC-SIGNATURE-c0ffee42";
const TOKEN = "SYNTHETIC-TOKEN-9d8e7f";
const url = `https://storage.example.com/key?X-Amz-Signature=${SIGNATURE}&X-Amz-Security-Token=${TOKEN}`;
const secrets = [url, SIGNATURE, TOKEN];
const policy = { origins: ["https://storage.example.com"] };

function expectNoSecrets(label: string, value: unknown) {
  const text = reachable(value);
  for (const secret of secrets) expect(text, `${label}: ${secret}`).not.toContain(secret);
}

/** A `fetch` that never answers and, like the real one, rejects with the signal's reason. */
const hanging = createFetchTransport(
  ((_input: unknown, init?: RequestInit) =>
    new Promise((_resolve, reject) => {
      const signal = init!.signal!;
      if (signal.aborted) return reject(signal.reason);
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    })) as unknown as typeof fetch,
);

const api = defineApi<Record<string, never>>()({
  baseURL: "https://api.example.com",
  headers: { Authorization: "Bearer private" },
  transport: hanging,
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
        plain: { kind: "read", method: "GET", path: "/plain", responseType: "text" },
      },
    },
  },
} as never) as never as Record<string, Record<string, (...args: unknown[]) => Promise<unknown>>>;

const reasons: Array<[string, () => unknown]> = [
  ["an Error naming the URL", () => new Error(`cancelled ${url}`)],
  ["the URL as a string", () => url],
  ["an object holding the URL", () => ({ url, nested: { token: TOKEN } })],
];

describe.each(reasons)("presigned abort with %s", (_label, makeReason) => {
  it("mutation: the thrown error and the mutation cache hold no signed URL", async () => {
    const client = newClient();
    const { result } = renderHook(
      () =>
        useResourceMutation(api.files as never, { queryKey: ["files"] }) as never as {
          upload: (...args: unknown[]) => Promise<unknown>;
        },
      { wrapper: wrap(client) },
    );
    const controller = new AbortController();
    let thrown: unknown;
    await act(async () => {
      const call = result.current
        .upload(new Blob(["x"]), { presigned: { url }, signal: controller.signal })
        .catch((error: unknown) => (thrown = error));
      controller.abort(makeReason());
      await call;
    });
    expect(thrown).toBeInstanceOf(AbortError);
    expectNoSecrets("thrown", thrown);
    const mutations = client.getMutationCache().getAll();
    expect(mutations).toHaveLength(1);
    expect(mutations[0]!.state.status).toBe("error");
    expectNoSecrets("mutation.state.error", mutations[0]!.state.error);
    expectNoSecrets("mutation.state.failureReason", mutations[0]!.state.failureReason);
  });

  it("query: the thrown error and the query cache hold no signed URL", async () => {
    const client = newClient();
    const controller = new AbortController();
    const options = createResourceQueryOptions(
      api.files as never,
      {
        queryKey: ["files"],
        operation: "download",
        args: [{ presigned: { url }, signal: controller.signal }],
        keyParts: ["download", "file-1"],
      } as never,
    );
    const call = client.fetchQuery(options).catch((error: unknown) => error);
    controller.abort(makeReason());
    const thrown = await call;
    expect(thrown).toBeInstanceOf(AbortError);
    expectNoSecrets("thrown", thrown);
    const query = client.getQueryCache().find({ queryKey: options.queryKey, exact: true })!;
    expect(query.state.status).toBe("error");
    expectNoSecrets("query.state.error", query.state.error);
    expectNoSecrets("query.state.fetchFailureReason", query.state.fetchFailureReason);
    expectNoSecrets("queryKey", query.queryKey);
  });
});

describe("presigned failure observed through a hook", () => {
  it("useResourceQuery exposes a redacted error to the component", async () => {
    const client = newClient();
    const controller = new AbortController();
    const { result } = renderHook(
      () =>
        useResourceQuery(
          api.files as never,
          {
            queryKey: ["files"],
            operation: "download",
            args: [{ presigned: { url }, signal: controller.signal }],
            keyParts: ["download", "file-1"],
          } as never,
        ) as never as { error: unknown; isError: boolean },
      { wrapper: wrap(client) },
    );
    controller.abort(new Error(`cancelled ${url}`));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expectNoSecrets("hook error", result.current.error);
  });
});

describe("ordinary calls through TanStack keep the caller's abort reason", () => {
  it("a non-presigned query error still has the reason as its cause", async () => {
    const client = newClient();
    const controller = new AbortController();
    const reason = new Error("user left the page");
    const options = createResourceQueryOptions(
      api.files as never,
      {
        queryKey: ["files"],
        operation: "plain",
        args: [{ signal: controller.signal }],
      } as never,
    );
    const call = client.fetchQuery(options).catch((error: unknown) => error);
    controller.abort(reason);
    const thrown = (await call) as AbortError;
    expect(thrown).toBeInstanceOf(AbortError);
    expect(thrown.cause).toBe(reason);
    const query = client.getQueryCache().find({ queryKey: options.queryKey, exact: true })!;
    expect((query.state.error as AbortError).cause).toBe(reason);
  });
});
