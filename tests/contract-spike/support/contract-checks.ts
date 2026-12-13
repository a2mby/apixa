/** Dependency-free structural checks for a Contract object (PROPOSED test helpers). Erasable TS only. */
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Execution vocabulary that must never appear as a STRUCTURAL key of a contract. (Property NAMES inside schemas are data and are exempt.) */
export const EXECUTION_VOCABULARY = [
  "retry",
  "timeout",
  "middleware",
  "transport",
  "transforms",
  "mock",
  "run",
  "headersProvider",
  "headers-provider",
  "onTransfer",
  "querySerializer",
  "generate",
  "parseList",
  "buildRequest",
  "presigned",
  "redirectOrigins",
  "maxResponseSize",
  "fileLimits",
  "slice",
  "settings",
];

/* ---- 1. JSON-only (no functions, symbols, bigint, undefined, NaN/Infinity, class instances, cycles) ---- */
export function findNonJson(value: unknown, path = "$", seen = new Set<unknown>()): string[] {
  const t = typeof value;
  if (value === null || t === "string" || t === "boolean") return [];
  if (t === "number") return Number.isFinite(value as number) ? [] : [`${path}: non-finite number`];
  if (t !== "object") return [`${path}: ${t} value is not JSON`];
  if (seen.has(value)) return [`${path}: cycle`];
  seen.add(value);
  const out: string[] = [];
  if (Array.isArray(value))
    value.forEach((v, i) => out.push(...findNonJson(v, `${path}[${i}]`, seen)));
  else {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null)
      out.push(`${path}: non-plain object (${proto?.constructor?.name})`);
    for (const [k, v] of Object.entries(value as Obj))
      out.push(...findNonJson(v, `${path}.${k}`, seen));
  }
  seen.delete(value);
  return out;
}

/* ---- 2. canonical (key-sorted) serialization ---- */
export function canonicalStringify(value: unknown): string {
  const sort = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sort)
      : isObj(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, sort(v[k])]),
          )
        : v;
  return JSON.stringify(sort(value));
}
/** Same data, reversed key order at every level (stand-in for "authored in a different order"). */
export function reverseKeys(v: unknown): unknown {
  return Array.isArray(v)
    ? v.map(reverseKeys)
    : isObj(v)
      ? Object.fromEntries(
          Object.keys(v)
            .reverse()
            .map((k) => [k, reverseKeys(v[k])]),
        )
      : v;
}

/* ---- 3. $ref resolution (JSON Pointer RFC 6901 + URI fragment decoding) ---- */
const DATA_KEYWORDS = new Set(["enum", "const", "default", "examples", "example"]); // values are user data: never interpret
const NAME_MAPS = new Set(["properties", "patternProperties", "$defs", "dependentSchemas"]); // keys are user names: never interpret as keywords
export function collectRefs(
  node: unknown,
  path = "#",
  out: { at: string; ref: unknown }[] = [],
  inNameMap = false,
): { at: string; ref: unknown }[] {
  if (Array.isArray(node)) {
    node.forEach((v, i) => collectRefs(v, `${path}/${i}`, out));
    return out;
  }
  if (!isObj(node)) return out;
  for (const [k, v] of Object.entries(node)) {
    if (!inNameMap && k === "$ref") {
      out.push({ at: path, ref: v });
      continue;
    }
    if (!inNameMap && DATA_KEYWORDS.has(k)) continue;
    collectRefs(
      v,
      `${path}/${k.replaceAll("~", "~0").replaceAll("/", "~1")}`,
      out,
      !inNameMap && NAME_MAPS.has(k),
    );
  }
  return out;
}
export function resolvePointer(doc: unknown, ref: string): { found: boolean; value?: unknown } {
  if (!ref.startsWith("#")) return { found: false };
  const frag = decodeURIComponent(ref.slice(1));
  if (frag === "") return { found: true, value: doc };
  if (!frag.startsWith("/")) return { found: false };
  let cur: unknown = doc;
  for (const raw of frag.slice(1).split("/")) {
    const key = raw.replaceAll("~1", "/").replaceAll("~0", "~");
    if (
      Array.isArray(cur)
        ? !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= cur.length
        : !isObj(cur) || !Object.hasOwn(cur, key)
    )
      return { found: false };
    cur = (cur as Obj)[key];
  }
  return { found: true, value: cur };
}
export function findDanglingRefs(doc: unknown): string[] {
  return collectRefs(doc).flatMap(({ at, ref }) =>
    typeof ref !== "string"
      ? [`${at}: $ref is not a string`]
      : !ref.startsWith("#/")
        ? [`${at}: non-local $ref "${ref}"`]
        : resolvePointer(doc, ref).found
          ? []
          : [`${at}: dangling $ref "${ref}"`],
  );
}

