import { ApiError, ConfigError } from "../errors/index.js";
import { warnOnce } from "../diagnostics.js";
import type { AuthOptions } from "../types/auth.js";
import type { AttemptMiddleware, AttemptResponseMiddleware } from "../types/middleware.js";

const AUTH_KEYS = new Set(["token", "refresh", "on401"]);

/** `auth` is an object on the API; a resource or an operation can only turn it off. */
export function validateAuth(where: string, value: unknown, root: boolean): void {
  if (value === undefined || value === false) return;
  if (!root) {
    throw new ConfigError(
      `${where}.auth: only false is accepted here (it sends no token and never refreshes). Declare { token, refresh } on defineApi().`,
    );
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new ConfigError(`${where}.auth must be { token, refresh?, on401? } or false.`);
  }
  const auth = value as Record<string, unknown>;
  for (const key of Object.keys(auth)) {
    if (!AUTH_KEYS.has(key)) {
      throw new ConfigError(
        `${where}.auth has unknown option "${key}". Supported: ${[...AUTH_KEYS].join(", ")}.`,
      );
    }
  }
  if (typeof auth.token !== "function") {
    throw new ConfigError(`${where}.auth.token must be a function that returns the current token.`);
  }
  if (auth.refresh !== undefined && typeof auth.refresh !== "function") {
    throw new ConfigError(`${where}.auth.refresh must be a function.`);
  }
  if (auth.on401 !== undefined && auth.on401 !== "refresh-once-and-retry") {
    throw new ConfigError(`${where}.auth.on401 must be "refresh-once-and-retry".`);
  }
  if (auth.on401 !== undefined && auth.refresh === undefined) {
    throw new ConfigError(`${where}.auth.on401 needs a refresh function.`);
  }
}

export interface AuthHooks {
  onAttempt: AttemptMiddleware;
  onAttemptResponse?: AttemptResponseMiddleware;
}

/**
 * `auth` compiled to the two attempt hooks (ADR 014, F-010). The state lives in this closure, one per
 * client: a server that builds a client per request never shares a refresh between users.
 */
export function createAuthHooks(auth: AuthOptions): AuthHooks {
  const { token, refresh } = auth;
  /** The token an attempt was sent with (`null`: none). Absent when the caller set its own header. */
  const sent = new WeakMap<object, string | null>();
  /** Logical calls that already used their one refresh; a call's signal is its stable identity. */
  const handled = new WeakSet<AbortSignal>();
  let refreshing: Promise<unknown> | undefined;

  const onAttempt: AttemptMiddleware = async ({ request }) => {
    if (request.headers.has("authorization")) return;
    let current: string | null;
    try {
      current = (await token()) || null;
    } catch (cause) {
      throw new ApiError("auth.token failed.", { code: "HEADERS", cause });
    }
    try {
      if (current !== null) request.headers.set("Authorization", `Bearer ${current}`);
    } catch {
      // The platform error quotes the header value, which is the token, so it is not kept as the cause.
      throw new ApiError("auth.token returned a value that is not valid in a header.", {
        code: "HEADERS",
      });
    }
    sent.set(request, current);
  };
  if (!refresh) return { onAttempt };

  const onAttemptResponse: AttemptResponseMiddleware = async ({ request, response, retry }) => {
    if (response.status !== 401) return;
    const used = sent.get(request);
    if (used === undefined || handled.has(request.signal)) return;
    handled.add(request.signal);
    try {
      const current = (await token()) || null;
      // Another call refreshed while this one was in flight: send the new token, do not refresh again.
      if (current === used || current === null) {
        refreshing ??= Promise.resolve()
          .then(refresh)
          .finally(() => (refreshing = undefined));
        await refreshing;
        if (!(await token())) return;
      }
      retry();
    } catch {
      warnOnce(
        "auth-refresh",
        "auth.refresh failed, so the calls that waited for it end with their 401 response.",
      );
    }
  };
  return { onAttempt, onAttemptResponse };
}
