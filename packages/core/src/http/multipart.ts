import { SerializationError } from "../errors/index.js";
import type { MultipartOptions } from "../types/definition.js";
import { isPlainObject } from "../utils/object.js";

export const MAX_DEPTH = 32;

/** Resolved per operation at construction; field names are already in wire (post-transform) form. */
export interface MultipartRuntime {
  options: Required<Pick<MultipartOptions, "nulls" | "arrays">>;
  /** Wire field name → verbatim part name. */
  aliases: ReadonlyMap<string, string>;
  /** Wire field names sent as one JSON part. */
  jsonFields: ReadonlySet<string>;
}

export const DEFAULT_MULTIPART: MultipartRuntime = {
  options: { nulls: "empty", arrays: "brackets" },
  aliases: new Map(),
  jsonFields: new Set(),
};

export const isBlob = (value: unknown): value is Blob =>
  typeof Blob !== "undefined" && value instanceof Blob;

/** True when a plain object / array (any depth, bounded) holds a `Blob` or `File`. */
export function containsBinary(value: unknown): boolean {
  const seen = new Set<object>();
  const walk = (node: unknown, depth: number): boolean => {
    if (isBlob(node)) return true;
    if (node === null || typeof node !== "object" || depth > MAX_DEPTH || seen.has(node)) {
      return false;
    }
    if (!Array.isArray(node) && !isPlainObject(node)) return false;
    seen.add(node);
    return (Array.isArray(node) ? node : Object.values(node)).some((v) => walk(v, depth + 1));
  };
  return walk(value, 0);
}

/** A write step whose body is, or holds, the bytes of a file. */
export function carriesBytes(body: unknown): boolean {
  return (
    containsBinary(body) ||
    body instanceof FormData ||
    body instanceof ArrayBuffer ||
    ArrayBuffer.isView(body)
  );
}

function unsupported(path: string, what: string): never {
  throw new SerializationError(`Cannot encode ${what} at ${path} as multipart/form-data.`, {
    path,
  });
}

/** A raw byte container: an `ArrayBuffer`, `SharedArrayBuffer` or any view (typed array, `DataView`, `Buffer`). */
export function isBinaryView(value: unknown): boolean {
  return (
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    (typeof SharedArrayBuffer !== "undefined" && value instanceof SharedArrayBuffer)
  );
}

/**
 * A body that is the payload itself rather than a set of fields: a `Blob`, a byte container, a
 * `FormData`, a `URLSearchParams` or a stream. Valid on the wire; no record can be built from it.
 */
export function isRawBody(value: unknown): boolean {
  return (
    isBlob(value) ||
    isBinaryView(value) ||
    (typeof FormData !== "undefined" && value instanceof FormData) ||
    (typeof URLSearchParams !== "undefined" && value instanceof URLSearchParams) ||
    (typeof ReadableStream !== "undefined" && value instanceof ReadableStream)
  );
}

/**
 * A raw byte container nested in a body. Only a `File` or `Blob` is sent as a file, so this is
 * rejected in every encoding (JSON, multipart, live and mocked) with the same words. A raw body (the
 * whole body is the bytes) is a different thing and is not subject to this. Names the path and the
 * type, never the bytes.
 */
export function unsupportedBinary(path: string, value: unknown): never {
  const type = (value as object).constructor?.name ?? "binary";
  throw new SerializationError(
    `Unsupported binary value (${type}) at ${path}. Only File and Blob can be sent as files: wrap the bytes in new Blob([bytes]) (or a File) first.`,
    { path },
  );
}

type Refuse = (path: string, what: string) => never;

/** A `Date` as ISO text. */
export function dateText(value: Date, path: string, refuse: Refuse): string {
  return Number.isNaN(value.getTime()) ? refuse(path, "an invalid Date") : value.toISOString();
}

/** Check an object or array before its entries are encoded, and mark it as being visited. */
export function enter(
  active: Set<object>,
  value: object,
  path: string,
  depth: number,
  refuse: Refuse,
): void {
  if (!Array.isArray(value) && !isPlainObject(value))
    refuse(path, `a ${(value as object).constructor?.name ?? "non-plain"} value`);
  if (depth > MAX_DEPTH) refuse(path, "a value nested too deeply");
  if (active.has(value)) refuse(path, "a circular reference");
  active.add(value);
}

/** Receives one multipart part; `filename` accompanies a `Blob`. */
type EmitPart = (name: string, value: string | Blob, filename?: string) => void;

/**
 * The one multipart encoder: it validates `body` against the multipart rules and reports every part
 * to `emit`. `serializeMultipart` emits into `FormData`; `assertMultipartEncodable` emits nothing,
 * so a mocked request is judged by exactly the rules a live request is serialized by. Never mutates
 * the input. Errors name paths, never values.
 */
