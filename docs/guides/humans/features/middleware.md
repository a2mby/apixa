# Middleware

Status: **implemented**. Middleware is a set of hook lists on `middleware`. Use it to add headers, refresh a token, log a call, or recover from a failure without wrapping every operation yourself. The exact types are in [`types/middleware.ts`](../../../../packages/core/src/types/middleware.ts); the configuration rules are in [conventions](../../../conventions.md#configuration-shape).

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

declare function getToken(): Promise<string>;
declare function refreshToken(): Promise<void>;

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
    // Before every attempt: the token is read again on a retry.
    onAttempt: [
      async ({ request }) => {
        request.headers.set("Authorization", `Bearer ${await getToken()}`);
      },
    ],
    // On a 401, refresh once and let Apixa send one more attempt.
    onAttemptResponse: [
      async ({ response, retry }) => {
        if (response.status === 401) {
          await refreshToken();
          retry();
        }
      },
    ],
    // When the call still fails with a 401, replay it once.
    onError: [
      async (error, { replay }) =>
        isHttpError(error) && error.status === 401 && replay ? replay() : undefined,
    ],
  },
  resources: { users: { path: "/users" } },
});
```

## Where it applies

Middleware can be set on the API, on a resource, and on an operation. It runs from the API to the resource to the operation, and in array order inside each list. The lists add up instead of replacing each other: an API hook, a resource hook and an operation hook all run, in that order.

`middleware` and `settings.middleware` at the same scope would set the same option twice, so that is a compile-time and construction error. Pick one per scope.

## Mocked resources

A mocked resource (`mock: …`) runs `onRequest`, `onResponse` and `onError` with `request.mocked === true`. It sends no HTTP request, so `onAttempt` and `onAttemptResponse` never run for it. Write hooks that must behave the same live and mocked against the three logical hooks.

## Order inside a call

1. `onRequest` sees `request.query` after request key transforms. Body key transforms run after it, at serialization.
2. The transport sends each attempt. `onAttempt` runs before it, `onAttemptResponse` after it. Both receive `attempt`, counted from zero (`0` is the first attempt).
3. On success, Apixa unwraps, transforms and parses the body, then runs `onResponse`, then `schema.response`.
4. On failure that no retry recovered, `onError` runs once.

See [Errors](./errors.md) for what `onError` receives and [Schemas](./schemas.md) for `schema.response`.
