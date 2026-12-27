# Custom operations

Status: **implemented**. The full built-in table, presets, and call shapes are in [conventions](../../conventions.md#operation-customization). This page is only the decision of when to add an operation.

A resource with `path` already exposes 13 built-ins (`getAll`, `getById`, `create`, `update`, `delete`, `patch`, `count`, `createMany`, `deleteMany`, `getMany`, `exists`, `findFirst`, `getBy`). Add a custom operation when the backend has a route those names do not represent. Remove a built-in the backend does not implement with `false`.

`getBySlug`, `upsert`, and `search` were removed in v3. Define them only when the backend still has those routes. The upgrade examples are in [Migrate from Apixa v2 to v3](../migrations/v2-to-v3.md).

```ts
import { defineApi } from "apixa";

const api = defineApi({
  baseURL: "https://api.example.com",
  resources: {
    users: {
      path: "/users",
      operations: {
        delete: false,
        archive: {
          kind: "write",
          run: (ctx, id: string) => ctx.request({ method: "POST", path: `/${id}/archive` }),
        },
      },
    },
  },
});

await api.users.archive("123");
```

Declarative HTTP operations take `path` and derive `kind` from `method` (`GET`, `HEAD`, and `OPTIONS` are reads; `POST`, `PUT`, `PATCH`, and `DELETE` are writes). Omitting `method` means `GET`. A body schema does not select a write method. `kind: "write"` without a method is a configuration error. A function operation must set `{ kind, run }` and should call `ctx.request()` so headers, retry, middleware, and errors stay on the normal pipeline. Operations do not take a `settings` object.

## An operation named like a builtin

`update: { method: "PATCH" }` is still the builtin `update(id, body)`, and so is one whose `path` has a parameter for the id. When
the `path` has none, as in `path: "/settings"`, there is no id to pass: `getById`, `update`, `patch` and `delete` then take the
arguments, method, path and result of the definition, as any custom operation. `signature: "declared"` does the same for any builtin
name. A custom `DELETE` sends no body unless it declares `hasBody: true`.

```ts
import { defineApi } from "apixa";
import { z } from "zod";

const api = defineApi({
  baseURL: "https://api.example.com",
  resources: {
    account: {
      path: "/account",
      operations: {
        preset: [],
        update: {
          signature: "declared",
          method: "PATCH",
          path: "/settings",
          schema: { body: z.object({ theme: z.string() }) },
        },
      },
    },
  },
});

await api.account.update({ theme: "dark" });
```

## Reads that use `POST`

`readOnly: true` makes a search or an RPC call a read: hooks cache it. `safeToRetry: true` says that sending it twice is
harmless, so `retry` applies to it. `safeToReplay` does the same for `replay()` in `onError`.

```ts
import { defineApi } from "apixa";

const api = defineApi({
  baseURL: "https://api.example.com",
  resources: {
    orders: {
      path: "/orders",
      operations: {
        search: { method: "POST", path: "/search", readOnly: true, safeToRetry: true },
      },
    },
  },
});
```

## Paths with a colon

`:name` is a parameter. Write a literal colon as `\\:`, and set `join: "append"` when nothing separates it from the resource path:

```ts
import { defineApi } from "apixa";

const api = defineApi({
  baseURL: "https://api.example.com",
  resources: {
    cards: {
      path: "/cards",
      operations: {
        batchDelete: { method: "POST", path: "\\:batchDelete", join: "append" }, // /cards:batchDelete
        archive: { method: "POST", path: "/:id\\:archive", hasBody: false }, // /cards/7:archive
      },
    },
  },
});
```

## Partial failures

A bulk endpoint can answer `207`, or `200` with a status per item. `bulk` maps that to a typed result and does not throw for
a failed item:

```ts
import { defineApi } from "apixa";

const api = defineApi<{ cards: { id: number; name: string } }>()({
  baseURL: "https://api.example.com",
  resources: {
    cards: {
      path: "/cards",
      operations: { createMany: { bulk: { itemsPath: "results", statusPath: "status" } } },
    },
  },
});

const result = await api.cards.createMany([{ name: "a" }, { name: "b" }]);
const failed = result.items.filter((item) => !item.ok); // { index, ok, status, item }
```

`okStatuses` replaces the default, any `2xx`. It applies to `createMany`, `deleteMany` and custom operations. A mock reports
every item as done.

## Which operations exist

`operations` selects methods on the client. It does not create the route on the server. Calling a generated method the backend does not implement returns that backend's 404.
