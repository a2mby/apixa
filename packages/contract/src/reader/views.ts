/**
 * `readOnly` and `writeOnly` (SCH-20): one schema serves a request and a response, and OpenAPI says which properties
 * belong to only one of them. Core has one schema per role, so the contract is rewritten before anything is generated:
 * a request schema has no `readOnly` property, a response schema has no `writeOnly` one, and neither keyword is left.
 */
import {
  SCHEMA_ARRAY_KEYS,
  SCHEMA_MAP_KEYS,
  SCHEMA_SUBSCHEMA_KEYS,
  effectiveParameters,
  listOperations,
  resolveObjectRef,
  resolvePointer,
  walkSchema,
} from "./checks.js";

type Obj = Record<string, any>;
type Side = "request" | "response";
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

const HIDDEN = { request: "readOnly", response: "writeOnly" } as const;
const SIDES = ["request", "response"] as const;
const REF = /^#\/components\/schemas\/([^/]+)(.*)$/;
const refName = (ref: unknown): string | undefined => {
  const name = typeof ref === "string" ? REF.exec(ref)?.[1] : undefined;
  return name === undefined
    ? undefined
    : decodeURIComponent(name).replaceAll("~1", "/").replaceAll("~0", "~");
};
/** The components a schema refers to, `discriminator.mapping` included. */
function refsOf(schema: unknown, names: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  walkSchema(schema, "", (s) => {
    const mapping = isObj(s.discriminator) ? s.discriminator.mapping : undefined;
    for (const ref of [s.$ref, ...(isObj(mapping) ? Object.values(mapping) : [])]) {
      const name = refName(ref) ?? (typeof ref === "string" ? ref : undefined);
      if (name !== undefined && names.has(name)) out.add(name);
    }
  });
  return out;
}

/** Does a property with this schema carry the keyword: itself, through `$ref`, or in an `allOf` part? */
function carries(
  doc: unknown,
  schema: unknown,
  keyword: string,
  seen = new Set<unknown>(),
): boolean {
  if (!isObj(schema) || seen.has(schema)) return false;
  seen.add(schema);
  return (
    schema[keyword] === true ||
    (typeof schema.$ref === "string" &&
      carries(doc, resolvePointer(doc, schema.$ref).value, keyword, seen)) ||
    (Array.isArray(schema.allOf) && schema.allOf.some((part) => carries(doc, part, keyword, seen)))
  );
}
const hiddenIn = (doc: unknown, schema: Obj, side: Side): Set<string> =>
  new Set(
    isObj(schema.properties)
      ? Object.keys(schema.properties).filter((name) =>
          carries(doc, schema.properties[name], HIDDEN[side]),
        )
      : [],
  );

const schemasIn = (content: unknown): unknown[] =>
  isObj(content)
    ? Object.values(content).map((entry) => (isObj(entry) ? entry.schema : entry))
    : [];

/** The components each side reaches from the operations. */
function reached(doc: Obj, components: Obj): Record<Side, Set<string>> {
  const names = new Set(Object.keys(components));
  const out = { request: new Set<string>(), response: new Set<string>() };
  const add = (schema: unknown, side: Side): void => {
    for (const name of refsOf(schema, names))
      if (!out[side].has(name)) {
        out[side].add(name);
        add(components[name], side);
      }
  };
  for (const { op, item } of listOperations(doc)) {
    for (const parameter of effectiveParameters(doc, item, op).params)
      add(parameter.schema, "request");
    const body = resolveObjectRef(doc, op.requestBody);
    for (const schema of schemasIn(isObj(body) ? body.content : undefined)) add(schema, "request");
    for (const response of Object.values(op.responses ?? {})) {
      const target = resolveObjectRef(doc, response);
      for (const schema of schemasIn(isObj(target) ? target.content : undefined))
        add(schema, "response");
    }
  }
  return out;
}

const usesViews = (doc: Obj): boolean => /"(?:readOnly|writeOnly)":true/.test(JSON.stringify(doc));