function walkMultipart(body: unknown, runtime: MultipartRuntime, emit: EmitPart): void {
  const { nulls, arrays } = runtime.options;
  const active = new Set<object>();

  const appendBlob = (name: string, blob: Blob) => {
    if (typeof File !== "undefined" && blob instanceof File) emit(name, blob, blob.name);
    else emit(name, blob, "blob");
  };

  const appendValue = (name: string, value: unknown, path: string, depth: number): void => {
    if (value === undefined) return;
    if (value === null) {
      if (nulls === "empty") emit(name, "");
      return;
    }
    if (isBlob(value)) return appendBlob(name, value);
    switch (typeof value) {
      case "string":
        return void emit(name, value);
      case "number":
      case "boolean":
      case "bigint":
        return void emit(name, String(value));
      case "function":
      case "symbol":
        return unsupported(path, typeof value);
    }
    if (value instanceof Date) return void emit(name, dateText(value, path, unsupported));
    if (isBinaryView(value)) return unsupportedBinary(path, value);
    enter(active, value, path, depth, unsupported);
    try {
      if (Array.isArray(value)) {
        const items = value as unknown[];
        if (items.length > 0 && items.every(isBlob)) {
          for (const item of items) appendBlob(name, item as Blob);
        } else {
          items.forEach((item, i) => {
            const nested =
              item !== null && typeof item === "object" && !isBlob(item) && !(item instanceof Date);
            const key =
              nested || arrays === "indices"
                ? `${name}[${i}]`
                : arrays === "repeat"
                  ? name
                  : `${name}[]`;
            appendValue(key, item, `${path}[${i}]`, depth + 1);
          });
        }
      } else {
        for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
          appendValue(`${name}[${key}]`, child, `${path}.${key}`, depth + 1);
        }
      }
    } finally {
      active.delete(value as object);
    }
  };

  /**
   * One field of a record: the body itself (`prefix` absent) or one `items[i]` of a top-level array.
   * Aliases and `jsonFields` are keyed by the record's own field names, so both kinds of record
   * share them; an alias replaces the field's name inside the item (`items[0][profile_image]`).
   */
  const appendField = (key: string, value: unknown, path: string, prefix?: string) => {
    const field = runtime.aliases.get(key) ?? key;
    const name = prefix === undefined ? field : `${prefix}[${field}]`;
    const depth = prefix === undefined ? 1 : 2;
    if (runtime.jsonFields.has(key)) {
      if (value === undefined) return;
      if (containsBinary(value)) {
        return unsupported(path, "binary values inside a JSON-encoded field");
      }
      let json: string | undefined;
      try {
        json = JSON.stringify(value);
      } catch {
        return unsupported(path, "a value that is not JSON-serializable");
      }
      if (json !== undefined) emit(name, json);
      return;
    }
    appendValue(name, value, path, depth);
  };

  const appendItem = (item: unknown, index: number) => {
    const name = `items[${index}]`;
    const path = `$[${index}]`;
    // Only a plain object has fields to alias; any other item keeps the generic encoding.
    if (!isPlainObject(item)) return appendValue(name, item, path, 1);
    active.add(item);
    try {
      for (const [key, value] of Object.entries(item)) {
        appendField(key, value, `${path}.${key}`, name);
      }
    } finally {
      active.delete(item);
    }
  };

  if (Array.isArray(body)) {
    body.forEach(appendItem);
  } else if (isPlainObject(body)) {
    for (const [key, value] of Object.entries(body)) appendField(key, value, `$.${key}`);
  } else {
    unsupported("$", "a body that is not a plain object or array");
  }
}

/**
 * Encode a plain object (or a top-level array, as `items[i][field]`) as `FormData`. Never mutates
 * the input; binary parts keep their bytes, name and type. Errors name paths, never values.
 */
export function serializeMultipart(
  body: unknown,
  runtime: MultipartRuntime = DEFAULT_MULTIPART,
): FormData {
  const form = new FormData();
  walkMultipart(body, runtime, (name, value, filename) => {
    if (typeof value === "string") form.append(name, value);
    else form.append(name, value, filename);
  });
  return form;
}

/**
 * Throw the `SerializationError` {@link serializeMultipart} would throw for `body`, without building
 * a `FormData`: no part is created, no file is read or copied, nothing is consumed.
 */
export function assertMultipartEncodable(
  body: unknown,
  runtime: MultipartRuntime = DEFAULT_MULTIPART,
): void {
  walkMultipart(body, runtime, () => {});
}
