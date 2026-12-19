# Feature guides

These describe implemented behavior. Package READMEs hold the long examples; these pages say when to use a feature and where the limits are.

| Guide                                                               | When to read it                                                                                        |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [Schemas and `ApiState`](./schemas.md)                              | You validate bodies, queries, or responses, use `apixa/validation`, or migrate state types             |
| [Pagination](./pagination.md)                                       | You choose a strategy, map an envelope, or walk pages                                                  |
| [Production file handling](./production-file-handling.md)           | You ship uploads, downloads, or transfers and need guarantees, limits, and recovery                    |
| [Custom operations](./custom-operations.md)                         | A backend route is not one of the 13 built-ins                                                         |
| [Middleware](./middleware.md)                                       | You add headers, refresh a token, log calls, or recover from a failure for many operations             |
| [Mocking](./mocking.md)                                             | You want in-memory data instead of a network call                                                      |
| [Errors](./errors.md)                                               | You need to tell HTTP failures, validation, and configuration mistakes apart                           |
| [Options by scope](./options-by-scope.md)                           | You need to know whether an option belongs on the API, a resource, or an operation                     |
| [Recipes](./recipes.md)                                             | Your backend is Strapi, JSON:API, a Laravel paginator, NestJS, Link-header paged, JSON-RPC, or ASP.NET |
| [Configuration and retry](../../conventions.md#configuration-shape) | You set `retry`, `timeout`, headers, or inheritance across the API, a resource, and an operation       |

The operation table is in [conventions](../../conventions.md#operation-customization). The long retry
and timeout example stays in the [Core README](../../../packages/core/README.md#retries-and-timeouts);
this index only points at it.
