import { SerializationError } from "../errors/index.js";
import type { QueryArrayFormat, QueryOptions } from "../types/definition.js";
import type { QueryParams } from "../types/http.js";
import { encodeText } from "./path.js";
import { dateText, enter } from "./multipart.js";
import { isPlainObject } from "../utils/object.js";

function invalid(path: string, what: string): never {
  throw new SerializationError(`Cannot encode ${what} at ${path} in the query string.`, { path });
}

function scalarText(
  value: unknown,
  path: string,
  nulls: NonNullable<QueryOptions["nulls"]>,
  booleans: NonNullable<QueryOptions["booleans"]>,
): string | undefined {
  if (value === undefined) return undefined;
  if (value === null) {
    if (nulls === "omit") return undefined;
    return nulls === "null" ? "null" : "";
  }
  switch (typeof value) {
    case "string":
      return value;
    case "number":
      if (!Number.isFinite(value)) invalid(path, "a non-finite number");
      return String(value);
    case "boolean":
      return booleans === "number" ? (value ? "1" : "0") : String(value);
    case "bigint":
    case "function":
    case "symbol":
      return invalid(path, typeof value);
  }
  if (value instanceof Date) return dateText(value, path, invalid);
  return invalid(path, `a ${(value as object).constructor?.name ?? "non-plain"} value`);
}

/**
 * Serialize structured query parameters into a query string starting with `?` (or `""` if empty).
 * Supports nested plain objects (`filter[color]=blue`), arrays (`repeat`, `brackets`, `comma`),
 * ISO-8601 `Date`s, percent-encoded keys, and configurable `null`, empty-array, and boolean modes.
 */
export function buildQueryString(
  query?: QueryParams,
  format: QueryArrayFormat = "repeat",
  options: QueryOptions = {},
): string {
  if (query === undefined) return "";
  if (!isPlainObject(query)) invalid("$", "a query value that is not a plain object");

  const nulls = options.nulls ?? "omit";
  const emptyArrays = options.emptyArrays ?? "omit";
  const booleans = options.booleans ?? "string";
  const parts: string[] = [];
  const active = new Set<object>();

  const pushPair = (wireKey: string, text: string, path: string) => {
    const encode = (part: string) =>
      encodeText(part, () => invalid(path, "half of a surrogate pair"));
    parts.push(`${encode(wireKey)}=${encode(text)}`);
  };

  /** A scalar as text; is there anything to send? */
  const pushScalar = (wireKey: string, value: unknown, path: string): boolean => {
    const text = scalarText(value, path, nulls, booleans);
    if (text !== undefined) pushPair(wireKey, text, path);
    return text !== undefined;
  };
  const isStructured = (value: unknown): value is object =>
    value !== null && typeof value === "object" && !(value instanceof Date);

  const append = (wireKey: string, value: unknown, path: string, depth: number): void => {
    if (!isStructured(value)) {
      pushScalar(wireKey, value, path);
      return;
    }

    enter(active, value, path, depth, invalid);
    try {
      if (Array.isArray(value)) {
        const itemKey = format === "brackets" ? `${wireKey}[]` : wireKey;
        let emitted = false;
        if (format === "comma" && !value.some(isStructured)) {
          const items = value
            .map((item, i) => scalarText(item, `${path}[${i}]`, nulls, booleans))
            .filter((text) => text !== undefined);
          emitted = items.length > 0;
          if (emitted) pushPair(wireKey, items.join(","), path);
        } else {
          value.forEach((item, i) => {
            const itemPath = `${path}[${i}]`;
            if (isStructured(item)) {
              emitted = true;
              append(`${wireKey}[${i}]`, item, itemPath, depth + 1);
            } else if (pushScalar(itemKey, item, itemPath)) emitted = true;
          });
        }
        if (!emitted && emptyArrays === "empty") pushPair(itemKey, "", path);
        return;
      }

      for (const [key, child] of Object.entries(value)) {
        append(`${wireKey}[${key}]`, child, `${path}.${key}`, depth + 1);
      }
    } finally {
      active.delete(value);
    }
  };

  active.add(query);
  try {
    for (const [key, value] of Object.entries(query)) {
      append(key, value, `$.${key}`, 1);
    }
  } finally {
    active.delete(query);
  }

  return parts.length ? `?${parts.join("&")}` : "";
}
