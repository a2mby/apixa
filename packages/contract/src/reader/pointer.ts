import { toPointer, type Segment } from "../diagnostics.js";

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** The `name` of a parameter object, following one local `#/components/parameters/*` reference. */
function parameterName(doc: unknown, parameter: unknown): string | undefined {
  if (!isObject(parameter)) return undefined;
  if (typeof parameter.$ref === "string") {
    const target = /^#\/components\/parameters\/(.+)$/.exec(parameter.$ref)?.[1];
    const found =
      isObject(doc) && isObject(doc.components) && isObject(doc.components.parameters)
        ? doc.components.parameters[target ?? ""]
        : undefined;
    return isObject(found) && typeof found.name === "string" ? found.name : undefined;
  }
  return typeof parameter.name === "string" ? parameter.name : undefined;
}

/**
 * Turns a display path (`$.paths./v1.0/things.get.parameters[0]`) into an RFC 6901 pointer (ERR-6). A display path is
 * ambiguous alone (a member name may hold dots, and a parameter is shown by its name, not its index), so it is read
 * against the document: at each level the longest member name that the rest of the path continues with wins, and a
 * parameter name is looked up in the operation's `parameters`, then in the path item's. A path that leaves the document
 * keeps its remaining text as one segment per dot, which is only a fallback for a member that does not exist.
 */
export function pointerFromDisplay(doc: unknown, path: string): string {
  if (!path.startsWith("$")) return toPointer([path]);
  let rest = path.slice(1);
  let node: unknown = doc;
  const segments: Segment[] = [];
  const trail: unknown[] = [];
  while (rest.length > 0) {
    const index = /^\[(\d+)\]/.exec(rest);
    if (index) {
      segments.push(Number(index[1]));
      trail.push(node);
      node = Array.isArray(node) ? node[Number(index[1])] : undefined;
      rest = rest.slice(index[0].length);
      continue;
    }
    if (!rest.startsWith(".")) return toPointer([...segments, rest]);
    rest = rest.slice(1);
    if (rest.startsWith("parameters.") && isObject(node)) {
      // `parameters.<name>`: the operation's own list first, then the path item's (the parent of the operation)
      const afterKey = rest.slice("parameters.".length);
      const lists: [readonly Segment[], unknown][] = [
        [segments, node.parameters],
        [
          segments.slice(0, -1),
          isObject(trail[trail.length - 1])
            ? (trail[trail.length - 1] as Record<string, unknown>).parameters
            : undefined,
        ],
      ];
      for (const [base, list] of lists) {
        if (!Array.isArray(list)) continue;
        for (let i = 0; i < list.length; i++) {
          const name = parameterName(doc, list[i]);
          if (name === undefined || !afterKey.startsWith(name)) continue;
          const end = afterKey.charAt(name.length);
          if (end !== "" && end !== "." && end !== "[") continue;
          const prefix = [...base, "parameters", i];
          const element = list[i];
          // a `$ref` element is the deepest value a pointer can name: it cannot follow the reference
          if (isObject(element) && typeof element.$ref === "string") return toPointer(prefix);
          segments.splice(0, segments.length, ...prefix);
          trail.push(node);
          node = element;
          rest = afterKey.slice(name.length);
          break;
        }
        if (rest.length === 0 || !rest.startsWith("parameters.")) break;
      }
      if (!rest.startsWith("parameters.")) continue;
    }
    let key: string | undefined;
    if (isObject(node)) {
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
    trail.push(node);
    node = isObject(node) ? node[key] : undefined;
    rest = rest.slice(key.length);
  }
  return toPointer(segments);
}