/* ---- 4. operations ---- */
const METHODS = ["get", "put", "post", "delete", "patch", "head", "options"];
export function listOperations(doc: any): { method: string; path: string; op: any; item: any }[] {
  return Object.entries(doc.paths ?? {}).flatMap(([path, item]: [string, any]) =>
    METHODS.filter((m) => item[m]).map((m) => ({ method: m, path, op: item[m], item })),
  );
}
export function checkOperationIds(doc: any): string[] {
  const seen = new Map<string, string>();
  const out: string[] = [];
  for (const { method, path, op } of listOperations(doc)) {
    if (typeof op.operationId !== "string" || op.operationId === "") {
      out.push(`${method.toUpperCase()} ${path}: missing operationId`);
      continue;
    }
    if (seen.has(op.operationId))
      out.push(
        `duplicate operationId "${op.operationId}" (${seen.get(op.operationId)} and ${method.toUpperCase()} ${path})`,
      );
    else seen.set(op.operationId, `${method.toUpperCase()} ${path}`);
  }
  return out;
}

/* ---- 5. closed-world structure: only contract keys; no execution vocabulary ---- */
const K = {
  doc: ["openapi", "info", "servers", "tags", "security", "paths", "components", "x-apixa"],
  info: ["title", "version", "summary", "description", "license", "contact", "termsOfService"],
  server: ["url", "description", "variables"],
  tag: ["name", "description"],
  pathItem: ["summary", "description", "parameters", ...METHODS],
  operation: [
    "operationId",
    "tags",
    "summary",
    "description",
    "deprecated",
    "parameters",
    "requestBody",
    "responses",
    "security",
    "x-apixa",
  ],
  parameter: [
    "name",
    "in",
    "description",
    "required",
    "deprecated",
    "schema",
    "style",
    "explode",
    "example",
    "examples",
    "$ref",
  ],
  requestBody: ["description", "required", "content", "$ref"],
  media: ["schema", "example", "examples"],
  response: ["description", "headers", "content", "$ref"],
  header: ["description", "required", "schema", "example", "examples", "$ref"],
  scheme: [
    "type",
    "description",
    "name",
    "in",
    "scheme",
    "bearerFormat",
    "flows",
    "openIdConnectUrl",
  ],
  components: ["schemas", "parameters", "responses", "requestBodies", "headers", "securitySchemes"],
  apixa: ["profile", "resources"],
  resource: ["path", "idKey", "envelope", "pagination"],
  opHint: ["resource", "builtin", "name"],
  envelope: ["unwrap"],
  pagination: ["strategy", "params", "fields", "pageBase", "maxPageSize"],
  pagParams: ["page", "pageSize", "cursor", "offset"],
  pagFields: ["data", "total", "nextCursor"],
};
const SCHEMA_KEYWORDS = new Set([
  "$schema",
  "$ref",
  "$defs",
  "$comment",
  "type",
  "enum",
  "const",
  "multipleOf",
  "maximum",
  "exclusiveMaximum",
  "minimum",
  "exclusiveMinimum",
  "maxLength",
  "minLength",
  "pattern",
  "maxItems",
  "minItems",
  "uniqueItems",
  "maxContains",
  "minContains",
  "maxProperties",
  "minProperties",
  "required",
  "dependentRequired",
  "properties",
  "patternProperties",
  "additionalProperties",
  "propertyNames",
  "unevaluatedProperties",
  "items",
  "prefixItems",
  "contains",
  "unevaluatedItems",
  "allOf",
  "anyOf",
  "oneOf",
  "not",
  "if",
  "then",
  "else",
  "dependentSchemas",
  "format",
  "contentEncoding",
  "contentMediaType",
  "contentSchema",
  "title",
  "description",
  "default",
  "deprecated",
  "readOnly",
  "writeOnly",
  "examples",
  "example",
  "discriminator",
  "xml",
  "externalDocs",
]);
export function checkStructure(doc: unknown): string[] {
  const out: string[] = [];
  const exec = new Set(EXECUTION_VOCABULARY);
  const keys = (o: unknown, allowed: string[], at: string) => {
    if (!isObj(o)) {
      out.push(`${at}: expected object`);
      return false;
    }
    for (const k of Object.keys(o))
      if (!allowed.includes(k))
        out.push(
          `${at}.${k}: ${exec.has(k) ? "EXECUTION-POLICY key" : "unknown key"} not allowed in a contract`,
        );
    return true;
  };
  const map = (o: unknown, at: string, f: (v: unknown, at: string) => void) => {
    if (isObj(o)) for (const [k, v] of Object.entries(o)) f(v, `${at}.${k}`);
  };
  const schema = (s: unknown, at: string): void => {
    if (typeof s === "boolean") return;
    if (!isObj(s)) {
      out.push(`${at}: schema must be object|boolean`);
      return;
    }
    for (const [k, v] of Object.entries(s)) {
      if (!SCHEMA_KEYWORDS.has(k)) {
        out.push(`${at}.${k}: ${exec.has(k) ? "EXECUTION-POLICY key" : "unknown schema keyword"}`);
        continue;
      }
      if (NAME_MAPS.has(k)) map(v, `${at}.${k}`, schema);
      else if (
        [
          "items",
          "additionalProperties",
          "propertyNames",
          "unevaluatedProperties",
          "unevaluatedItems",
          "contains",
          "not",
          "if",
          "then",
          "else",
          "contentSchema",
        ].includes(k)
      )
        schema(v, `${at}.${k}`);
      else if (["allOf", "anyOf", "oneOf", "prefixItems"].includes(k) && Array.isArray(v))
        v.forEach((x, i) => schema(x, `${at}.${k}[${i}]`));
    }
  };
  const content = (c: unknown, at: string) =>
    map(c, at, (m, a) => {
      if (keys(m, K.media, a)) schema((m as Obj).schema, `${a}.schema`);
    });
  const param = (p: unknown, at: string) => {
    if (keys(p, K.parameter, at) && !(p as Obj).$ref) schema((p as Obj).schema, `${at}.schema`);
  };
  const header = (h: unknown, at: string) => {
    if (keys(h, K.header, at) && !(h as Obj).$ref) schema((h as Obj).schema, `${at}.schema`);
  };
  const response = (r: unknown, at: string) => {
    if (!keys(r, K.response, at)) return;
    map((r as Obj).headers, `${at}.headers`, header);
    content((r as Obj).content, `${at}.content`);
  };
  const body = (b: unknown, at: string) => {
    if (keys(b, K.requestBody, at)) content((b as Obj).content, `${at}.content`);
  };
  const d = doc as Obj;
  if (!keys(d, K.doc, "$")) return out;
  keys(d.info, K.info, "$.info");
  (d.servers as unknown[] | undefined)?.forEach((s, i) => keys(s, K.server, `$.servers[${i}]`));
  (d.tags as unknown[] | undefined)?.forEach((t, i) => keys(t, K.tag, `$.tags[${i}]`));
  map(d.paths, "$.paths", (item, at) => {
    if (!keys(item, K.pathItem, at)) return;
    (((item as Obj).parameters as unknown[]) ?? []).forEach((p, i) =>
      param(p, `${at}.parameters[${i}]`),
    );
    for (const m of METHODS) {
      const op = (item as Obj)[m];
      if (!op) continue;
      const a = `${at}.${m}`;
      if (!keys(op, K.operation, a)) continue;
      const o = op as Obj;
      ((o.parameters as unknown[]) ?? []).forEach((p, i) => param(p, `${a}.parameters[${i}]`));
      if (o.requestBody) body(o.requestBody, `${a}.requestBody`);
      map(o.responses, `${a}.responses`, response);
      if (o["x-apixa"]) keys(o["x-apixa"], K.opHint, `${a}.x-apixa`);
    }
  });
  if (d.components) {
    const c = d.components as Obj;
    if (keys(c, K.components, "$.components")) {
      map(c.schemas, "$.components.schemas", schema);
      map(c.parameters, "$.components.parameters", param);
      map(c.responses, "$.components.responses", response);
      map(c.requestBodies, "$.components.requestBodies", body);
      map(c.headers, "$.components.headers", header);
      map(c.securitySchemes, "$.components.securitySchemes", (s, a) => keys(s, K.scheme, a));
    }
  }
  if (d["x-apixa"] && keys(d["x-apixa"], K.apixa, "$.x-apixa"))
    map((d["x-apixa"] as Obj).resources, "$.x-apixa.resources", (r, a) => {
      if (!keys(r, K.resource, a)) return;
      const x = r as Obj;
      if (x.envelope) keys(x.envelope, K.envelope, `${a}.envelope`);
      if (x.pagination && keys(x.pagination, K.pagination, `${a}.pagination`)) {
        const pg = x.pagination as Obj;
        if (pg.params) keys(pg.params, K.pagParams, `${a}.pagination.params`);
        if (pg.fields) keys(pg.fields, K.pagFields, `${a}.pagination.fields`);
      }
    });
  return out;
}

