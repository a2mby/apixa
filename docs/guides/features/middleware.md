# Middleware

Status: **implemented**. Middleware is a set of hook lists on `middleware`. Use it to add headers, refresh a token, log a call, or recover from a failure without wrapping every operation yourself. The exact types are in [`types/middleware.ts`](../../../packages/core/src/types/middleware.ts); the configuration rules are in [conventions](../../conventions.md#configuration-shape).

## The five hooks

| Hook                | Runs                                         | What you can do                                                                                               |
| ------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `onRequest`         | Once per logical call, before the transport  | Read or change the request (headers, query, body). Return a request or nothing                                |
| `onAttempt`         | Before every HTTP attempt, retries included  | Set per-attempt headers on `context.request.headers` (a fresh copy each time) `context.attempt` is zero-based |
| `onAttemptResponse` | After every HTTP attempt that got a response | Inspect the status. Call `context.retry()` once, for example after a `401`                                    |
| `onResponse`        | Once, on the final successful response       | Read or replace the response. `schema.response` still validates what you return                               |
| `onError`           | Once, when the call finally fails            | Throw to change the error, return a value to recover, or `replay()` the call                                  |

Each hook takes an **array** of functions. A single function is rejected at compile time and when the client is created.

## Example

```ts
import { defineApi, isHttpError } from "apixa";

const api = defineApi({
  baseURL: "https://api.example.com",
  retry: 2,
  middleware: {
    // Once per call: tag the request.
    onRequest: [
      (request) => {
        request.headers.set("X-Trace", crypto.randomUUID());
      },
    ],
    // Before every attempt, retries included.
    onAttempt: [
      ({ request, attempt }) => {
        request.headers.set("X-Attempt", String(attempt));
      },
    ],
    // When the call finally fails: log it and keep the error.
    onError: [
      (error) => {
        if (isHttpError(error)) console.error(error.status);
      },
    ],
  },
  resources: { users: { path: "/users" } },
});
```

## Bearer tokens and refresh

Use `auth` instead of writing the refresh yourself. It is built from `onAttempt` and `onAttemptResponse`.

```ts
import { defineApi } from "apixa";

declare function refreshToken(): Promise<string>;

const session = { access: "" };

const api = defineApi({
  baseURL: "https://api.example.com",
  auth: {
    // Read before every attempt.
    token: () => session.access,
    // Runs once for all calls that got a 401 together.
    refresh: async () => {
      session.access = await refreshToken();
    },
  },
  resources: {
    users: { path: "/users" },
    // Sends no token and never refreshes.
    status: { path: "/status", auth: false },
  },
});
```

- A `401` refreshes once and sends the request one more time, for every method. The call then ends with its result.
- An operation with `safeToRetry: false` is never sent twice. Its `401` still refreshes the token, for the next call.
- A call whose token was replaced while it was in flight only retries. It does not refresh again.
- When `refresh` fails, each waiting call ends with its own `401` `HttpError`.
- An `Authorization` header set by the call or by `headers` is left alone and never refreshed.
- If `refreshToken()` goes through the same client, set `auth: false` on its operation. Otherwise its own `401` would wait for itself.
- The state belongs to the client, and a retry sends the token that is current then. Build a new client when another user signs in, and one client per request on a server. Otherwise a write that one user started could be sent again with the token of the next.

`retry()` in your own `onAttemptResponse` hook is allowed after a `401`, because the server refused the request. For other statuses it follows the method. An explicit `safeToRetry` decides in both cases, so set it to `false` when your backend may act before it answers `401`. `safeToReplay` does the same for `replay()` in `onError`.

## Where it applies

Middleware can be set on the API, on a resource, and on an operation. It runs from the API to the resource to the operation, and in array order inside each list. The lists add up instead of replacing each other: an API hook, a resource hook and an operation hook all run, in that order.

`middleware` and `settings.middleware` at the same scope would set the same option twice, so that is a compile-time and construction error. Pick one per scope.

## A hook that replaces the body

`onRequest` may return a request with another `body`. Apixa checks what the hooks leave behind, once, after the last one, and before the transport:

| Body after the hooks | `schema.body`         | `schema.input`                                                             |
| -------------------- | --------------------- | -------------------------------------------------------------------------- |
| Unchanged            | Checked once, earlier | Checked once, earlier                                                      |
| Replaced             | Checked again         | Checked again only with [`edition: "next"`](../migrations/edition-next.md) |

An invalid body is a `SchemaValidationError` and nothing is sent. The second check reads a body that the schema already transformed, so a schema that transforms must accept its own output. `z.coerce.number()` does. `z.string().transform(Number)` does not, because the second check gets a number.

## Mocked resources

A mocked resource (`mock: …`) runs `onRequest`, `onResponse` and `onError` with `request.mocked === true`. It sends no HTTP request, so `onAttempt` and `onAttemptResponse` never run for it. Write hooks that must behave the same live and mocked against the three logical hooks.

## Order inside a call

1. `onRequest` sees `request.query` after request key transforms. Body key transforms run after it, at serialization.
2. The transport sends each attempt. `onAttempt` runs before it, `onAttemptResponse` after it. Both receive `attempt`, counted from zero (`0` is the first attempt).
3. On success, Apixa unwraps, transforms and parses the body, then runs `onResponse`, then `schema.response`.
4. On failure that no retry recovered, `onError` runs once.

See [Errors](./errors.md) for what `onError` receives and [Schemas](./schemas.md) for `schema.response`.
