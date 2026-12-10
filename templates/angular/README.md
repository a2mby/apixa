# Apixa · Angular

Angular (standalone components, signals) starter using the framework-free `apixa` Core.

There is no `apixa/angular` subpath yet; it is planned, not implemented. This template does not
need one: Apixa methods return native Promises, so a plain injectable service wraps them.

```sh
npm install
npm start
```

| File                       | What it does                                                  |
| -------------------------- | ------------------------------------------------------------- |
| `src/app/api.ts`           | Defines the `todos` resource once. `mock` keeps it in memory. |
| `src/app/todos.service.ts` | Calls `api.todos` and exposes the results as signals.         |
| `src/app/app.component.ts` | Renders the list and adds todos through the service.          |

To use a real backend, set `baseURL` and remove `mock` in `src/app/api.ts`.
Next: [Define your first API](https://github.com/a2mby/apixa/blob/main/docs/guides/getting-started/define-your-first-api.md).
