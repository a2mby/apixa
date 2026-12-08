import { inspect } from "node:util";

/** Every string reachable from `value`: own and hidden properties, causes, request, signals, errors. */
export function reachable(value: unknown): string {
  const seen = new Set<unknown>();
  const out: string[] = [];
  const visit = (node: unknown, depth: number) => {
    if (depth > 10) return;
    if (typeof node === "string") return void out.push(node);
    if (node === null || (typeof node !== "object" && typeof node !== "function")) return;
    if (seen.has(node)) return;
    seen.add(node);
    for (const key of Reflect.ownKeys(node as object)) {
      let child: unknown;
      try {
        child = (node as Record<PropertyKey, unknown>)[key];
      } catch {
        continue;
      }
      if (typeof key === "string") out.push(key);
      visit(child, depth + 1);
    }
    if (node instanceof AbortSignal) visit(node.reason, depth + 1);
    if (node instanceof Headers) node.forEach((v, k) => out.push(k, v));
    if (node instanceof URL) out.push(node.href);
  };
  visit(value, 0);
  out.push(inspect(value, { depth: 12, showHidden: true, maxStringLength: Infinity }));
  out.push(String(value), String((value as { stack?: string })?.stack ?? ""));
  try {
    out.push(JSON.stringify(value, Object.getOwnPropertyNames(value as object)));
  } catch {
    /* cyclic or opaque: the walk above already covered it */
  }
  return out.join("\n");
}
