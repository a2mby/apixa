# Use Apixa in React

Status: **implemented** for React 18 or 19 with TanStack Query v5 (`>=5.90.1`). Vue and Angular subpaths are planned only.

Install peers with the library, then import hooks from `apixa/react`:

```sh
npm install apixa @tanstack/react-query
```

```tsx
import { useResourceQuery } from "apixa/react";
import { api } from "./api";

export function Users() {
  const users = useResourceQuery(api.users, { queryKey: ["users"] });
  if (users.isPending) return null;
  return (
    <ul>
      {users.data?.map((user) => (
        <li key={user.id}>{user.name}</li>
      ))}
    </ul>
  );
}
```

Wrap the tree in `ApixaProvider`, or keep TanStack's `QueryClientProvider`. The hooks share that one cache. `useResourceMutation` covers writes. `useResource` is the combined facade. Infinite pagination is a mode of `useResourceQuery`, not a second hook.

Server prefetch uses a new `QueryClient` per request from `apixa/react/advanced`: `prefetchResourceQuery`, then `dehydrate`, then `ApixaHydrationBoundary` from `apixa/react`.

## When the user changes

Pass the user or tenant id as `identity`. When it changes, the cache is cleared, running reads are cancelled and the tree below is mounted again. Without it, the next user on the same page can see the rows of the previous one.

```tsx
import { ApixaProvider } from "apixa/react";
import type { ReactNode } from "react";

export function Providers({ userId, children }: { userId: string | null; children: ReactNode }) {
  return <ApixaProvider identity={userId}>{children}</ApixaProvider>;
}
```

Give the id on the first render. A later change from `null` to an id clears hydrated data too. Local component state below the provider is lost on a change. Requests of the old user that still run through the hooks are aborted, because a retry would carry the new user's token. The server may still have processed a write. Their callbacks do not run, and a write queued offline is not sent any more, so finish what must be saved before you change the identity. A call you make yourself, such as `await api.posts.create()`, is not tied to the provider, and `useMutation()` with hand-built mutation options belongs to whoever is signed in when it is called.

With your own `client`, that client is cleared but stays in use, and your own code can still write old data to it after an `await`. Let the provider create the client to rule that out, or pass a new `client` together with the new `identity`.

## Personal data

`sensitive: true` keeps the arguments out of the query key and the result out of `dehydrate()`:

```ts
import { defineApi } from "apixa";
import { useResourceQuery } from "apixa/react";

const api = defineApi<{ patients: { id: string; name: string } }>()({
  baseURL: "https://api.example.com",
  resources: { patients: { path: "/patients" } },
});

export const usePatient = (recordNumber: string) =>
  useResourceQuery(api.patients, {
    queryKey: ["patients"],
    operation: "getById",
    args: [recordNumber],
    sensitive: true,
  });
```

The key shows an opaque value that is different in every tab, so the browser fetches the entry itself. `queryKey` and `scope` are used as given. The data still is in memory. Only `dehydrate` from `apixa/react/advanced` leaves the entry out: TanStack's own `dehydrate`, and a persister that uses it, do not know the option.

## Nested resources, server errors and reads by POST

- A list under a parent takes `params` beside `query`: `useResourceQuery(api.comments, { queryKey: ["comments"], params: { postId }, query: { page: 1 } })`. In infinite mode use `infinite.args`.
- `prefetchResourceQuery(client, api.posts, options, { throwOnError: true })` rejects when the read fails, so a Server Component can call `notFound()`. By default the failure is swallowed and the browser fetches again.
- An operation with `readOnly: true` is a query even if its method is `POST`. Its body is part of the key.

If `@tanstack/react-query` is missing, `useResourceQuery`, `useResource`, and `useResourceMutation` lose inference and type their result as `ApixaMissingPeer_Install_tanstack_react_query`.

Entry points and peers: [Install and choose an entry point](./install-apixa.md). Hook options, keys, and files: [React package README](../../../packages/react/README.md). Pagination inputs: [Pagination](../features/pagination.md).
