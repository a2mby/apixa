import { ValidationError } from "../errors/index.js";
import type { PathParams } from "../types/http.js";

/** `:name`, or `\\:` for a literal colon (`/cards\\:batchDelete`). */
const PARAM = /\\:|:([A-Za-z0-9_]+)/g;

/** `.`, `..` and their percent-encoded forms: a URL parser (or a server that decodes) resolves them. */
const DOT_SEGMENT = /^(?:\.|%2e){1,2}$/i;

/** `encodeURIComponent`, whose plain `URIError` for half of a surrogate pair becomes `refuse()`. */
export function encodeText(text: string, refuse: () => never): string {
  try {
    return encodeURIComponent(text);
  } catch {
    return refuse();
  }
}

/** Fill `:name` segments (URL-encoded). The scheme/port part of an absolute URL is left alone. */
export function interpolatePath(path: string, params?: PathParams): string {
  const absolute = /^(https?:\/\/[^/]+)(.*)$/i.exec(path);
  const head = absolute ? absolute[1]! : "";
  const tail = absolute ? absolute[2]! : path;
  return (
    head +
    tail.replace(PARAM, (_, key: string | undefined) => {
      if (key === undefined) return ":";
      const value = params?.[key];
      if (value === undefined || value === null || value === "") {
        throw new ValidationError(`Missing path parameter "${key}" for ${path}`);
      }
      const text = String(value);
      // G-5, PRE-2: encoding cannot help, `%2e%2e` is a dot segment too, so the value is refused.
      if (DOT_SEGMENT.test(text)) {
        throw new ValidationError(
          `Path parameter "${key}" for ${path} must not be "." or ".." (got ${JSON.stringify(text)}); a dot segment would change the request path.`,
        );
      }
      return encodeText(text, () => {
        throw new ValidationError(
          `Path parameter "${key}" for ${path} is not valid Unicode text (half of a surrogate pair).`,
        );
      });
    })
  );
}

/** Join a resource path with an operation path that may be relative. `append` adds no slash. */
export function joinPath(base: string, relative?: string, append?: boolean): string {
  if (!relative || relative === "/") {
    return base.replace(/\/+$/, "") || "/";
  }

  if (/^https?:\/\//i.test(relative)) {
    return relative;
  }

  const normalizedBase = base.replace(/\/+$/, "");
  const normalizedRelative = append || relative.startsWith("/") ? relative : `/${relative}`;
  return `${normalizedBase}${normalizedRelative}`;
}

export function extractPathParamNames(path: string): string[] {
  // Not `new URL()`: it would read the backslash of `\\:` as a slash.
  if (/^https?:\/\//i.test(path)) path = path.replace(/^[^:]+:\/\/[^/]*/, "").split(/[?#]/, 1)[0]!;
  return [...path.matchAll(PARAM)].flatMap((match) => match[1] ?? []);
}
