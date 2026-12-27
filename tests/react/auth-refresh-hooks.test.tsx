// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { ReactNode } from "react";
import { defineApi, type Transport } from "apixa";
import { ApixaProvider, QueryClient, useResourceQuery } from "apixa/react";

afterEach(cleanup);

/** Accepts only the token `new`. */
function guarded() {
  const tokens: (string | null)[] = [];
  const transport: Transport = {
    request: async ({ headers }) => {
      const token = headers.get("authorization");
      tokens.push(token);
      const status = token === "Bearer new" ? 200 : 401;
      return { status, headers: new Headers(), body: [], raw: new Response() };
    },
  };
  return { tokens, transport };
}
const failures = async (users: object) => {
  const { result } = renderHook(
    () => useResourceQuery(users as { getAll: () => Promise<unknown[]> }, { queryKey: ["users"] }),
    {
      // TanStack's default: three retries in a browser, so Core gets `retry: false` (F-055).
      wrapper: ({ children }: { children: ReactNode }) => (
        <ApixaProvider client={new QueryClient()}>{children}</ApixaProvider>
      ),
    },
  );
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  return result.current.failureCount;
};

it("auth refreshes after a 401 inside one attempt of the hook", async () => {
  const { tokens, transport } = guarded();
  let token = "old";
  let refreshes = 0;
  const api = defineApi({
    baseURL: "https://api.test",
    transport,
    retry: 2,
    auth: {
      token: () => token,
      refresh: async () => {
        refreshes++;
        token = "new";
      },
    },
    resources: { users: { path: "/users" } },
  });
  expect(await failures(api.users)).toBe(0);
  expect([tokens, refreshes]).toEqual([["Bearer old", "Bearer new"], 1]);
});

it("so does retry() in a hook of the client", async () => {
  const { tokens, transport } = guarded();
  let token = "old";
  const api = defineApi({
    baseURL: "https://api.test",
    transport,
    middleware: {
      onAttempt: [
        ({ request }) => {
          request.headers.set("authorization", `Bearer ${token}`);
        },
      ],
      onAttemptResponse: [
        ({ response, retry }) => {
          if (response.status !== 401 || token === "new") return;
          token = "new";
          retry();
        },
      ],
    },
    resources: { users: { path: "/users" } },
  });
  expect(await failures(api.users)).toBe(0);
  expect(tokens).toEqual(["Bearer old", "Bearer new"]);
});
