# Move from `3.0.0` to the development version

Status: **implemented, not released**. The published version is still `apixa@3.0.0`. These are the defaults that differ from it in the repository. They have no switch: every client gets them. [ADR 014](../../decisions/014-consistency-redesign-proposal.md) has the reasons.

## What changes

| Area                 | In `3.0.0`                                                                                 | Now                                                                                                             | What to do                                                         |
| -------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Signature            | An operation named `update` takes `(id, body)` even when its `path` has no place for an id | `getById`, `update`, `patch` and `delete` with a `path` without a parameter take what the path and body declare | Drop the unused id: `update(body)`                                 |
| `DELETE`             | A custom `DELETE` takes a body                                                             | No body unless `hasBody: true`                                                                                  | Drop the `undefined` argument, or declare `hasBody: true`          |
| Input types          | The type of a write body includes the ids in the path                                      | Path parameters, and the id of an update, are left out of a body type derived from the entity                   | Pass them in `params`, or as the id argument                       |
| Lookups              | `getBy()` and `findFirst()` return whatever the backend sends                              | A row that does not match the filter is a `ResponseShapeError`                                                  | Fix the backend, or set `verify: false` on the operation           |
| HTTP errors          | A body that fails `schema.error` is a `SchemaValidationError`                              | `HttpError` with the status, and the issues in `bodyIssues`                                                     | Move that handling to `isHttpError`                                |
| Error bodies         | Keep the casing of the wire                                                                | `transforms.response` applies before `schema.error`                                                             | Write error schemas in the casing your code uses                   |
| Missing mock record  | `MockError`                                                                                | `HttpError` with status 404, as from a live backend                                                             | `isMockError(error)` is still true, and `code` is `MOCK_NOT_FOUND` |
| No content           | `null`, or `undefined` for some operations                                                 | `undefined` everywhere. A `nullable()` response schema still gives `null`, and so does a hook's `data`          | Compare with `== null`                                             |
| Resource schema name | `schema.response`                                                                          | `schema.entity`. The old name works and warns once in development                                               | Rename it on resources, not on operations                          |
| Query keys           | `[...scope, ...queryKey, "list"]`                                                          | `[...scope, ...queryKey, "users:/users", "list"]`                                                               | See [query keys](#query-keys)                                      |
| Retries in hooks     | Core and TanStack Query both retry, so the attempts multiply                               | Core sends once while TanStack retries                                                                          | See [retries](#retries)                                            |
| Response size        | No limit                                                                                   | 10 MB for JSON and text                                                                                         | Set `maxResponseSize`, or `false` for no limit                     |

`hasBody`, `== null` and `isHttpError` already work in `3.0.0`, so those edits can go first.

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

Two resources with the same `queryKey` no longer share a cache entry, because the resource follows `queryKey` in every key:

- A prefix still works: `invalidateQueries({ queryKey: ["users"] })` matches as before.
- A complete key written by hand does not: replace `getQueryData(["users", "list"])` with `getQueryData(controller.keys.list())`.
- `createResourceKeys` needs the resource: `createResourceKeys({ queryKey: ["users"], resource: api.users })`.
- A cache persisted with the old keys is not read again. Change the persister's `buster` once so that it is dropped.
- Move the server and the browser together, because hydrated data is found by its key.

The segment holds the name and path of the resource, and the API name in `defineApis()` (`"billing.invoices:/invoices"`). It never holds the base URL, which may differ between server and browser. Two separate `defineApi()` clients with the same resource name, path and `queryKey` therefore still share an entry. Development builds warn about it; give one of them a `scope`.

## Retries

When a query or a mutation has a TanStack `retry`, that is the only retry, and the client's own `retry` (with `Retry-After` and `delayFrom`) does not run. With `retry: false` or `0`, and for calls without a hook, Core's `retry` works as before. In a browser, TanStack retries queries three times and mutations not at all unless you say otherwise.

A `retry` in the options of one call (`args: [{ retry: 2 }]`) is explicit and stays. A `{ kind, run }` operation sends its own requests, so Apixa does not change them.
