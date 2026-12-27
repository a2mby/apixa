/** Dependency-free structural checks for a contract object. Pure: no I/O, no tool, no Node built-in. */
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
  let frag: string;
  try {
    frag = decodeURIComponent(ref.slice(1));
  } catch {
    return { found: false }; // a malformed percent escape names nothing
  }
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
    METHODS.filter((m) => isObj(item?.[m])).map((m) => ({ method: m, path, op: item[m], item })),
  );
}

/* ---- 5. closed-world structure: only contract keys, each with its OpenAPI type; no execution vocabulary ---- */
/**
 * The type of a field (DOC-5): never coerced. `!` marks a required field. `any` is a field that a later rule reads with
 * its own code (`$.openapi` is `APX001`, a parameter's `in` is `APX030`, ...) or whose value is user data.
 */
type FieldType =
  "any" | "string" | "string!" | "boolean" | "array" | "strings" | "object" | "object!";
type Shape = Readonly<Record<string, FieldType>>;
const OPERATIONS = Object.fromEntries(METHODS.map((m) => [m, "object"])) as Shape;
const K = {
  doc: {
    openapi: "any",
    jsonSchemaDialect: "any",
    info: "any",
    servers: "array",
    tags: "array",
    security: "any",
    paths: "any",
    components: "object",
    "x-apixa": "any",
  },
  info: {
    title: "string!",
    version: "string!",
    summary: "string",
    description: "string",
    license: "object",
    contact: "object",
    termsOfService: "string",
  },
  contact: { name: "string", url: "string", email: "string" },
  license: { name: "string", identifier: "string", url: "string" },
  server: { url: "string!", description: "string", variables: "object" },
  serverVariable: { default: "string", enum: "strings", description: "string" },
  tag: { name: "string!", description: "string" },
  pathItem: { summary: "string", description: "string", parameters: "array", ...OPERATIONS },
  operation: {
    operationId: "any",
    tags: "strings",
    summary: "string",
    description: "string",
    deprecated: "boolean",
    parameters: "array",
    requestBody: "object",
    responses: "object!",
    security: "any",
    "x-apixa": "any",
  },
  parameter: {
    name: "string!",
    in: "any",
    description: "string",
    required: "boolean",
    deprecated: "boolean",
    schema: "any",
    style: "any",
    explode: "boolean",
    example: "any",
    examples: "object",
    $ref: "any",
  },
  requestBody: { description: "string", required: "boolean", content: "object", $ref: "any" },
  media: { schema: "any", example: "any", examples: "object" },
  response: { description: "string!", headers: "object", content: "object", $ref: "any" },
  header: {
    description: "string",
    required: "boolean",
    schema: "any",
    example: "any",
    examples: "object",
    $ref: "any",
  },
  scheme: {
    type: "any",
    description: "string",
    name: "any",
    in: "any",
    scheme: "any",
    bearerFormat: "string",
    flows: "any",
    openIdConnectUrl: "any",
  },
  flow: { authorizationUrl: "any", tokenUrl: "any", refreshUrl: "any", scopes: "any" },
  components: {
    schemas: "object",
    parameters: "object",
    responses: "object",
    requestBodies: "object",
    headers: "object",
    securitySchemes: "object",
  },
  apixa: { profile: "any", resources: "any" },
  resource: { path: "any", idKey: "any", envelope: "any", pagination: "any" },
  opHint: {
    resource: "any",
    builtin: "any",
    name: "any",
    readOnly: "boolean",
    safeToRetry: "boolean",
  },
  envelope: { unwrap: "any" },
  pagination: {
    strategy: "any",
    params: "any",
    fields: "any",
    pageBase: "any",
    maxPageSize: "any",
  },
  pagParams: { page: "any", pageSize: "any", cursor: "any", offset: "any" },
  pagFields: { data: "any", total: "any", nextCursor: "any" },
} satisfies Record<string, Shape>;

const isStrings = (v: unknown): boolean =>
  Array.isArray(v) && v.every((x) => typeof x === "string");
const FIELD_CHECKS: Record<string, [expected: string, holds: (v: unknown) => boolean]> = {
  string: ["a string", (v) => typeof v === "string"],
  boolean: ["a boolean", (v) => typeof v === "boolean"],
  array: ["an array", Array.isArray],
  strings: ["an array of strings", isStrings],
  object: ["an object", isObj],
};
const kindOf = (v: unknown): string =>
  v === null ? "null" : Array.isArray(v) ? "an array" : isObj(v) ? "an object" : JSON.stringify(v);
