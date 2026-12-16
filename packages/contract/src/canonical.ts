const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0); // UTF-16 code unit order

/**
 * RFC 8785 (JCS) serialization of I-JSON data. Members are sorted from the entries, never from an object's
 * own key order: JavaScript enumerates integer-like keys first, which would differ from JCS.
 */
export function canonicalize(value: unknown): string {
  if (value === null || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("canonicalize: a number is not finite");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((item) => canonicalize(item)).join(",")}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => compare(a, b));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalize(item)}`).join(",")}}`;
  }
  throw new TypeError(`canonicalize: ${typeof value} is not JSON data`);
}

/** The canonical bytes: UTF-8, no byte-order mark, no trailing newline (CAN-1, CAN-3). */
export const canonicalBytes = (value: unknown) => new TextEncoder().encode(canonicalize(value));

/** The identity of a contract: SHA-256 of its canonical bytes, 64 lower-case hex characters (CAN-7). */
export async function contractDigest(value: unknown): Promise<string> {
  const hash = await globalThis.crypto.subtle.digest("SHA-256", canonicalBytes(value));
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
