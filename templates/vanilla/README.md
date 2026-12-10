# Apixa · Vanilla TypeScript

Framework-free starter: Vite, TypeScript and `apixa`. No UI library.

```sh
npm install
npm run dev
```

| File          | What it does                                                    |
| ------------- | --------------------------------------------------------------- |
| `src/api.ts`  | Defines the `todos` resource once. `mock` keeps it in memory.   |
| `src/main.ts` | Calls `api.todos.getAll()` and `api.todos.create()` on the DOM. |

To use a real backend, set `baseURL` and remove `mock` in `src/api.ts`.
Next: [Define your first API](https://github.com/a2mby/apixa/blob/main/docs/guides/getting-started/define-your-first-api.md).
