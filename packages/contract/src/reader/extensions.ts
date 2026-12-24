import { toPointer } from "../diagnostics.js";
import { inspectStructure, resolvePointer, type Structure } from "./checks.js";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** The two official dialect identifiers, compared as exact, case-sensitive strings (SCH-2, Q-4). */
export const DIALECT_IDS = [
  "https://spec.openapis.org/oas/3.1/dialect/base",
  "https://json-schema.org/draft/2020-12/schema",
] as const;

export interface CarriedExtension {
  /** RFC 6901 pointer of the object that holds the extension (EXT-3). */
  readonly pointer: string;
  readonly name: string;
  readonly value: unknown;
}
export interface CarriedDialect {
  /** RFC 6901 pointer of the schema (or the document, `""`) that named the dialect. */
  readonly pointer: string;
  readonly id: string;
}
export interface SplitContract {
  /** The contract without vendor extensions and dialect identifiers: what every later rule, type tool and validator reads. */
  readonly view: unknown;
  readonly extensions: readonly CarriedExtension[];
  readonly dialects: readonly CarriedDialect[];
}

/**
 * Separates what Apixa reads from what it only carries. The view has no vendor extension and no `$schema` or
 * `jsonSchemaDialect`, so nothing that reads the view (the profile rules, `openapi-typescript`, Ajv strict mode) can be
 * affected by them (EXT-2, EXT-6, SCH-23); they are returned by pointer so that a sidecar can carry them verbatim (EXT-3).
 * The input is not changed. Call it on a contract the profile accepts.
 */
export function splitContract(
  doc: unknown,
  structure: Structure = inspectStructure(doc),
): SplitContract {
  const view = structuredClone(doc);
  const at = (segments: readonly (string | number)[]): Obj | undefined => {
    let node: unknown = view;
    for (const s of segments)
      node = isObj(node) || Array.isArray(node) ? (node as never)[s] : undefined;
    return isObj(node) ? node : undefined;
  };
  const extensions: CarriedExtension[] = [];
  for (const { segments } of structure.extensions) {
    const holder = at(segments.slice(0, -1));
    const name = String(segments[segments.length - 1]);
    if (!holder || !Object.hasOwn(holder, name)) continue;
    extensions.push({ pointer: toPointer(segments.slice(0, -1)), name, value: holder[name] });
    delete holder[name];
  }
  const dialects: CarriedDialect[] = [];
  for (const use of structure.dialects) {
    if (
      !use.root ||
      typeof use.id !== "string" ||
      !(DIALECT_IDS as readonly string[]).includes(use.id)
    )
      continue;
    const holder = at(use.segments.slice(0, -1));
    const name = String(use.segments[use.segments.length - 1]);
    if (!holder || !Object.hasOwn(holder, name)) continue;
    dialects.push({ pointer: toPointer(use.segments.slice(0, -1)), id: use.id });
    delete holder[name];
  }
  return { view, extensions, dialects };
}

const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"] as const;
const isApixaKey = (key: string): boolean => key === "x-apixa" || key.startsWith("x-apixa-");

/**
 * A copy with nothing that leads out of the contract. The reader refuses every outside reference, so what is left is
 * example data and `externalValue`, which other tools still follow: `openapi-typescript` and OpenAPI Generator would read
 * the file or fetch the URL. `#/` is required literally: any other spelling (`#%2F…`) can be read as a file name.
 */
export function selfContained(node: unknown, root: unknown = node): unknown {
  if (Array.isArray(node)) return node.map((item) => selfContained(item, root));
  if (typeof node !== "object" || node === null) return node;
  const { $ref } = node as { $ref?: unknown };
  if (typeof $ref === "string" && !($ref.startsWith("#/") && resolvePointer(root, $ref).found))
    return {};
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key, value]) => !(key === "externalValue" && typeof value === "string"))
      .map(([key, value]) => [key, selfContained(value, root)]),
  );
}

/**
 * The document other tools read (`apixa generate` writes it as `<name>.openapi.json` and hands it to a backend generator):
 * the split view without Apixa's own `x-apixa` blocks either, which the profile allows only on the document and on
 * operations. Nothing in it leads out of the contract. A schema property that happens to be named `x-apixa` is data and
 * is kept. Call it on a contract the profile accepts.
 */
export function foreignView(doc: unknown): unknown {
  const view = splitContract(doc).view;
  const strip = (holder: unknown) => {
    if (!isObj(holder)) return;
    for (const key of Object.keys(holder)) if (isApixaKey(key)) delete holder[key];
  };
  strip(view);
  const paths = isObj(view) ? view.paths : undefined;
  if (isObj(paths))
    for (const item of Object.values(paths))
      if (isObj(item)) for (const method of METHODS) strip(item[method]);
  return selfContained(view);
}