/** Follow `$ref` chains (cycle-safe) to the object they name. `undefined` = dangling, non-local or cyclic. */
export function resolveObjectRef(doc: unknown, node: unknown): unknown {
  const seen = new Set<string>();
  let cur = node;
  while (isObj(cur) && typeof cur.$ref === "string") {
    if (seen.has(cur.$ref)) return undefined;
    seen.add(cur.$ref);
    const hit = resolvePointer(doc, cur.$ref);
    if (!hit.found) return undefined;
    cur = hit.value;
  }
  return cur;
}

/** OpenAPI identity of a parameter: `in` + name (header names are case-insensitive). */
export const parameterKey = (p: { in?: unknown; name?: unknown }): string =>
  `${String(p.in)}:${p.in === "header" ? String(p.name).toLowerCase() : String(p.name)}`;

/**
 * The parameters that actually apply to an operation: path-level and operation-level parameters merged by
 * (in, name), the operation-level declaration WINNING (OpenAPI 3.1, Path Item Object `parameters`). A
 * duplicate inside one list is a contract error and is returned in `duplicates` (never silently merged).
 */
export function effectiveParameters(
  doc: unknown,
  item: any,
  op: any,
): { params: any[]; duplicates: string[]; unresolved: number[] } {
  const merged = new Map<string, any>();
  const duplicates: string[] = [];
  const unresolved: number[] = [];
  for (const [level, list] of [
    ["path-level", item?.parameters],
    ["operation-level", op?.parameters],
  ] as const) {
    const seenHere = new Set<string>();
    ((list ?? []) as unknown[]).forEach((raw, i) => {
      const p = resolveObjectRef(doc, raw);
      if (!isObj(p)) {
        if (level === "operation-level") unresolved.push(i);
        return;
      }
      const key = parameterKey(p);
      if (seenHere.has(key)) duplicates.push(`${level} parameter ${key.replace(":", " ")}`);
      seenHere.add(key);
      merged.set(key, p);
    });
  }
  return { params: [...merged.values()], duplicates, unresolved };
}

