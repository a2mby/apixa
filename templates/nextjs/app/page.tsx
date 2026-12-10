import { ApixaHydrationBoundary } from "apixa/react";
import { QueryClient, dehydrate, prefetchResourceQuery } from "apixa/react/advanced";
import { api } from "../lib/api";
import { Todos } from "./todos";

export const dynamic = "force-dynamic";

// Server Component: prefetch on the server with a fresh client per request, then hydrate.
export default async function Page() {
  const client = new QueryClient();
  await prefetchResourceQuery(client, api.todos, { queryKey: ["todos"] });

  return (
    <ApixaHydrationBoundary state={dehydrate(client)}>
      <main>
        <h1>Todos</h1>
        <Todos />
      </main>
    </ApixaHydrationBoundary>
  );
}