/** Every schema keyword of the profile, with the type its value has in JSON Schema 2020-12 (DOC-5, SCH-3). */
const JSON_TYPES = ["null", "boolean", "object", "array", "number", "string", "integer"];
const unique = (v: unknown[]): boolean => new Set(v).size === v.length;
const isTypeName = (v: unknown): boolean => typeof v === "string" && JSON_TYPES.includes(v);
type ValueCheck = [expected: string, holds: (v: any) => boolean];
const ANY: ValueCheck = ["any value", () => true];
const TEXT: ValueCheck = ["a string", (v) => typeof v === "string"];
const FLAG: ValueCheck = ["a boolean", (v) => typeof v === "boolean"];
const NUMBER: ValueCheck = ["a number", (v) => typeof v === "number"];
const COUNT: ValueCheck = ["a non-negative integer", (v) => Number.isInteger(v) && v >= 0];
const OBJECT: ValueCheck = ["an object", isObj];
const NAMES: ValueCheck = ["an array of unique strings", (v) => isStrings(v) && unique(v)];
const SCHEMAS: ValueCheck = ["a non-empty array", (v) => Array.isArray(v) && v.length > 0];
const SCHEMA_KEYWORDS: ReadonlyMap<string, ValueCheck> = new Map(
  Object.entries({
    $schema: ANY, // APX080
    $ref: ANY, // APX006
    $defs: OBJECT,
    $comment: TEXT,
    type: [
      "a JSON type name or a non-empty array of unique ones",
      (v) =>
        isTypeName(v) || (Array.isArray(v) && v.length > 0 && v.every(isTypeName) && unique(v)),
    ],
    enum: SCHEMAS,
    const: ANY,
    multipleOf: ["a number above 0", (v) => typeof v === "number" && v > 0],
    maximum: NUMBER,
    exclusiveMaximum: NUMBER,
    minimum: NUMBER,
    exclusiveMinimum: NUMBER,
    maxLength: COUNT,
    minLength: COUNT,
    pattern: TEXT,
    maxItems: COUNT,
    minItems: COUNT,
    uniqueItems: FLAG,
    maxContains: COUNT,
    minContains: COUNT,
    maxProperties: COUNT,
    minProperties: COUNT,
    required: NAMES,
    dependentRequired: [
      "an object of arrays of unique strings",
      (v) => isObj(v) && Object.values(v).every(NAMES[1]),
    ],
    properties: OBJECT,
    patternProperties: OBJECT,
    additionalProperties: ANY,
    propertyNames: ANY,
    unevaluatedProperties: ANY,
    items: ANY,
    prefixItems: SCHEMAS,
    contains: ANY,
    unevaluatedItems: ANY,
    allOf: SCHEMAS,
    anyOf: SCHEMAS,
    oneOf: SCHEMAS,
    not: ANY,
    if: ANY,
    then: ANY,
    else: ANY,
    dependentSchemas: OBJECT,
    format: TEXT,
    contentEncoding: TEXT,
    contentMediaType: TEXT,
    contentSchema: ANY,
    title: TEXT,
    description: TEXT,
    default: ANY,
    deprecated: FLAG,
    readOnly: FLAG,
    writeOnly: FLAG,
    examples: ["an array", Array.isArray],
    example: ANY,
    discriminator: OBJECT,
    xml: OBJECT,
    externalDocs: OBJECT,
  } satisfies Record<string, ValueCheck>),
);
type Seg = (string | number)[];

/** A vendor extension (`x-...`) found at an extension location: where it is held and what it is called. */
export interface VendorExtension {
  /** Segments of the object that holds it, then the key. */
  readonly segments: Seg;
}
/** One `$schema` or `jsonSchemaDialect`. `root` is false for a `$schema` in a subschema (SCH-2). */
export interface DialectUse {
  readonly segments: Seg;
  readonly at: string;
  readonly id: unknown;
  readonly root: boolean;
}
export interface Structure {
  readonly errors: string[];
  readonly extensions: VendorExtension[];
  readonly dialects: DialectUse[];
  /** A field that holds other objects has the wrong JSON type: the rules that walk the document cannot run. */
  readonly malformed: boolean;
}