/** Path template params ({id}) must each be a declared required path parameter. */
export function checkPathParams(doc: any): string[] {
  const out: string[] = [];
  for (const { method, path, op, item } of listOperations(doc)) {
    const declared = effectiveParameters(doc, item, op).params.filter((p: any) => p?.in === "path");
    for (const name of [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1])) {
      const p = declared.find((d: any) => d.name === name);
      if (!p) out.push(`${method.toUpperCase()} ${path}: no path parameter "${name}"`);
      else if (p.required !== true)
        out.push(`${method.toUpperCase()} ${path}: path parameter "${name}" must be required:true`);
    }
  }
  return out;
}

/** Keys that can poison prototypes when a contract is merged/assigned by a consumer. Rejected at ANY depth (even as a schema property name). */
export const UNSAFE_KEYS = ["__proto__", "constructor", "prototype"];
export function findUnsafeKeys(node: unknown, path = "$"): string[] {
  if (Array.isArray(node)) return node.flatMap((v, i) => findUnsafeKeys(v, `${path}[${i}]`));
  if (!isObj(node)) return [];
  return Object.keys(node).flatMap((k) => [
    ...(UNSAFE_KEYS.includes(k) ? [`${path}.${k}: unsafe key`] : []),
    ...findUnsafeKeys(node[k], `${path}.${k}`),
  ]);
}
