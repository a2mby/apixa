# Options by scope

Which definition option is accepted where. Anything not listed for a scope is rejected with a
`ConfigError` that names the key when the client is built. The tables are generated from the key
sets that validator uses (`packages/core/src/api/validate.ts` and `settings.ts`), and
`tests/docs/option-scopes.test.ts` fails when this page and the code differ.

Inheritance (an operation value replaces or merges with the resource and API values) is described in
[conventions](../../conventions.md#configuration-shape). Call options are per call and are not listed
here.

<!-- generated:option-scopes:start -->

| Option             | `defineApis()` options | `defineApi()` | resource | operation | function operation `{ kind, run }` |
| ------------------ | ---------------------- | ------------- | -------- | --------- | ---------------------------------- |
| `settings`         | yes                    | yes           | yes      |           |                                    |
| `baseURL`          |                        | yes           |          |           |                                    |
| `edition`          |                        | yes           |          |           |                                    |
| `headers`          |                        | yes           | yes      | yes       |                                    |
| `transport`        |                        | yes           |          |           |                                    |
| `timeout`          |                        | yes           | yes      | yes       |                                    |
| `retry`            |                        | yes           | yes      | yes       |                                    |
| `middleware`       |                        | yes           | yes      | yes       |                                    |
| `transforms`       |                        | yes           | yes      | yes       |                                    |
| `response`         |                        | yes           | yes      | yes       |                                    |
| `queryArrayFormat` |                        | yes           |          |           |                                    |
| `query`            |                        | yes           |          |           |                                    |
| `querySerializer`  |                        | yes           |          |           |                                    |
| `resources`        |                        | yes           |          |           |                                    |
| `auth`             |                        | yes           | yes      | yes       |                                    |
| `maxResponseSize`  |                        | yes           | yes      | yes       |                                    |
| `responseAccept`   |                        | yes           | yes      | yes       |                                    |
| `schema`           |                        | yes           | yes      | yes       |                                    |
| `request`          |                        | yes           | yes      | yes       |                                    |
| `credentials`      |                        | yes           | yes      | yes       |                                    |
| `path`             |                        |               | yes      | yes       |                                    |
| `idKey`            |                        |               | yes      |           |                                    |
| `operations`       |                        |               | yes      |           |                                    |
| `mock`             |                        |               | yes      | yes       |                                    |
| `paginationConfig` |                        |               | yes      |           |                                    |
| `slice`            |                        |               | yes      |           |                                    |
| `fileFields`       |                        |               | yes      | yes       |                                    |
| `fileLimits`       |                        |               | yes      | yes       |                                    |
| `multipart`        |                        |               | yes      | yes       |                                    |
| `list`             |                        |               | yes      |           |                                    |
| `transfer`         |                        |               |          | yes       |                                    |
| `presigned`        |                        |               |          | yes       | yes                                |
| `kind`             |                        |               |          | yes       | yes                                |
| `idempotency`      |                        |               |          | yes       |                                    |
| `method`           |                        |               |          | yes       |                                    |
| `hasBody`          |                        |               |          | yes       |                                    |
| `dataFormat`       |                        |               |          | yes       |                                    |
| `responseType`     |                        |               |          | yes       |                                    |
| `onTransfer`       |                        |               |          | yes       |                                    |
| `redirectOrigins`  |                        |               |          | yes       |                                    |
| `pagination`       |                        |               |          | yes       |                                    |
| `readOnly`         |                        |               |          | yes       | yes                                |
| `safeToRetry`      |                        |               |          | yes       |                                    |
| `safeToReplay`     |                        |               |          | yes       |                                    |
| `signature`        |                        |               |          | yes       |                                    |
| `join`             |                        |               |          | yes       |                                    |
| `falseOn`          |                        |               |          | yes       |                                    |
| `notModified`      |                        |               |          | yes       |                                    |
| `bulk`             |                        |               |          | yes       |                                    |
| `verify`           |                        |               |          | yes       |                                    |
| `run`              |                        |               |          |           | yes                                |

| `settings` category | Keys                                           | `defineApis()` options | `defineApi()` | resource |
| ------------------- | ---------------------------------------------- | ---------------------- | ------------- | -------- |
| `request`           | `timeout`                                      | yes                    | yes           | yes      |
| `retry`             | the option of the same name                    | yes                    | yes           | yes      |
| `response`          | `order`, `unwrap`, `parse`, `validate`         | yes                    | yes           | yes      |
| `validation`        | `strict`                                       | yes                    | yes           | yes      |
| `serialization`     | `queryArrayFormat`, `query`, `querySerializer` | yes                    | yes           |          |
| `middleware`        | the option of the same name                    | yes                    | yes           | yes      |

<!-- generated:option-scopes:end -->

To regenerate after changing a key set:

```sh
APIXA_UPDATE_DOCS=1 corepack pnpm vitest run tests/docs/option-scopes.test.ts
npm run format
```