/** `x-` then not `x-apixa` and not `x-apixa-...` (the prefix is reserved for the profile, EXT-4, Q-15). */
export const isVendorExtension = (key: string): boolean =>
  key.startsWith("x-") && key !== "x-apixa" && !key.startsWith("x-apixa-");
const isReserved = (key: string): boolean => key === "x-apixa" || key.startsWith("x-apixa-");

/**
 * The closed-world check. A vendor extension is accepted at the extension locations of specification section 2.5 and
 * nowhere else (EXT-1); where it is accepted it is recorded, never read. A dialect identifier is recorded wherever it is
 * named; the profile decides whether the place and the value are allowed.
 */
export function inspectStructure(doc: unknown): Structure {
  const errors: string[] = [];
  const extensions: VendorExtension[] = [];
  const dialects: DialectUse[] = [];
  let malformed = false;
  const exec = new Set(EXECUTION_VOCABULARY);
  const executionKeys = (value: unknown, at: string) => {
    // Inside a vendor extension the value is opaque, but execution policy never hides there (DOC-4, Q-13).
    if (Array.isArray(value)) value.forEach((v, i) => executionKeys(v, `${at}[${i}]`));
    else if (isObj(value))
      for (const [k, v] of Object.entries(value)) {
        if (exec.has(k)) errors.push(`${at}.${k}: EXECUTION-POLICY key inside a vendor extension`);
        executionKeys(v, `${at}.${k}`);
      }
  };
  const record = (o: Obj, k: string, at: string, seg: Seg) => {
    extensions.push({ segments: [...seg, k] });
    executionKeys(o[k], `${at}.${k}`);
  };
  /** The declared fields of `shape` have their type and the required ones are present (DOC-5). */
  const types = (o: Obj, shape: Shape, at: string) => {
    for (const [k, type] of Object.entries(shape)) {
      const required = type.endsWith("!");
      if (!Object.hasOwn(o, k)) {
        if (required) errors.push(`${at}.${k}: ${k} is required`);
        continue;
      }
      const check = FIELD_CHECKS[required ? type.slice(0, -1) : type];
      if (!check || check[1](o[k])) continue;
      if (/^(array|object)/.test(type)) malformed = true;
      errors.push(
        `${at}.${k}: ${k} must be ${check[0]} (got ${kindOf(o[k])}); a value is never coerced`,
      );
    }
  };
  const keys = (o: unknown, shape: Shape, at: string, seg: Seg, extensionLocation = false) => {
    if (!isObj(o)) {
      errors.push(`${at}: expected object`);
      return false;
    }
    if (shape.$ref !== undefined && o.$ref !== undefined) {
      for (const k of Object.keys(o))
        if (k !== "$ref")
          errors.push(
            `${at}.${k}: a $ref object takes no other field, ${k} would be ignored (PAR-6)`,
          );
      return true;
    }
    types(o, shape, at);
    for (const k of Object.keys(o)) {
      if (Object.hasOwn(shape, k)) continue;
      if (extensionLocation && isVendorExtension(k)) {
        record(o, k, at, seg);
        continue;
      }
      errors.push(
        `${at}.${k}: ${exec.has(k) ? "EXECUTION-POLICY key" : "unknown key"} not allowed in a contract`,
      );
    }
    return true;
  };
  /** An annotation object of a schema (`xml`, `externalDocs`, `discriminator`), which the profile does not read: its extensions are recorded and the reserved names are refused. */
  const carried = (o: unknown, at: string, seg: Seg) => {
    if (!isObj(o)) return;
    for (const k of Object.keys(o))
      if (isReserved(k)) errors.push(`${at}.${k}: unknown key not allowed in a contract`);
      else if (isVendorExtension(k)) record(o, k, at, seg);
  };
  const map = (
    o: unknown,
    at: string,
    seg: Seg,
    f: (v: unknown, at: string, seg: Seg) => void,
    extensionKeys = false,
  ) => {
    if (!isObj(o)) return;
    for (const [k, v] of Object.entries(o)) {
      if (extensionKeys && isVendorExtension(k)) record(o, k, at, seg);
      else if (extensionKeys && k.startsWith("x-") && isReserved(k))
        errors.push(`${at}.${k}: unknown key not allowed in a contract`);
      else f(v, `${at}.${k}`, [...seg, k]);
    }
  };
  const schema = (s: unknown, at: string, seg: Seg, root: boolean): void => {
    if (typeof s === "boolean") return;
    if (!isObj(s)) {
      errors.push(`${at}: schema must be object|boolean`);
      return;
    }
    for (const [k, v] of Object.entries(s)) {
      if (k === "$schema") dialects.push({ segments: [...seg, k], at: `${at}.${k}`, id: v, root });
      if (!SCHEMA_KEYWORDS.has(k)) {
        if (isVendorExtension(k)) record(s, k, at, seg);
        else
          errors.push(
            `${at}.${k}: ${exec.has(k) ? "EXECUTION-POLICY key" : "unknown schema keyword"}`,
          );
        continue;
      }
      const [expected, holds] = SCHEMA_KEYWORDS.get(k)!;
      if (!holds(v)) {
        errors.push(`${at}.${k}: ${k} must be ${expected} (got ${kindOf(v)})`);
        continue;
      }
      if (["externalDocs", "xml", "discriminator"].includes(k))
        carried(v, `${at}.${k}`, [...seg, k]);
      if (NAME_MAPS.has(k)) map(v, `${at}.${k}`, [...seg, k], (x, a, g) => schema(x, a, g, false));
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
        schema(v, `${at}.${k}`, [...seg, k], false);
      else if (["allOf", "anyOf", "oneOf", "prefixItems"].includes(k))
        (v as unknown[]).forEach((x, i) => schema(x, `${at}.${k}[${i}]`, [...seg, k, i], false));
    }
  };
  const content = (c: unknown, at: string, seg: Seg) =>
    map(c, at, seg, (m, a, g) => {
      if (keys(m, K.media, a, g, true))
        schema((m as Obj).schema, `${a}.schema`, [...g, "schema"], true);
    });
  const param = (p: unknown, at: string, seg: Seg) => {
    if (keys(p, K.parameter, at, seg, true) && !(p as Obj).$ref)
      schema((p as Obj).schema, `${at}.schema`, [...seg, "schema"], true);
  };
  const header = (h: unknown, at: string, seg: Seg) => {
    if (keys(h, K.header, at, seg, true) && !(h as Obj).$ref)
      schema((h as Obj).schema, `${at}.schema`, [...seg, "schema"], true);
  };
  const response = (r: unknown, at: string, seg: Seg) => {
    if (!keys(r, K.response, at, seg, true)) return;
    map((r as Obj).headers, `${at}.headers`, [...seg, "headers"], header);
    content((r as Obj).content, `${at}.content`, [...seg, "content"]);
  };
  const body = (b: unknown, at: string, seg: Seg) => {
    if (keys(b, K.requestBody, at, seg, true))
      content((b as Obj).content, `${at}.content`, [...seg, "content"]);
  };
  const d = doc as Obj;
  if (!keys(d, K.doc, "$", [], true)) return { errors, extensions, dialects, malformed: true };
  if (d.jsonSchemaDialect !== undefined)
    dialects.push({
      segments: ["jsonSchemaDialect"],
      at: "$.jsonSchemaDialect",
      id: d.jsonSchemaDialect,
      root: true,
    });
  if (keys(d.info, K.info, "$.info", ["info"], true)) {
    const { contact, license } = d.info as Obj;
    if (isObj(contact)) keys(contact, K.contact, "$.info.contact", ["info", "contact"], true);
    if (isObj(license)) keys(license, K.license, "$.info.license", ["info", "license"], true);
  }
  // A field of the wrong type is already reported by `keys`: it is read as absent here.
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  list(d.servers).forEach((s, i) => {
    if (keys(s, K.server, `$.servers[${i}]`, ["servers", i], true))
      map(
        (s as Obj).variables,
        `$.servers[${i}].variables`,
        ["servers", i, "variables"],
        (v, a, g) => keys(v, K.serverVariable, a, g, true),
      );
  });
  list(d.tags).forEach((t, i) => keys(t, K.tag, `$.tags[${i}]`, ["tags", i], true));
  map(
    d.paths,
    "$.paths",
    ["paths"],
    (item, at, seg) => {
      if (!keys(item, K.pathItem, at, seg, true)) return;
      list((item as Obj).parameters).forEach((p, i) =>
        param(p, `${at}.parameters[${i}]`, [...seg, "parameters", i]),
      );
      for (const m of METHODS) {
        const op = (item as Obj)[m];
        if (!isObj(op)) continue;
        const a = `${at}.${m}`;
        const g = [...seg, m];
        keys(op, K.operation, a, g, true);
        const o = op;
        list(o.parameters).forEach((p, i) =>
          param(p, `${a}.parameters[${i}]`, [...g, "parameters", i]),
        );
        if (o.requestBody) body(o.requestBody, `${a}.requestBody`, [...g, "requestBody"]);
        if (isObj(o.responses) && !Object.keys(o.responses).some((k) => !k.startsWith("x-")))
          errors.push(`${a}.responses: an operation needs at least one response`);
        map(o.responses, `${a}.responses`, [...g, "responses"], response, true);
        if (o["x-apixa"] !== undefined)
          keys(o["x-apixa"], K.opHint, `${a}.x-apixa`, [...g, "x-apixa"]);
      }
    },
    true,
  );
  if (isObj(d.components)) {
    const c = d.components;
    if (keys(c, K.components, "$.components", ["components"], true)) {
      const at = (name: string) => [`$.components.${name}`, ["components", name]] as const;
      map(c.schemas, at("schemas")[0], [...at("schemas")[1]], (s, a, g) => schema(s, a, g, true));
      map(c.parameters, at("parameters")[0], [...at("parameters")[1]], param);
      map(c.responses, at("responses")[0], [...at("responses")[1]], response);
      map(c.requestBodies, at("requestBodies")[0], [...at("requestBodies")[1]], body);
      map(c.headers, at("headers")[0], [...at("headers")[1]], header);
      map(c.securitySchemes, at("securitySchemes")[0], [...at("securitySchemes")[1]], (s, a, g) => {
        if (!keys(s, K.scheme, a, g, true)) return;
        map(
          (s as Obj).flows,
          `${a}.flows`,
          [...g, "flows"],
          (f, fa, fg) => keys(f, K.flow, fa, fg, true),
          true,
        );
      });
    }
  }
  if (isObj(d["x-apixa"]) && keys(d["x-apixa"], K.apixa, "$.x-apixa", ["x-apixa"]))
    map(
      (d["x-apixa"] as Obj).resources,
      "$.x-apixa.resources",
      ["x-apixa", "resources"],
      (r, a, g) => {
        // A definition, envelope or pagination that is not an object is reported by the resource rules (APX071).
        if (!isObj(r)) return;
        keys(r, K.resource, a, g);
        const x = r;
        if (isObj(x.envelope)) keys(x.envelope, K.envelope, `${a}.envelope`, [...g, "envelope"]);
        if (
          isObj(x.pagination) &&
          keys(x.pagination, K.pagination, `${a}.pagination`, [...g, "pagination"])
        ) {
          const pg = x.pagination;
          if (isObj(pg.params))
            keys(pg.params, K.pagParams, `${a}.pagination.params`, [...g, "pagination", "params"]);
          if (isObj(pg.fields))
            keys(pg.fields, K.pagFields, `${a}.pagination.fields`, [...g, "pagination", "fields"]);
        }
      },
    );
  return { errors, extensions, dialects, malformed };
}