/** The components whose two views differ and that both sides use: they need a second name. */
function split(doc: Obj, components: Obj, sides: Record<Side, Set<string>>): Set<string> {
  const names = new Set(Object.keys(components));
  const affected = new Set<string>();
  for (const name of names)
    walkSchema(components[name], "", (s) => {
      if (SIDES.some((side) => hiddenIn(doc, s, side).size > 0)) affected.add(name);
    });
  for (let size = -1; size !== affected.size;) {
    size = affected.size;
    for (const name of names)
      if ([...refsOf(components[name], names)].some((ref) => affected.has(ref))) affected.add(name);
  }
  return new Set([...affected].filter((n) => sides.request.has(n) && sides.response.has(n)));
}
const requestName = (name: string): string => `${name}Request`;

/** One schema as one side sees it. `renamed` are the components whose request view has its own name. */
function view(doc: Obj, node: unknown, side: Side, renamed: ReadonlySet<string>): unknown {
  if (!isObj(node)) return node;
  const recurse = (child: unknown) => view(doc, child, side, renamed);
  const rename = (ref: unknown): unknown => {
    const name = refName(ref);
    if (side === "response") return ref;
    if (name === undefined) return renamed.has(ref as string) ? requestName(ref as string) : ref;
    return renamed.has(name)
      ? (ref as string).replace(REF, "#/components/schemas/$1Request$2")
      : ref;
  };
  const hidden = hiddenIn(doc, node, side);
  const out: Obj = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "readOnly" || key === "writeOnly") continue;
    if (key === "$ref") out[key] = rename(value);
    else if (key === "discriminator" && isObj(value) && isObj(value.mapping))
      out[key] = {
        ...value,
        mapping: Object.fromEntries(Object.entries(value.mapping).map(([k, r]) => [k, rename(r)])),
      };
    else if (key === "required" && Array.isArray(value)) {
      const rest = value.filter((name) => !hidden.has(name));
      if (rest.length > 0 || value.length === 0) out[key] = rest;
    } else if (key === "dependentRequired" && isObj(value))
      out[key] = Object.fromEntries(
        Object.entries(value)
          .filter(([name]) => !hidden.has(name))
          .map(([name, needs]) => [name, (needs as string[]).filter((n) => !hidden.has(n))]),
      );
    else if (SCHEMA_SUBSCHEMA_KEYS.includes(key)) out[key] = recurse(value);
    else if (SCHEMA_ARRAY_KEYS.includes(key) && Array.isArray(value)) out[key] = value.map(recurse);
    else if (SCHEMA_MAP_KEYS.includes(key) && isObj(value))
      out[key] = Object.fromEntries(
        Object.entries(value)
          .filter(
            ([name]) => !((key === "properties" || key === "dependentSchemas") && hidden.has(name)),
          )
          .map(([name, child]) => [name, recurse(child)]),
      );
    else out[key] = value;
  }
  return out;
}

/** The contract with its views applied. A component keeps its name for the response; `<name>Request` is its request view. */
export function applyViews<T>(contract: T): T {
  const doc = contract as unknown as Obj;
  if (!usesViews(doc)) return contract;
  const components = (doc.components?.schemas ?? {}) as Obj;
  const sides = reached(doc, components);
  const renamed = split(doc, components, sides);
  const one = (schema: unknown, side: Side) => view(doc, schema, side, renamed);
  const content = (holder: unknown, side: Side): unknown =>
    !isObj(holder) || !isObj(holder.content)
      ? holder
      : {
          ...holder,
          content: Object.fromEntries(
            Object.entries(holder.content).map(([media, entry]) => [
              media,
              isObj(entry) && "schema" in entry
                ? { ...entry, schema: one(entry.schema, side) }
                : entry,
            ]),
          ),
        };
  const parameter = (p: unknown) =>
    isObj(p) && "schema" in p ? { ...p, schema: one(p.schema, "request") } : p;
  const map = (value: unknown, change: (v: unknown) => unknown) =>
    isObj(value)
      ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, change(v)]))
      : value;
  const operation = (op: Obj): Obj => ({
    ...op,
    ...(op.parameters ? { parameters: op.parameters.map(parameter) } : {}),
    ...(op.requestBody ? { requestBody: content(op.requestBody, "request") } : {}),
    ...(op.responses ? { responses: map(op.responses, (r) => content(r, "response")) } : {}),
  });
  const methods = new Set(listOperations(doc).map((x) => x.op));
  const schemas: Obj = {};
  for (const [name, schema] of Object.entries(components)) {
    const main = sides.request.has(name) && !sides.response.has(name) ? "request" : "response";
    schemas[name] = one(schema, main);
    if (renamed.has(name)) schemas[requestName(name)] = one(schema, "request");
  }
  return {
    ...doc,
    paths: map(doc.paths, (item) =>
      isObj(item)
        ? Object.fromEntries(
            Object.entries(item).map(([key, value]) => [
              key,
              methods.has(value)
                ? operation(value as Obj)
                : key === "parameters" && Array.isArray(value)
                  ? value.map(parameter)
                  : value,
            ]),
          )
        : item,
    ),
    components: {
      ...doc.components,
      schemas,
      ...(doc.components?.parameters
        ? { parameters: map(doc.components.parameters, parameter) }
        : {}),
      ...(doc.components?.requestBodies
        ? { requestBodies: map(doc.components.requestBodies, (b) => content(b, "request")) }
        : {}),
      ...(doc.components?.responses
        ? { responses: map(doc.components.responses, (r) => content(r, "response")) }
        : {}),
    },
  } as T;
}

