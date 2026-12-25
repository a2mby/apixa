/** The current access token. An empty value sends no `Authorization` header. */
export type AuthTokenProvider = () =>
  string | null | undefined | Promise<string | null | undefined>;

/**
 * First-party bearer authentication (`defineApi({ auth })`). The token is read before every attempt and
 * sent as `Authorization: Bearer …`, unless the call already has that header.
 *
 * With `refresh`, a `401` refreshes once and sends the request one more time. Concurrent `401`s share one
 * refresh, and a call whose token was already replaced only retries. When the refresh fails, every
 * waiting call ends with its `401` `HttpError`.
 *
 * A request that `refresh` itself sends through this client must set `auth: false` (on its operation or
 * resource): otherwise a `401` of that request would wait for the refresh it belongs to.
 */
export interface AuthOptions {
  token: AuthTokenProvider;
  /** Get and store a new token. Its result is ignored: `token` is read again. */
  refresh?: () => unknown;
  /** What a `401` does. The default when `refresh` is given. */
  on401?: "refresh-once-and-retry";
}
