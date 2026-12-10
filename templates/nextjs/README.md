# Apixa · Next.js

Next.js App Router starter: the server prefetches with `apixa/react/advanced`, the client
hydrates and keeps working with `apixa/react`.

```sh
npm install
npm run dev
```

| File                | What it does                                                                |
| ------------------- | --------------------------------------------------------------------------- |
| `lib/api.ts`        | Defines the `todos` resource once. `mock` keeps it in memory.               |
| `app/providers.tsx` | Client component: one `QueryClient` per browser session in `ApixaProvider`. |
| `app/page.tsx`      | Server component: new `QueryClient` per request, prefetch, `dehydrate`.     |
| `app/todos.tsx`     | Client component: `useResource` reads the hydrated list and runs `create`.  |

Server Components import only from `apixa/react/advanced` (server-safe); hooks come from
`apixa/react` inside `"use client"` files.

Mock records live in the memory of each runtime (server and browser), so a todo added in the
browser is not visible to the next server render. Set `baseURL` and remove `mock` in `lib/api.ts`
to use a real backend.

Next: [Use Apixa in React](https://github.com/a2mby/apixa/blob/main/docs/guides/getting-started/use-with-react.md).
