import { ValidationError } from "../errors/index.js";
import type { PathParams } from "../types/http.js";

const PARAM = /:([A-Za-z0-9_]+)/g;

/** `.`, `..` and their percent-encoded forms: a URL parser (or a server that decodes) resolves them. */
const DOT_SEGMENT = /^(?:\.|%2e){1,2}$/i;

/** Fill `:name` segments (URL-encoded). The scheme/port part of an absolute URL is left alone. */
export function interpolatePath(path: string, params?: PathParams): string {
  const absolute = /^(https?:\/\/[^/]+)(.*)$/i.exec(path);
  const head = absolute ? absolute[1]! : "";
  const tail = absolute ? absolute[2]! : path;
  return (
    head +
    tail.replace(PARAM, (_, key: string) => {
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
      return encodeURIComponent(text);
    })
  );
}

/** Join a resource path with an operation path that may be relative. */
export function joinPath(base: string, relative?: string): string {
  if (!relative || relative === "/") {
    return base.replace(/\/+$/, "") || "/";
  }

  if (/^https?:\/\//i.test(relative)) {
    return relative;
  }

  const normalizedBase = base.replace(/\/+$/, "");
  const normalizedRelative = relative.startsWith("/") ? relative : `/${relative}`;
  return `${normalizedBase}${normalizedRelative}`;
}

export function extractPathParamNames(path: string): string[] {
  if (/^https?:\/\//i.test(path)) path = new URL(path).pathname;
  const names: string[] = [];
  const re = /:([A-Za-z0-9_]+)/g;
  let match: RegExpExecArray | null;

  while ((match = re.exec(path)) !== null) {
    names.push(match[1]!);
  }

  return names;
}
