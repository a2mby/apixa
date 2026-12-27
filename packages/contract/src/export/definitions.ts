import type { Segment } from "../diagnostics.js";
import { walkSchema } from "../reader/checks.js";
import { mangle } from "../reader/profile.js";

type Json = Record<string, unknown>;

/**
 * The named schemas of one export. A library writes a recursive or named schema (Zod: `.meta({ id: "User" })`) as `$defs`
 * inside the schema that uses it, or as `$ref: "#"`; a contract refers only to `components.schemas` (`APX006`).
 */
export class Definitions {
  readonly #schemas = new Map<string, Json>();
  /** What each component was made from: one name is shared only when all that it reaches is equal. */
  readonly #sources = new Map<string, string>();

  /** `json` with its definitions moved to components. `at` names the resource and the operation it belongs to. */
  extract(json: Json, view: "input" | "output", at: readonly Segment[]): Json {
    const local = new Map(Object.entries((json.$defs ?? {}) as Record<string, Json>));
    delete json.$defs;
    let recursive = false;
    for (const schema of [json, ...local.values()])
      walkSchema(schema, "", (s) => void (recursive ||= s.$ref === "#"));
    if (recursive) local.set("#", json);
    if (local.size === 0) return json;

    const owner = `${String(at[1])}_${String(at[3])}`;
    const suffix = view === "input" ? "Request" : "";
    const names = new Map<string, string>();
    const added: string[] = [];
    for (const key of local.keys()) {
      const source = view + JSON.stringify(reach(key, local));
      const known = [...this.#sources].find(([, text]) => text === source)?.[0];
      // `__schema0` is the counter of Zod, not a name.
      const own =
        !key.startsWith("__") && mangle(key) ? key : `${owner}${key.replace(/^_*|\W/g, "_")}`;
      const base = (key === "#" ? owner : own) + suffix;
      let name = known ?? base;
      for (let n = 2; !known && this.#sources.has(name); n++) name = `${base}_${n}`;
      names.set(key, name);
      this.#sources.set(name, source);
      if (!known) added.push(key);
    }
    for (const schema of new Set([json, ...local.values()]))
      walkSchema(schema, "", (s) => {
        const name = typeof s.$ref === "string" ? names.get(keyOf(s.$ref)) : undefined;
        if (name) s.$ref = `#/components/schemas/${name}`;
      });
    for (const key of added) this.#schemas.set(names.get(key)!, local.get(key)!);
    return recursive ? { $ref: `#/components/schemas/${names.get("#")!}` } : json;
  }

  /** The schema a component reference stands for, or `json` itself. */
  resolve(json: Json): Json {
    const name =
      typeof json.$ref === "string" ? json.$ref.replace("#/components/schemas/", "") : "";
    return this.#schemas.get(name) ?? json;
  }

  /** The components that `paths` reaches: an operation left out of the export leaves none behind. */
  usedBy(paths: unknown): Record<string, Json> {
    const used = new Set<string>();
    const visit = (node: unknown): void => {
      if (typeof node !== "object" || node === null) return;
      const { $ref } = node as Json;
      const name = typeof $ref === "string" ? $ref.replace("#/components/schemas/", "") : "";
      if (this.#schemas.has(name) && !used.has(name)) {
        used.add(name);
        visit(this.#schemas.get(name));
      }
      Object.values(node).forEach(visit);
    };
    visit(paths);
    return Object.fromEntries([...this.#schemas].filter(([name]) => used.has(name)));
  }
}

const keyOf = (ref: string): string => (ref === "#" ? ref : ref.replace(/^#\/\$defs\//, ""));

/** The definitions `key` reaches, itself first. */
function reach(key: string, local: ReadonlyMap<string, Json>, found = new Map<string, Json>()) {
  const schema = local.get(key);
  if (schema && !found.has(key)) {
    found.set(key, schema);
    walkSchema(schema, "", (s) => {
      if (typeof s.$ref === "string") reach(keyOf(s.$ref), local, found);
    });
  }
  return [...found];
}