/** The errors only (kept for callers that need nothing else). */
export const checkStructure = (doc: unknown): string[] => inspectStructure(doc).errors;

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

/** The keywords of a schema that hold one schema, a list of them, or a map of them by name. */
export const SCHEMA_SUBSCHEMA_KEYS = [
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
];
export const SCHEMA_ARRAY_KEYS = ["allOf", "anyOf", "oneOf", "prefixItems"];
export const SCHEMA_MAP_KEYS = ["properties", "patternProperties", "$defs", "dependentSchemas"];

/** Visit a schema and every subschema (not data keywords). */
export function walkSchema(
  schema: unknown,
  at: string,
  visit: (schema: Obj, at: string) => void,
): void {
  if (!isObj(schema)) return;
  visit(schema, at);
  for (const k of SCHEMA_SUBSCHEMA_KEYS) walkSchema(schema[k], `${at}.${k}`, visit);
  for (const k of SCHEMA_ARRAY_KEYS)
    if (Array.isArray(schema[k]))
      schema[k].forEach((x: unknown, i: number) => walkSchema(x, `${at}.${k}[${i}]`, visit));
  for (const k of SCHEMA_MAP_KEYS)
    if (isObj(schema[k]))
      for (const [name, sub] of Object.entries(schema[k]))
        walkSchema(sub, `${at}.${k}.${name}`, visit);
}
