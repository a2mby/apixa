"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { Fragment, useRef, type ReactNode } from "react";
import { QueryClient, type QueryClientConfig } from "./query-client.js";
import { sessionEnd } from "./query-options.js";

export type ApixaProviderProps = {
  /** Use this client. When omitted, one is created once from `config` and kept for the lifetime of the provider. */
  client?: QueryClient;
  /** Options for the client Apixa creates. Ignored when `client` is supplied. */
  config?: QueryClientConfig;
  /**
   * Who the cached data belongs to: a user id, or a tenant id with it. When it changes, the cache is cleared,
   * running reads and writes are aborted, mutations lose their callbacks and the tree below is mounted again,
   * so nothing of the previous identity is shown. The first value keeps what was hydrated. Pass it from the first render.
   */
  identity?: string | number | null;
  children?: ReactNode;
};

/** The identity a client's cache was filled for. By client: a provider that mounts again must see it. */
const sessions = new WeakMap<QueryClient, { identity: unknown; generation: number }>();

/**
 * Empty a client for the next identity. Its running writes are aborted, so Core never repeats one with
 * the next identity's token. Its mutations lose their callbacks, which would write the previous
 * identity's rows, and one that TanStack has yet to send (a retry, a write queued offline) is refused.
 */
function endSession(client: QueryClient): void {
  sessionEnd.get(client)?.abort();
  for (const mutation of client.getMutationCache().getAll())
    mutation.setOptions({
      mutationKey: mutation.options.mutationKey,
      mutationFn: () =>
        Promise.reject(new Error("The identity changed before this mutation was sent.")),
    });
  client.clear();
}

/**
 * Provides Apixa's cache to every Apixa hook below it. Optional: the hooks also work under
 * TanStack's own `QueryClientProvider`.
 */
export function ApixaProvider(props: ApixaProviderProps) {
  const { client, config, identity, children } = props;
  const owned = useRef<QueryClient | null>(null);
  if (!client && owned.current === null) owned.current = new QueryClient(config);
  let resolved = client ?? (owned.current as QueryClient);
  let session = sessions.get(resolved);
  // Done while rendering, because an effect would run after the children showed the old data once.
  if ("identity" in props && (!session || !Object.is(session.identity, identity))) {
    if (session) {
      endSession(resolved);
      // Code that kept the old client (after an awaited mutation) then writes to a client nobody reads.
      if (!client) resolved = owned.current = new QueryClient(config);
    }
    session = { identity, generation: session ? session.generation + 1 : 0 };
    sessions.set(resolved, session);
    sessionEnd.set(resolved, new AbortController());
  }
  return (
    <QueryClientProvider client={resolved}>
      <Fragment key={session?.generation ?? 0}>{children}</Fragment>
    </QueryClientProvider>
  );
}
