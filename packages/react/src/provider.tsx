"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { Fragment, useEffect, useRef, type ReactNode } from "react";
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
const sessions = new WeakMap<QueryClient, unknown>();

/** Clients no provider shows any more: a write or a callback of theirs may still run. Only a browser fills it. */
let left: readonly WeakRef<QueryClient>[] = [];
function stay(client: QueryClient): void {
  left = left.filter((ref) => ![client, undefined].includes(ref.deref()));
}
function leave(client: QueryClient): void {
  stay(client);
  left = [...left, new WeakRef(client)];
}

/**
 * Stop the work of an identity that ended: Core would repeat a request with the next identity's token.
 * Running requests are aborted, and so is a call that the old tree still makes. Mutations lose their
 * callbacks, which would write the old rows, and one that TanStack has yet to send (a retry, a write
 * queued offline) is refused.
 */
function endSession(client: QueryClient): void {
  stay(client);
  sessionEnd.get(client)?.abort();
  for (const mutation of client.getMutationCache().getAll())
    mutation.setOptions({
      mutationKey: mutation.options.mutationKey,
      mutationFn: () =>
        Promise.reject(new Error("The identity changed before this mutation was sent.")),
    });
  void client.cancelQueries();
}

/** End the clients that left under another identity. */
function endOthers(identity: unknown): void {
  for (const other of left.map((ref) => ref.deref()))
    if (other && !Object.is(sessions.get(other), identity)) endSession(other);
}

/**
 * Provides Apixa's cache to every Apixa hook below it. Optional: the hooks also work under
 * TanStack's own `QueryClientProvider`.
 */
export function ApixaProvider(props: ApixaProviderProps) {
  const { client, config, identity, children } = props;
  const owned = useRef<QueryClient | null>(null);
  const last = useRef<{ client: QueryClient; identity: unknown; generation: number }>(null);
  if (!client && owned.current === null) owned.current = new QueryClient(config);
  let resolved = client ?? (owned.current as QueryClient);
  let generation = last.current?.generation ?? 0;
  // Done while rendering, because an effect would run after the children showed the old data once.
  if ("identity" in props) {
    const previous = last.current;
    const changed = previous !== null && !Object.is(previous.identity, identity);
    if (changed) {
      generation++;
      endSession(previous.client);
    } else if (previous && previous.client !== resolved) leave(previous.client);
    if (changed || !previous) endOthers(identity);
    if (sessions.has(resolved) && !Object.is(sessions.get(resolved), identity)) {
      if (previous?.client !== resolved) endSession(resolved);
      resolved.clear();
      // Code that kept the old client (after an awaited mutation) then writes to a client nobody reads.
      if (!client) resolved = owned.current = new QueryClient(config);
    }
    sessions.set(resolved, identity);
    stay(resolved);
    if (sessionEnd.get(resolved)?.signal.aborted !== false)
      sessionEnd.set(resolved, new AbortController());
    last.current = { client: resolved, identity, generation };
  }
  // A write outlives the tree. It ends when the next provider shows somebody else.
  useEffect(() => {
    if (last.current) {
      stay(last.current.client);
      // A provider that this one replaced (another `key`) left after this one rendered.
      endOthers(last.current.identity);
    }
    return () => {
      if (last.current) leave(last.current.client);
    };
  }, []);
  return (
    <QueryClientProvider client={resolved}>
      <Fragment key={generation}>{children}</Fragment>
    </QueryClientProvider>
  );
}