/** What makes a view of `schema` ambiguous. Such a contract is refused, never generated approximately (`APX081`). */
export function viewProblems(
  doc: unknown,
  schema: unknown,
  at: string,
  report: (at: string, message: string) => void,
): void {
  walkSchema(schema, at, (s, where) => {
    for (const [name, property] of Object.entries(isObj(s.properties) ? s.properties : {}))
      if (SIDES.every((side) => carries(doc, property, HIDDEN[side])))
        report(
          `${where}.properties.${name}`,
          "is readOnly and writeOnly, so no request or response has it",
        );
    for (const key of [...SCHEMA_SUBSCHEMA_KEYS, "anyOf", "oneOf", "prefixItems"])
      for (const child of Array.isArray(s[key]) ? s[key] : [s[key]])
        for (const side of SIDES)
          if (isObj(child) && child[HIDDEN[side]] === true)
            report(`${where}.${key}`, `${HIDDEN[side]} applies to a property, not to this schema`);
    if (typeof s.$ref === "string" && /\/properties\//.test(s.$ref)) {
      const target = resolvePointer(doc, s.$ref).value;
      if (SIDES.some((side) => carries(doc, target, HIDDEN[side])))
        report(
          `${where}.$ref`,
          "points at a readOnly or writeOnly property, which one of the views does not have",
        );
    }
    // Parts of one composition share their properties, but each part is rewritten on its own.
    const parts = new Set<Obj>();
    const collect = (part: unknown): void => {
      if (!isObj(part) || parts.has(part)) return;
      parts.add(part);
      if (typeof part.$ref === "string") collect(resolvePointer(doc, part.$ref).value);
      for (const key of ["allOf", "anyOf", "oneOf"])
        if (Array.isArray(part[key])) part[key].forEach(collect);
      for (const key of ["if", "then", "else"]) collect(part[key]);
    };
    collect(s);
    // A plain reference is reported where the composition is.
    if (parts.size < 2 || (s.$ref && Object.keys(s).length === 1)) return;
    for (const side of SIDES) {
      const all = new Set([...parts].flatMap((part) => [...hiddenIn(doc, part, side)]));
      if (all.size === 0) continue;
      for (const part of parts) {
        const own = hiddenIn(doc, part, side);
        for (const name of Array.isArray(part.required) ? part.required : [])
          if (all.has(name) && !own.has(name))
            report(
              where,
              `one part of the composition requires ${JSON.stringify(name)} and another declares it ${HIDDEN[side]}; put both in the same part`,
            );
      }
    }
  });
}

/** Names the request views take that the contract already uses. */
export function viewNameClashes(contract: unknown): string[] {
  const doc = contract as Obj;
  if (!usesViews(doc)) return [];
  const components = (doc.components?.schemas ?? {}) as Obj;
  return [...split(doc, components, reached(doc, components))].filter((n) =>
    Object.hasOwn(components, requestName(n)),
  );
}
