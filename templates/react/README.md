# Apixa · React

React 19 + Vite starter using `apixa/react` (TanStack Query v5 under the hood).

```sh
npm install
npm run dev
```

| File           | What it does                                                       |
| -------------- | ------------------------------------------------------------------ |
| `src/api.ts`   | Defines the `todos` resource once. `mock` keeps it in memory.      |
| `src/main.tsx` | Creates one `QueryClient` and wraps the app in `ApixaProvider`.    |
| `src/App.tsx`  | `useResource` reads the list and runs `create`, sharing one cache. |

To use a real backend, set `baseURL` and remove `mock` in `src/api.ts`.
Next: [Use Apixa in React](https://github.com/a2mby/apixa/blob/main/docs/guides/getting-started/use-with-react.md).
