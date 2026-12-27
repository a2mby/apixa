# Move a client to `edition: "next"`

Status: **implemented**, opt-in. It switches on the changes of a default or a meaning that [ADR 014](../../decisions/014-consistency-redesign-proposal.md) lists as Tier 3. A client without it behaves as before.

```ts
export const api = defineApi({ edition: "next", baseURL, resources });
```

It is one switch for one client. In `defineApis()` each API sets its own, so you can move one API at a time. `"next"` is the only value, and `apixa/lite` accepts it too. `apixa doctor` lists the clients that have not moved, and `describeApi(api).edition` says what a client uses.

## What changes

| Area                   | Without it                                                                                 | With `edition: "next"`                                                                                          | What to do                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Signature              | An operation named `update` takes `(id, body)` even when its `path` has no place for an id | `getById`, `update`, `patch` and `delete` with a `path` without a parameter take what the path and body declare | Drop the unused id: `update(body)`                                                                                |
| `DELETE`               | A custom `DELETE` takes a body                                                             | No body unless `hasBody: true`                                                                                  | Drop the `undefined` argument, or declare `hasBody: true`                                                         |
| Input types            | A create body derived from the entity asks for the ids in the path                         | Path parameters are left out of a derived body                                                                  | Pass them in `params` only                                                                                        |
| Input after middleware | A body that `onRequest` replaces is checked by `schema.body` only                          | `schema.input` checks it too                                                                                    | Return a valid body from the hook. See [replaced bodies](../features/middleware.md#a-hook-that-replaces-the-body) |
| Lookups                | `getBy()` and `findFirst()` return whatever the backend sends                              | A row that does not match the filter is a `ResponseShapeError`                                                  | Fix the backend, or set `verify: false` on the operation                                                          |
| HTTP errors            | A body that fails `schema.error` is a `SchemaValidationError`                              | `HttpError` with the status, and the issues in `bodyIssues`                                                     | Move that handling to `isHttpError`                                                                               |
| Error bodies           | Keep the casing of the wire                                                                | `transforms.response` applies before `schema.error`                                                             | Write error schemas in the casing your code uses                                                                  |
| Missing mock record    | `MockError`                                                                                | `HttpError` with status 404, as from a live backend                                                             | `isMockError(error)` is still true, and `code` is `MOCK_NOT_FOUND`                                                |
| No content             | `null`, or `undefined` for some operations                                                 | `undefined` everywhere. A `nullable()` response schema still gives `null`                                       | Compare with `== null`                                                                                            |
| Resource schema name   | `schema.response`                                                                          | `schema.entity`. The old name works and warns once in development                                               | Rename it on resources, not on operations                                                                         |
| Query keys             | `[...scope, ...queryKey, ...]`                                                             | `[...scope, "users:/users", ...queryKey, ...]`                                                                  | See [query keys](#query-keys)                                                                                     |
| Retries in hooks       | Core and TanStack Query both retry, so the attempts multiply                               | Core sends once while TanStack retries                                                                          | See [retries](#retries)                                                                                           |
| Response size          | No limit                                                                                   | 10 MB for JSON and text                                                                                         | Set `maxResponseSize`, or `false` for no limit                                                                    |

`schema.entity`, `hasBody` and `== null` also work without the edition, so those edits can go first.

## Lookups

Only a filter that is a field of the row is compared, and only when both values are text, numbers or booleans. `1` and `"1"` are equal, and an array matches any of its values. A filter such as `sort` or `q` that is no field of the row is ignored.

Some backends have a word for "every value" in a field that rows also have, such as GitHub's `state: "all"`. Apixa cannot know that word, so the lookup fails. Set `verify: false` there:

```ts
const issues = {
  path: "/issues",
  operations: { findFirst: { verify: false } },
};
```

## Query keys

Two resources with the same `queryKey` no longer share a cache entry. Every key Apixa builds changes, so:

- Replace a handwritten key such as `invalidateQueries({ queryKey: ["users"] })` with the helpers (`invalidate()`, `controller.keys`). For `createResourceKeys`, pass the client: `createResourceKeys({ queryKey: ["users"], resource: api.users })`.
- A cache persisted with the old keys is not read again. Change the persister's `buster` once so that it is dropped.
- Move the server and the browser together, because hydrated data is found by its key.

The segment holds the name and path of the resource, and the API name in `defineApis()` (`"billing.invoices:/invoices"`). It never holds the base URL, which may differ between server and browser. Two separate `defineApi()` clients with the same resource name, path and `queryKey` therefore still share an entry. Development builds warn about it; give one of them a `scope`.

## Retries

When a query or a mutation has a TanStack `retry`, that is the only retry, and the client's own `retry` (with `Retry-After` and `delayFrom`) does not run. With `retry: false` or `0`, and for calls without a hook, Core's `retry` works as before. In a browser, TanStack retries queries three times and mutations not at all unless you say otherwise.

A `retry` in the options of one call (`args: [{ retry: 2 }]`) is explicit and stays. A `{ kind, run }` operation sends its own requests, so Apixa does not change them.
