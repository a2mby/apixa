import { SerializationError } from "../errors/index.js";
import type { DataFormat } from "../types/definition.js";
import {
  assertMultipartEncodable,
  containsBinary,
  isBinaryView,
  MAX_DEPTH,
  serializeMultipart,
  unsupportedBinary,
  type MultipartRuntime,
} from "./multipart.js";
import { isPlainObject } from "../utils/object.js";

export function isJsonContentType(headers: Headers): boolean {
  const contentType = (headers.get("content-type") ?? "").toLowerCase();
  return contentType.includes("application/json") || contentType.includes("+json");
}

export interface BodyEncoding {
  dataFormat?: DataFormat;
  multipart?: MultipartRuntime;
  /** Keys a JSON body is wrapped in, outermost first. */
  envelope?: readonly string[];
}

function invalidJson(path: string, what: string, cause?: unknown): never {
  throw new SerializationError(
    `Cannot encode ${what} at ${path} as JSON.`,
    { path },
    cause !== undefined ? { cause } : undefined,
  );
}

/**
 * Validate a non-binary JSON body value before `JSON.stringify` so unsupported values (cycles,
 * excessive depth, `BigInt`, functions, symbols, invalid `Date`, non-finite numbers, class
 * instances / `Map` / `Set`) fail with a field-scoped `SerializationError` instead of being
 * silently dropped or failing with an untyped `TypeError`.
 */
function assertJsonSerializable(value: unknown): void {
  const active = new Set<object>();

  const walk = (node: unknown, path: string, depth: number): void => {
    if (node === undefined || node === null) return;
    switch (typeof node) {
      case "string":
      case "boolean":
        return;
      case "number":
        if (!Number.isFinite(node)) invalidJson(path, "a non-finite number");
        return;
      case "bigint":
      case "function":
      case "symbol":
        return invalidJson(path, typeof node);
    }
    if (node instanceof Date) {
      if (Number.isNaN(node.getTime())) invalidJson(path, "an invalid Date");
      return;
    }
    const isArray = Array.isArray(node);
    if (!isArray && !isPlainObject(node)) {
      if (isBinaryView(node)) unsupportedBinary(path, node);
      invalidJson(path, `a ${(node as object).constructor?.name ?? "non-plain"} value`);
    }
    if (depth > MAX_DEPTH) invalidJson(path, "a value nested too deeply");
    if (active.has(node as object)) invalidJson(path, "a circular reference");

    active.add(node as object);
    try {
      if (isArray) {
        for (let i = 0; i < node.length; i++) {
          walk(node[i], `${path}[${i}]`, depth + 1);
        }
      } else {
        for (const [key, child] of Object.entries(node)) {
          if (child !== undefined) walk(child, `${path}.${key}`, depth + 1);
        }
      }
    } finally {
      active.delete(node as object);
    }
  };

  walk(value, "$", 0);
}

/** How a body is encoded. Decided once, by {@link planBody}, for live and mocked requests alike. */
type BodyPlan =
  | "empty" // `undefined` / `null`: no body
  | "form-data" // a caller-built FormData: sent as is, the runtime writes the boundary
  | "raw" // URLSearchParams, Blob, ArrayBuffer or view, ReadableStream: sent as is
  | "text" // a string, sent raw
  | "json-string" // a string under `dataFormat: "json"`
  | "string-multipart" // a string under `dataFormat: "multipart"` (cannot be encoded)
  | "multipart" // a plain object / array as multipart/form-data
  | "json"; // a plain object / array / scalar as JSON

/**
 * Resolve the encoding of `body` (the format, and the binary-under-JSON conflict). Pure and shared:
 * `serializeBody` encodes by it and `assertEncodable` judges a mocked request by it, so the two
 * cannot disagree about which rules apply.
 */
function planBody(body: unknown, encoding: BodyEncoding): BodyPlan {
  if (body === undefined || body === null) return "empty";
  if (body instanceof FormData) return "form-data";
  if (typeof body === "string") {
    if (encoding.dataFormat === "multipart") return "string-multipart";
    return encoding.dataFormat === "json" ? "json-string" : "text";
  }
  if (
    body instanceof URLSearchParams ||
    body instanceof Blob ||
    body instanceof ArrayBuffer ||
    ArrayBuffer.isView(body) ||
    (typeof ReadableStream !== "undefined" && body instanceof ReadableStream)
  ) {
    return "raw";
  }
  const binary = containsBinary(body);
  const format = encoding.dataFormat ?? (binary ? "multipart" : "json");
  if (format === "multipart") return "multipart";
  if (binary) {
    throw new SerializationError(
      'The request body contains binary values and cannot be sent as JSON (dataFormat: "json"). Remove dataFormat or use "multipart".',
      { path: "$" },
    );
  }
  return "json";
}

/**
 * Throw the `SerializationError` that {@link serializeBody} would throw for `body`, and nothing
 * else: no `FormData` is built, no JSON string is made, no file is read or copied and no stream is
 * touched. A mocked request calls this with the effective (transformed) body and the operation's
 * resolved encoding, so it is accepted or rejected by the rules a live request is encoded by.
 * Failures that can only happen on the wire (a `toJSON` that throws, a transport) are not part of it.
 */
export function assertEncodable(body: unknown, encoding: BodyEncoding = {}): void {
  switch (planBody(body, encoding)) {
    case "string-multipart":
    case "multipart":
      assertMultipartEncodable(body, encoding.multipart);
      return;
    case "json":
      assertJsonSerializable(body);
  }
}

/**
 * Encode a request body.
 * - `FormData`: `Content-Type` is cleared so the transport generates the multipart boundary.
 * - `URLSearchParams`, `Blob`, buffers, `ReadableStream`: passed through as-is.
 * - `string`: sent raw with `Content-Type: text/plain` (unless already set); pass
 *   `dataFormat: "json"` to encode it as a JSON string (`"..."`) with `application/json`.
 * - Plain objects / arrays / scalars: serialized as JSON, or multipart when binary values are
 *   present (or `dataFormat: "multipart"`). Throws `SerializationError` on invalid values.
 */
export function serializeBody(
  body: unknown,
  headers: Headers,
  encoding: BodyEncoding = {},
): BodyInit | null | undefined {
  const wrap = (value: unknown) =>
    (encoding.envelope ?? []).reduceRight((inner, key) => ({ [key]: inner }), value);
  switch (planBody(body, encoding)) {
    case "empty":
      return body as null | undefined;
    case "form-data":
      headers.delete("content-type");
      return body as FormData;
    case "string-multipart":
    case "multipart": {
      const form = serializeMultipart(body, encoding.multipart);
      headers.delete("content-type");
      return form;
    }
    case "json-string":
      if (!headers.has("content-type")) headers.set("content-type", "application/json");
      return JSON.stringify(wrap(body));
    case "text":
      if (!headers.has("content-type")) headers.set("content-type", "text/plain");
      return body as string;
    case "raw":
      return body as BodyInit;
    case "json": {
      assertJsonSerializable(body);
      if (!headers.has("content-type")) {
        headers.set("content-type", "application/json");
      }
      try {
        return JSON.stringify(wrap(body));
      } catch (cause) {
        return invalidJson("$", "an unserializable value", cause);
      }
    }
  }
}
