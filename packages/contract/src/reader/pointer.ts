import { toPointer, type Segment } from "../diagnostics.js";

/**
 * Turns a display path (`$.paths./v1.0/things.get.parameters[0]`) into an RFC 6901 pointer (ERR-6). A display path is
 * ambiguous alone (a key may hold dots), so it is read against the document: at each level the longest member name that
 * the rest of the path continues with wins. A path that leaves the document keeps its remaining text as one segment per
 * dot, which is only a fallback for a member that does not exist.
 */
export function pointerFromDisplay(doc: unknown, path: string): string {
  if (!path.startsWith("$")) return toPointer([path]);
  let rest = path.slice(1);
  let node: unknown = doc;
  const segments: Segment[] = [];
  while (rest.length > 0) {
    const index = /^\[(\d+)\]/.exec(rest);
    if (index) {
      segments.push(Number(index[1]));
      node = Array.isArray(node) ? node[Number(index[1])] : undefined;
      rest = rest.slice(index[0].length);
      continue;
    }
    if (!rest.startsWith(".")) return toPointer([...segments, rest]);
    rest = rest.slice(1);
    let key: string | undefined;
    if (node !== null && typeof node === "object" && !Array.isArray(node)) {
      for (const candidate of Object.keys(node)) {
        const end = rest.charAt(candidate.length);
        if (
          rest.startsWith(candidate) &&
          (end === "" || end === "." || end === "[") &&
          (key === undefined || candidate.length > key.length)
        )
          key = candidate;
      }
    }
    if (key === undefined) {
      const m = /^[^.[]*/.exec(rest)!;
      key = m[0];
    }
    segments.push(key);
    node =
      node !== null && typeof node === "object"
        ? (node as Record<string, unknown>)[key]
        : undefined;
    rest = rest.slice(key.length);
  }
  return toPointer(segments);
}
