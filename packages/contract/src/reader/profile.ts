/**
 * The Apixa contract PROFILE as executable rules (pure and dependency-free: no I/O, no tool, no Node built-in).
 *
 * The profile is a deliberately restricted subset of OpenAPI 3.1. The contract rule for this file:
 *
 *   every OpenAPI construct is either (a) mapped to Core, (b) carried verbatim in the generated sidecar, or
 *   (c) REJECTED here with a stable diagnostic code. Nothing is silently dropped.
 *
 * `validateProfile(doc)` returns diagnostics; any `error` means "do not generate". `PROFILE_RULES` is the single
 * table of codes (tests assert that every error code has a regression case).
 */
import {
  UNSAFE_KEYS,
  inspectStructure,
  effectiveParameters,
  findNonJson,
  findUnsafeKeys,
  listOperations,
  resolveObjectRef,
  resolvePointer,
} from "./checks.js";
import type { Diagnostic } from "../diagnostics.js";
import { pointerFromDisplay } from "./pointer.js";
import { DIALECT_IDS, splitContract } from "./extensions.js";
import { typingProblems } from "./typing.js";

type Obj = Record<string, any>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

export type { Diagnostic, Severity } from "../diagnostics.js";
type Severity = "error" | "warning";

/** code -> what it means. The documentation table in the README is generated from the same facts. */
export const PROFILE_RULES = {
  APX001: [
    "error",
    "document version: `openapi` must be 3.1.x (3.2 is revisited later; ADR 009 decision 2)",
  ],
  APX002: ["error", "the contract must be plain JSON data"],
  APX003: [
    "error",
    "unsafe key (`__proto__`, `constructor`, `prototype`) anywhere in the document",
  ],
  APX004: [
    "error",
    "unknown key / execution-policy key (the profile is closed-world), a missing required field or a field of the wrong type",
  ],
  APX005: ["error", "dangling, non-local or malformed $ref"],
  APX006: ["error", "$ref points at the wrong kind of target or outside `components`"],
  APX007: ["error", "$ref cycle that never reaches a schema body"],
  APX010: ["error", "path or path template not supported by Core's `:name` syntax"],
  APX011: ["error", "two paths are the same template"],
  APX012: ["error", "path parameter declaration problem"],
  APX020: ["error", "operationId missing, duplicated or not a valid contract name"],
  APX021: ["error", "x-apixa resource hint missing, unknown or inconsistent with the path"],
  APX022: [
    "error",
    "x-apixa.builtin does not match the operation (method, path, body), or is set together with name",
  ],
  APX023: ["error", "name is not a valid contract name (characters, or a word Core refuses)"],
  APX024: ["error", "two operations map to the same generated name, or shadow a builtin"],
  APX025: [
    "error",
    "a generated name (derived validator, contract name, component) collides with another or with a generated identifier",
  ],
  APX030: ["error", "unsupported parameter location (cookie, querystring, ...)"],
  APX031: ["error", "unsupported header parameter (Core has no header declarations)"],
  APX032: ["error", "unsupported parameter style/explode (Core serializes with its own defaults)"],
  APX033: ["error", "unsupported parameter schema or missing schema"],
  APX034: ["error", "duplicate parameter"],
  APX035: ["error", "Idempotency-Key is only meaningful on a write operation"],
  APX036: [
    "error",
    "a path-parameter or Idempotency-Key schema states constraints Core cannot enforce",
  ],
  APX040: ["error", "request body on a method that cannot carry one"],
  APX041: ["error", "request body media type is not exactly one application/json entry"],
  APX042: ["error", "multipart/form-data cannot be generated (see README: multipart)"],
  APX050: ["error", "response status not supported (1XX, 3XX or malformed)"],
  APX051: ["error", "operation has no success response"],
  APX052: [
    "error",
    "several success responses with different shapes (Core has one schema.response)",
  ],
  APX053: ["error", "response media type is not exactly one JSON entry, or has no schema"],
  APX054: ["error", "`default` is the only response, so success cannot be told from failure"],
  APX060: ["error", "security requirement names an undeclared scheme or invalid scheme"],
  APX061: ["error", "OAuth scope not declared by the scheme"],
  APX070: [
    "warning",
    "x-apixa envelope/pagination are described contract facts: carried in the sidecar, NOT enforced by Core",
  ],
  APX071: ["error", "resource hint invalid or inconsistent"],
  APX072: ["warning", "resource declared in x-apixa.resources but used by no operation"],
  APX073: ["error", "x-apixa.profile is missing or is not a supported semantic version (1.x.y)"],
  APX080: ["error", "unsupported JSON Schema dialect ($schema)"],
  APX081: [
    "error",
    "readOnly / writeOnly are not supported (one schema serves request and response)",
  ],
  APX082: ["error", "unknown `format` (Ajv strict mode would crash)"],
  APX083: ["error", "`pattern` is invalid, too long or looks catastrophic (ReDoS heuristic)"],
  APX084: [
    "warning",
    "unbounded input for an expensive keyword (format/pattern without maxLength, uniqueItems without maxItems, patternProperties without propertyNames); an ERROR unless `secure: false` is passed explicitly",
  ],
  APX085: [
    "error",
    "a schema keyword cannot apply: its `type` is not stated, or a tuple or conditional is incomplete",
  ],
  APX093: ["error", "servers[0].url must be a concrete absolute http(s) URL"],
  APX090: ["warning", "response headers are documentation only: Core exposes no response headers"],
} as const satisfies Record<string, readonly [Severity, string]>;
export type ProfileCode = keyof typeof PROFILE_RULES;

export interface ProfileOptions {
  /** Core's builtin conventions (method + relative path), used to verify `x-apixa.builtin`. */
  builtins?: Record<string, { method: string; path: string }>;
  /**
   * Treat unbounded expensive keywords (APX084) as errors. DEFAULT: true. `false` is an explicit, loud opt-out
   * (`--allow-unbounded` in the generator); production generation must not use it.
   */
  secure?: boolean;
}

/** Every `format` ajv-formats ("full") registers. Anything else makes Ajv strict mode throw. */
export const KNOWN_FORMATS = [
  "date",
  "time",
  "date-time",
  "duration",
  "uri",
  "uri-reference",
  "uri-template",
  "url",
  "email",
  "hostname",
  "ipv4",
  "ipv6",
  "regex",
  "uuid",
  "json-pointer",
  "json-pointer-uri-fragment",
  "relative-json-pointer",
  "byte",
  "int32",
  "int64",
  "float",
  "double",
  "password",
  "binary",
] as const;
/** Formats that describe numbers/binary, not text: they need no maxLength. */
const NON_TEXT_FORMATS = new Set(["int32", "int64", "float", "double", "byte", "binary"]);

export const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** JS/TS words that cannot be used as an exported const/type name or are poison as an object key. */
export const RESERVED_WORDS = new Set([
  "__proto__",
  "constructor",
  "prototype",
  "preset",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "function",
  "if",
  "import",
  "in",
  "instanceof",
  "new",
  "null",
  "return",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "var",
  "void",
  "while",
  "with",
  "yield",
  "let",
  "static",
  "implements",
  "interface",
  "package",
  "private",
  "protected",
  "public",
  "await",
  "async",
  "of",
  "any",
  "boolean",
  "never",
  "number",
  "object",
  "string",
  "symbol",
  "unknown",
  "bigint",
  "undefined",
  "type",
  "declare",
  "namespace",
  "module",
  "abstract",
  "readonly",
  "keyof",
  "infer",
  "is",
  "asserts",
  "satisfies",
  "as",
  "from",
  "get",
  "set",
]);
/** Identifiers the generated module declares itself (the plan adds the contract-name-derived ones). */
export const GENERATED_IDENTIFIERS = new Set([
  "S",
  "V",
  "components",
  "operations",
  "paths",
  "webhooks",
  "defineApi",
  "ApiRootConfig",
  "fromJsonSchemaValidator",
  "operationMeta",
  "securitySchemes",
  "contractWarnings",
  "contractExtensions",
  "contractDialects",
  "contractServers",
  "contractResources",
  "Promise",
  "Record",
  "NonNullable",
  "Array",
  "Object",
]);

/** Names Core refuses, or reserves for itself (`preset`): never accepted and never mangled (NAM-2). */
const CORE_SAFETY = new Set([...UNSAFE_KEYS, "preset"]);

/**
 * The TypeScript identifier of a contract name (NAM-6), or `undefined` when it is not a valid contract name (NAM-1,
 * NAM-2). Pure and stable: `mangle(mangle(n)) === mangle(n)`, and an ordinary identifier maps to itself.
 */
export function mangle(name: unknown): string | undefined {
  if (typeof name !== "string" || !/^[A-Za-z0-9_.-]+$/.test(name)) return undefined;
  const id = name.replace(/[.-]/g, "_").replace(/^(?=[0-9])/, "_");
  // checked on the result too: `_-proto__` is `__proto__` in disguise
  if (CORE_SAFETY.has(name) || CORE_SAFETY.has(id)) return undefined;
  return RESERVED_WORDS.has(id) || GENERATED_IDENTIFIERS.has(id) ? `${id}_` : id;
}
const NAME_RULE =
  "must use only A-Z, a-z, 0-9, `_`, `.` and `-`, and not be __proto__, constructor, prototype or preset";

/** Keywords that describe a parameter without constraining it. Anything else would be silently unenforced. */
const DESCRIPTIVE = new Set([
  "title",
  "description",
  "example",
  "examples",
  "$comment",
  "deprecated",
]);
/** Core sends a fresh UUID v4 (36 characters) as the idempotency key: only constraints a UUID satisfies are honest. */
const UUID_LENGTH = 36;

const SUCCESS = /^2(\d\d|XX)$/;
const ERROR = /^[45](\d\d|XX)$/;
const JSON_MEDIA = /^application\/(json|[a-z0-9.+-]+\+json)$/;

/** Normalised media type or `undefined` when it carries parameters other than `charset=utf-8`. */
export function normalizeMediaType(key: string): string | undefined {
  const [type, ...params] = key
    .toLowerCase()
    .split(";")
    .map((s) => s.trim());
  if (params.some((p) => p !== "charset=utf-8")) return undefined;
  return type;
}

/** Static ReDoS heuristic. Best effort, NOT a proof: nested quantifiers and overlong patterns are refused. */
export function patternProblem(pattern: string): string | undefined {
  if (pattern.length > 256) return `longer than 256 characters (${pattern.length})`;
  try {
    new RegExp(pattern, "u");
  } catch (error) {
    return `not a valid ECMAScript regular expression with the u flag (${(error as Error).message})`;
  }
  if (
    /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)[+*]|\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)\{\d*,\d*\}/.test(
      pattern,
    )
  )
    return "nested quantifier (a quantified group containing a quantifier), the classic catastrophic-backtracking shape";
  return undefined;
}

const SCHEMA_SUBSCHEMA_KEYS = [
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
const SCHEMA_ARRAY_KEYS = ["allOf", "anyOf", "oneOf", "prefixItems"];
const SCHEMA_MAP_KEYS = ["properties", "patternProperties", "$defs", "dependentSchemas"];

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

/** The Core operation name (OPS-13): the builtin, else the mangled `name`, else the mangled `operationId`. */
export const operationName = (hint: Obj | undefined, operationId: string): string =>
  hint?.builtin ?? mangle(hint?.name ?? operationId) ?? operationId;

/** `{id}` -> `:id` (Core's path syntax). A colon of the contract is literal, so it is escaped. */
export const toCorePath = (p: string): string =>
  p.replace(/:/g, "\\:").replace(/\{([A-Za-z0-9_]+)\}/g, ":$1");

/** Builtins that send a body, and so must declare one; `delete` never sends one (BOD-7). */
const BODY_BUILTINS = new Set(["create", "update", "patch", "createMany", "deleteMany"]);
/** The URLs OpenAPI requires of each OAuth flow (SEC-4). */
const OAUTH_FLOWS: Readonly<Record<string, readonly string[]>> = {
  implicit: ["authorizationUrl"],
  password: ["tokenUrl"],
  clientCredentials: ["tokenUrl"],
  authorizationCode: ["authorizationUrl", "tokenUrl"],
};
const isText = (v: unknown): v is string => typeof v === "string" && v !== "";
/** Core's `parseUnwrapPath` grammar: dot-separated own properties, with an optional leading `$.` (XA-24). */
const isUnwrapPath = (v: unknown): boolean =>
  isText(v) &&
  v
    .replace(/^\$\./, "")
    .split(".")
    .every((part) => part !== "" && !UNSAFE_KEYS.includes(part));
/** The value grammar of the inert `pagination` block (XA-29): what each field must be, and the test. */
const PAGINATION: Readonly<Record<string, [string, (v: unknown) => boolean]>> = {
  strategy: ["page, offset or cursor", (v) => ["page", "offset", "cursor"].includes(v as string)],
  pageBase: ["0 or 1", (v) => v === 0 || v === 1],
  maxPageSize: ["a positive integer", (v) => Number.isInteger(v) && (v as number) > 0],
  params: ["an object of non-empty strings", (v) => isObj(v) && Object.values(v).every(isText)],
  fields: ["an object of non-empty strings", (v) => isObj(v) && Object.values(v).every(isText)],
};

export function validateProfile(input: unknown, options: ProfileOptions = {}): Diagnostic[] {
  const found = readProfile(input, options);
  // VER-9: a document written for a newer MINOR may use what this reader does not know, so a rejection says so.
  const declared = isObj(input) && isObj(input["x-apixa"]) ? input["x-apixa"].profile : undefined;
  if (typeof declared !== "string" || !/^1\.(?:[2-9]|[1-9]\d+)\.\d+$/.test(declared)) return found;
  const hint = ` (this document declares profile ${declared}; this reader implements 1.1)`;
  return found.map((d) => (d.severity === "error" ? { ...d, message: d.message + hint } : d));
}

function readProfile(input: unknown, options: ProfileOptions): Diagnostic[] {
  // `doc` is the contract as written until the structure is checked, then the same contract without its vendor
  // extensions and dialect identifiers: every rule below reads that view.
  let doc: Obj = input as Obj;
  const out: Diagnostic[] = [];
  const report = (code: ProfileCode, path: string, message: string) => {
    let severity: Severity = PROFILE_RULES[code][0];
    if (code === "APX084" && options.secure !== false) severity = "error";
    out.push({ code, severity, message, path, pointer: pointerFromDisplay(doc, path) });
  };

  /* ---- 0. document shape that every later rule relies on ---- */
  if (!isObj(doc)) {
    report("APX002", "$", "the contract must be a JSON object");
    return out;
  }
  for (const m of findNonJson(doc)) report("APX002", m.split(": ")[0] ?? "$", m);
  for (const m of findUnsafeKeys(doc)) report("APX003", m.split(": ")[0] ?? "$", m);
  if (out.some((d) => d.severity === "error")) return out; // cannot walk safely
  const structure = inspectStructure(doc);
  for (const m of structure.errors) {
    const [path = "$", ...rest] = m.split(": ");
    report("APX004", path, rest.join(": "));
  }
  // SCH-1, SCH-2, DOC-12: only the two official identifiers, and `$schema` only in a root Schema Object
  for (const use of structure.dialects) {
    if (!use.root)
      report(
        "APX080",
        use.at,
        "$schema may appear only in a root Schema Object, not in a subschema (SCH-2)",
      );
    else if (typeof use.id !== "string" || !(DIALECT_IDS as readonly string[]).includes(use.id))
      report(
        "APX080",
        use.at,
        `only ${DIALECT_IDS.map((id) => JSON.stringify(id)).join(" and ")} are accepted, compared exactly (got ${JSON.stringify(use.id)})`,
      );
  }
  // Every rule below reads the contract without its vendor extensions and dialect identifiers (EXT-2, SCH-22).
  doc = splitContract(doc, structure).view as Obj;
  if (!/^3\.1\.\d+$/.test(String(doc.openapi))) {
    report(
      "APX001",
      "$.openapi",
      `openapi must be 3.1.x (got ${JSON.stringify(doc.openapi)}); OpenAPI 3.2 is not accepted until 3.2 is revisited (ADR 009 decision 2)`,
    );
  }
  if (!isObj(doc.paths)) {
    report("APX004", "$.paths", "paths must be an object");
    return out;
  }
  // A list or a map of the wrong type is already reported (APX004), and nothing below can walk it.
  if (structure.malformed) return out;
  const hints = doc["x-apixa"] as Obj | undefined;
  if (hints === undefined)
    report("APX073", "$", "x-apixa.profile is required, and the document has no x-apixa block");
  else if (isObj(hints) && hints.profile === undefined)
    report("APX073", "$.x-apixa.profile", 'x-apixa.profile is required (write "1.0.0")');
  else if (
    isObj(hints) &&
    (typeof hints.profile !== "string" || !/^1\.\d+\.\d+$/.test(hints.profile))
  )
    report(
      "APX073",
      "$.x-apixa.profile",
      `unsupported profile version ${JSON.stringify(hints.profile)}: the profile is semantically versioned MAJOR.MINOR.PATCH and this reader supports 1.x.y`,
    );

  /* ---- 1. references: every $ref is local, resolvable, of the right kind, and not an alias cycle ---- */
  const refKinds: Record<string, string> = {
    parameter: "#/components/parameters/",
    response: "#/components/responses/",
    requestBody: "#/components/requestBodies/",
    header: "#/components/headers/",
  };
  // A pointer can also lead into data (`…/User/example`), which no rule has checked: only these are targets.
  const schemaNodes = new Set<unknown>([true, false]);
  for (const schema of Object.values(((doc.components as Obj)?.schemas ?? {}) as Obj))
    walkSchema(schema, "", (s) => schemaNodes.add(s));
  const checkObjectRef = (node: unknown, kind: keyof typeof refKinds, at: string): unknown => {
    if (!isObj(node) || node.$ref === undefined) return node;
    if (typeof node.$ref !== "string" || !node.$ref.startsWith(refKinds[kind]!)) {
      report(
        "APX006",
        at,
        `a ${kind} $ref must point into ${refKinds[kind]}* (got ${JSON.stringify(node.$ref)})`,
      );
      return undefined;
    }
    const target = resolveObjectRef(doc, node);
    const hit = resolvePointer(doc, node.$ref);
    const section = refKinds[kind]!.split("/")[2]!;
    if (
      hit.found &&
      !Object.values(((doc.components as Obj)[section] ?? {}) as Obj).includes(hit.value)
    ) {
      report("APX006", at, `$ref ${JSON.stringify(node.$ref)} leads inside a ${kind}, not to one`);
      return undefined;
    }
    if (target === undefined) {
      report(
        hit.found ? "APX007" : "APX005",
        at,
        `${hit.found ? "cyclic" : "dangling"} $ref ${JSON.stringify(node.$ref)}`,
      );
    }
    return target;
  };
  const checkSchemaRef = (ref: unknown, at: string): void => {
    if (typeof ref !== "string" || !ref.startsWith("#/components/schemas/"))
      report(
        "APX006",
        at,
        `a schema $ref must point into #/components/schemas/* (got ${JSON.stringify(ref)})`,
      );
    else {
      const { found, value } = resolvePointer(doc, ref);
      if (!found) report("APX005", at, `dangling $ref ${JSON.stringify(ref)}`);
      else if (!schemaNodes.has(value))
        report("APX006", at, `$ref ${JSON.stringify(ref)} leads to data, not to a schema`);
    }
  };
  const checkSchemaRefs = (schema: unknown, at: string) =>
    walkSchema(schema, at, (s, where) => {
      if (s.$ref !== undefined) checkSchemaRef(s.$ref, `${where}.$ref`);
      // A mapping value is a schema name or a reference, and tools follow the reference like any other.
      const mapping = isObj(s.discriminator) ? s.discriminator.mapping : undefined;
      if (isObj(mapping))
        for (const [key, ref] of Object.entries(mapping))
          if (typeof ref !== "string" || /[#/\\:]/.test(ref))
            checkSchemaRef(ref, `${where}.discriminator.mapping.${key}`);
    });
  const checkSchema = (schema: unknown, at: string) => {
    checkSchemaRefs(schema, at);
    typingProblems(schema, at, (where, message) => report("APX085", where, message));
    walkSchema(schema, at, (s, where) => {
      for (const k of ["readOnly", "writeOnly"] as const)
        if (s[k] !== undefined)
          report(
            "APX081",
            `${where}.${k}`,
            `${k} changes what is valid in a request vs a response, but Core has ONE schema per role and the generated validator ignores it; model separate request/response schemas instead`,
          );
      if (typeof s.format === "string" && !(KNOWN_FORMATS as readonly string[]).includes(s.format))
        report(
          "APX082",
          `${where}.format`,
          `unknown format ${JSON.stringify(s.format)} (supported: ${KNOWN_FORMATS.join(", ")})`,
        );
      const patterns: [string, string][] = [];
      if (typeof s.pattern === "string") patterns.push([`${where}.pattern`, s.pattern]);
      if (isObj(s.patternProperties))
        for (const k of Object.keys(s.patternProperties))
          patterns.push([`${where}.patternProperties.${k}`, k]);
      for (const [pat, source] of patterns) {
        const problem = patternProblem(source);
        if (problem) report("APX083", pat, `pattern ${JSON.stringify(source)} is ${problem}`);
      }
      const textual = typeof s.format === "string" && !NON_TEXT_FORMATS.has(s.format);
      if (
        (textual || typeof s.pattern === "string") &&
        s.maxLength === undefined &&
        s.enum === undefined &&
        s.const === undefined
      )
        report(
          "APX084",
          where,
          "format/pattern without maxLength: validation time grows with the string length (Ajv security guidance)",
        );
      if (s.uniqueItems === true && s.maxItems === undefined)
        report(
          "APX084",
          where,
          "uniqueItems without maxItems: validation is quadratic in the array length (Ajv security guidance)",
        );
      if (isObj(s.patternProperties) && s.propertyNames === undefined)
        report(
          "APX084",
          where,
          "patternProperties without propertyNames bounds (Ajv security guidance)",
        );
    });
  };

  /* names: valid (NAM-1, NAM-2), and two of one kind never share a TypeScript name (NAM-4) */
  const checkNames = (names: string[], kind: string, at: string) => {
    const owners = new Map<string, string>();
    for (const name of names) {
      const id = mangle(name);
      if (id === undefined) {
        report("APX023", `${at}.${name}`, `${kind} name ${JSON.stringify(name)} ${NAME_RULE}`);
        continue;
      }
      const other = owners.get(id);
      if (other === undefined) owners.set(id, name);
      else
        report(
          "APX025",
          `${at}.${name}`,
          `${kind} names ${JSON.stringify(other)} and ${JSON.stringify(name)} are both ${id} in TypeScript; rename one`,
        );
    }
  };

  const components = (doc.components ?? {}) as Obj;
  const schemas = (components.schemas ?? {}) as Obj;
  checkNames(Object.keys(schemas), "schema", "$.components.schemas");
  for (const [name, schema] of Object.entries(schemas)) {
    const at = `$.components.schemas.${name}`;
    checkSchema(schema, at);
    // alias cycle: A -> B -> A made only of $refs never reaches a schema body
    const seen = new Set<string>([`#/components/schemas/${name}`]);
    let cur: unknown = schema;
    while (isObj(cur) && typeof cur.$ref === "string" && Object.keys(cur).length === 1) {
      if (seen.has(cur.$ref)) {
        report("APX007", at, `schema is a $ref alias cycle (${[...seen, cur.$ref].join(" -> ")})`);
        break;
      }
      seen.add(cur.$ref);
      cur = resolvePointer(doc, cur.$ref).value;
    }
  }
  /* ---- 3. security schemes (descriptions only; scopes are carried to the sidecar) ---- */
  const securitySchemes = (components.securitySchemes ?? {}) as Obj;
  for (const [name, scheme] of Object.entries(securitySchemes)) {
    const at = `$.components.securitySchemes.${name}`;
    if (!isObj(scheme)) continue;
    const t = scheme.type;
    if (!["http", "apiKey", "oauth2", "openIdConnect", "mutualTLS"].includes(t))
      report("APX060", at, `unsupported security scheme type ${JSON.stringify(t)}`);
    if (t === "http" && typeof scheme.scheme !== "string")
      report("APX060", at, "http scheme needs `scheme` (bearer, basic, ...)");
    if (
      t === "apiKey" &&
      (typeof scheme.name !== "string" || !["header", "query", "cookie"].includes(scheme.in))
    )
      report("APX060", at, "apiKey scheme needs `name` and `in` (header|query|cookie)");
    if (t === "oauth2") {
      if (!isObj(scheme.flows) || Object.keys(scheme.flows).length === 0)
        report("APX060", at, "oauth2 scheme needs `flows` with at least one flow");
      else
        for (const [flow, f] of Object.entries(scheme.flows)) {
          const urls = Object.hasOwn(OAUTH_FLOWS, flow) ? OAUTH_FLOWS[flow]! : undefined;
          if (!urls)
            report(
              "APX060",
              `${at}.flows.${flow}`,
              `unknown OAuth flow ${JSON.stringify(flow)} (${Object.keys(OAUTH_FLOWS).join(", ")})`,
            );
          if (!isObj(f)) continue;
          for (const url of urls ?? [])
            if (!isText(f[url]))
              report("APX060", `${at}.flows.${flow}.${url}`, `the ${flow} flow needs \`${url}\``);
          if (!isObj(f.scopes) || Object.values(f.scopes).some((v) => typeof v !== "string"))
            report(
              "APX060",
              `${at}.flows.${flow}.scopes`,
              `the ${flow} flow needs a \`scopes\` map of scope to description`,
            );
        }
    }
    if (t === "openIdConnect" && typeof scheme.openIdConnectUrl !== "string")
      report("APX060", at, "openIdConnect scheme needs `openIdConnectUrl`");
  }
  const scopesOf = (name: string): Set<string> => {
    const s = securitySchemes[name];
    const scopes = new Set<string>();
    if (isObj(s) && s.type === "oauth2" && isObj(s.flows))
      for (const flow of Object.values(s.flows))
        if (isObj(flow) && isObj(flow.scopes))
          for (const k of Object.keys(flow.scopes)) scopes.add(k);
    return scopes;
  };
  const checkSecurity = (reqs: unknown, at: string) => {
    if (reqs === undefined) return;
    if (!Array.isArray(reqs)) {
      report("APX060", at, "security must be an array of requirement objects");
      return;
    }
    reqs.forEach((req, i) => {
      if (!isObj(req)) {
        report("APX060", `${at}[${i}]`, "a security requirement must be an object");
        return;
      }
      for (const [name, scopes] of Object.entries(req)) {
        const where = `${at}[${i}].${name}`;
        if (!isObj(securitySchemes[name])) {
          report(
            "APX060",
            where,
            `security requirement names scheme ${JSON.stringify(name)} which is not declared in components.securitySchemes`,
          );
          continue;
        }
        if (!Array.isArray(scopes) || scopes.some((x) => typeof x !== "string")) {
          report("APX060", where, "scopes must be an array of strings");
          continue;
        }
        if (securitySchemes[name].type === "oauth2") {
          const declared = scopesOf(name);
          for (const scope of scopes as string[])
            if (!declared.has(scope))
              report(
                "APX061",
                where,
                `scope ${JSON.stringify(scope)} is not declared by any flow of ${JSON.stringify(name)}`,
              );
        }
      }
    });
  };
  checkSecurity(doc.security, "$.security");

  /* ---- 4. x-apixa.resources ---- */
  // Malformed maps are errors, never treated as "no resources": the planner only ever sees a validated map.
  if (doc["x-apixa"] !== undefined && !isObj(doc["x-apixa"]))
    report("APX071", "$.x-apixa", "x-apixa must be an object");
  if (hints?.resources !== undefined && !isObj(hints.resources))
    report(
      "APX071",
      "$.x-apixa.resources",
      `x-apixa.resources must be an object map of resource name -> definition (got ${Array.isArray(hints.resources) ? "an array" : hints.resources === null ? "null" : typeof hints.resources})`,
    );
  const resources = (isObj(hints?.resources) ? hints!.resources : {}) as Obj;
  const resourcePaths = new Map<string, string>();
  checkNames(Object.keys(resources), "resource", "$.x-apixa.resources");
  for (const [name, r] of Object.entries(resources)) {
    const at = `$.x-apixa.resources.${name}`;
    if (!isObj(r)) {
      report(
        "APX071",
        at,
        `resource definition must be an object with a path (got ${Array.isArray(r) ? "an array" : r === null ? "null" : typeof r})`,
      );
      continue;
    }
    if (
      typeof r.path !== "string" ||
      !/^\/[^{}?#]*$/.test(r.path) ||
      (r.path.length > 1 && r.path.endsWith("/"))
    )
      report(
        "APX071",
        `${at}.path`,
        `resource path must be "/..." without template parameters, query, fragment or trailing slash (got ${JSON.stringify(r.path)})`,
      );
    else if (resourcePaths.has(r.path))
      report(
        "APX071",
        `${at}.path`,
        `resource path ${r.path} is also used by ${resourcePaths.get(r.path)}`,
      );
    else resourcePaths.set(r.path, name);
    if (r.idKey !== undefined && (!isText(r.idKey) || UNSAFE_KEYS.includes(r.idKey)))
      report(
        "APX071",
        `${at}.idKey`,
        `idKey must be a non-empty string other than ${UNSAFE_KEYS.join(", ")} (got ${JSON.stringify(r.idKey)})`,
      );
    for (const k of ["envelope", "pagination"] as const) {
      if (r[k] === undefined) continue;
      // A present-but-malformed fact (null, an array, a string) must not be carried as if it were understood.
      if (!isObj(r[k])) {
        report("APX071", `${at}.${k}`, `${k} must be an object`);
        continue;
      }
      report(
        "APX070",
        `${at}.${k}`,
        `x-apixa ${k} is carried in the generated sidecar (contractResources) as a contract fact; Core does not enforce or implement it`,
      );
    }
    // Inert, but the grammar is fixed in 1.0.0: tightening it later would be a MAJOR change (Q-14).
    if (isObj(r.envelope) && r.envelope.unwrap !== undefined && !isUnwrapPath(r.envelope.unwrap))
      report(
        "APX071",
        `${at}.envelope.unwrap`,
        `unwrap must be a dot path such as "data" or "meta.item" (got ${JSON.stringify(r.envelope.unwrap)})`,
      );
    if (isObj(r.pagination))
      for (const [field, [expected, holds]] of Object.entries(PAGINATION))
        if (r.pagination[field] !== undefined && !holds(r.pagination[field]))
          report(
            "APX071",
            `${at}.pagination.${field}`,
            `${field} must be ${expected} (got ${JSON.stringify(r.pagination[field])})`,
          );
  }

  /* ---- 5. parameters, bodies and responses: one check each, for an operation and for an unused component (CMP-9) ---- */
  const resolveSchemaObject = (schema: unknown): Obj | undefined => {
    const seen = new Set<unknown>();
    let cur = schema;
    while (isObj(cur) && typeof cur.$ref === "string" && !seen.has(cur)) {
      seen.add(cur);
      cur = resolvePointer(doc, cur.$ref).value;
    }
    return isObj(cur) ? cur : undefined;
  };
  const typesOf = (schema: unknown): string[] =>
    [resolveSchemaObject(schema)?.type].flat().filter((t): t is string => typeof t === "string");
  /** True when `null` is one of the types a schema states, directly or in a union (`anyOf: [T, { type: "null" }]`). */
  const allowsNull = (schema: unknown, seen = new Set<unknown>()): boolean => {
    const s = resolveSchemaObject(schema);
    if (!s || seen.has(s)) return false;
    seen.add(s);
    return (
      typesOf(s).includes("null") ||
      [s.anyOf, s.oneOf].flat().some((member) => isObj(member) && allowsNull(member, seen))
    );
  };
  const unenforced = (schema: Obj | undefined, allowed: Set<string>): string[] =>
    Object.keys(schema ?? {}).filter((k) => !allowed.has(k) && !DESCRIPTIVE.has(k));

  /** The parameters, bodies and responses an operation's checks reached; the rest are checked at the end. */
  const checked = new Set<Obj>();
  /** `use` is the operation that applies the parameter; without it, only the rules of the parameter itself run. */
  const checkParameter = (
    p: Obj,
    pAt: string,
    use?: { method: string; path: string; templateNames: Set<string> },
  ): void => {
    checked.add(p);
    if (!["path", "query", "header"].includes(p.in)) {
      report(
        "APX030",
        pAt,
        `parameter location ${JSON.stringify(p.in)} is not supported (path, query and the Idempotency-Key header only)`,
      );
      return;
    }
    if (!isObj(p.schema))
      report(
        "APX033",
        pAt,
        "a parameter needs a `schema` (content-encoded parameters are not supported)",
      );
    else checkSchema(p.schema, `${pAt}.schema`);
    if (p.in === "path") {
      if (use && !use.templateNames.has(p.name))
        report("APX012", pAt, `path parameter "${p.name}" is not in the path template ${use.path}`);
      if (!use && p.required !== true)
        report("APX012", pAt, `path parameter "${p.name}" must be required:true`);
      if (typesOf(p.schema).some((t) => !["string", "integer", "number"].includes(t)))
        report("APX033", pAt, "a path parameter must be a string, integer or number");
      if (p.style !== undefined && p.style !== "simple")
        report(
          "APX032",
          pAt,
          `path style ${JSON.stringify(p.style)} is not supported (only the default "simple")`,
        );
      const constraints = unenforced(resolveSchemaObject(p.schema), new Set(["type"]));
      if (constraints.length)
        report(
          "APX036",
          pAt,
          `path parameter schema constraints (${constraints.join(", ")}) cannot be enforced: Core substitutes :${p.name} without validating it. Keep only \`type\`, or validate in application code`,
        );
    } else if (p.in === "query") {
      if (p.style !== undefined && p.style !== "form")
        report(
          "APX032",
          pAt,
          `query style ${JSON.stringify(p.style)} is not supported (only the default "form")`,
        );
      if (p.explode === false)
        report(
          "APX032",
          pAt,
          "explode:false (comma-separated) is not supported: Core repeats array keys by default",
        );
      const types = typesOf(p.schema);
      if (types.includes("object"))
        report("APX033", pAt, "an object-valued query parameter (deepObject) is not supported");
      if (allowsNull(p.schema))
        report(
          "APX033",
          pAt,
          "a query parameter cannot be null: Core omits or writes null by a client setting, which a contract cannot state. Make it optional instead",
        );
      if (types.includes("array")) {
        const items = isObj(p.schema) ? typesOf(p.schema.items) : [];
        if (items.includes("object") || items.includes("array"))
          report("APX033", pAt, "an array query parameter must hold scalars");
      }
    } else {
      const lower = String(p.name).toLowerCase();
      if (["accept", "content-type", "authorization"].includes(lower)) return; // OpenAPI: SHALL be ignored
      if (lower !== "idempotency-key") {
        report(
          "APX031",
          pAt,
          `header parameter ${JSON.stringify(p.name)} is not supported: Core has no per-operation header declaration, so it would be silently dropped. Set headers in application code (headersProvider) instead`,
        );
      } else if (use && ["GET", "HEAD", "OPTIONS"].includes(use.method)) {
        report(
          "APX035",
          pAt,
          `Idempotency-Key on ${use.method}: Core only sends it for write operations`,
        );
      } else if (typesOf(p.schema).some((t) => t !== "string")) {
        report("APX033", pAt, "Idempotency-Key must be a string");
      } else {
        const own = resolveSchemaObject(p.schema);
        const constraints = unenforced(own, new Set(["type", "minLength", "maxLength", "format"]));
        if (
          constraints.length ||
          (own?.format !== undefined && own.format !== "uuid") ||
          (typeof own?.minLength === "number" && own.minLength > UUID_LENGTH) ||
          (typeof own?.maxLength === "number" && own.maxLength < UUID_LENGTH)
        )
          report(
            "APX036",
            pAt,
            `Idempotency-Key is generated by Core as a UUID (${UUID_LENGTH} characters): only type string, minLength <= ${UUID_LENGTH}, maxLength >= ${UUID_LENGTH} and format uuid can hold${constraints.length ? `; unsupported: ${constraints.join(", ")}` : ""}`,
          );
      }
    }
  };

  const checkBody = (body: Obj, at: string): void => {
    checked.add(body);
    if (isObj(body.content)) {
      const entries = Object.entries(body.content as Obj);
      if (entries.length !== 1) {
        report(
          "APX041",
          `${at}.content`,
          `exactly one request media type is supported (got ${entries.length}: ${entries.map(([k]) => k).join(", ") || "none"})`,
        );
      }
      for (const [media, entry] of entries) {
        const normal = normalizeMediaType(media);
        if (normal === "multipart/form-data")
          report(
            "APX042",
            `${at}.content`,
            "multipart/form-data is rejected: Core needs resource-level `fileFields` and File/Blob instances that a JSON Schema validator cannot check, so this part stays hand-written",
          );
        else if (normal !== "application/json")
          report(
            "APX041",
            `${at}.content`,
            `request media type ${JSON.stringify(media)} is not supported: Core sends application/json`,
          );
        else if (!isObj(entry) || entry.schema === undefined)
          report("APX041", `${at}.content`, "the application/json entry needs a schema");
        else checkSchema(entry.schema, `${at}.content.${media}.schema`);
      }
    } else {
      report("APX041", at, "a request body needs `content`");
    }
  };

  /** Checks one response and returns its shape, to compare the success responses of an operation. */
  const checkResponse = (resp: Obj, rAt: string): string => {
    checked.add(resp);
    if (isObj(resp.headers) && Object.keys(resp.headers).length)
      report(
        "APX090",
        `${rAt}.headers`,
        `declared response headers (${Object.keys(resp.headers).join(", ")}) are documentation only: Core exposes no response headers`,
      );
    if (isObj(resp.headers))
      for (const [name, header] of Object.entries(resp.headers)) {
        const hAt = `${rAt}.headers.${name}`;
        const h = checkObjectRef(header, "header", hAt);
        if (h === header && isObj(h)) checkSchema(h.schema, `${hAt}.schema`);
      }
    const content = isObj(resp.content) ? Object.entries(resp.content) : [];
    let shape = "none";
    if (content.length > 1) {
      report(
        "APX053",
        `${rAt}.content`,
        `exactly one response media type is supported (got ${content.map(([k]) => k).join(", ")})`,
      );
    } else if (content.length === 1) {
      const [media, entry] = content[0]!;
      const normal = normalizeMediaType(media);
      if (normal === undefined || !JSON_MEDIA.test(normal)) {
        report(
          "APX053",
          `${rAt}.content`,
          `response media type ${JSON.stringify(media)} is not supported: only application/json and +json types are parsed and validated`,
        );
      } else if (!isObj(entry) || entry.schema === undefined) {
        report(
          "APX053",
          `${rAt}.content.${media}`,
          "the JSON entry needs a schema (a body with no stated shape cannot be validated)",
        );
      } else {
        checkSchema(entry.schema, `${rAt}.content.${media}.schema`);
        shape = JSON.stringify(entry.schema);
      }
    }
    return shape;
  };

  /* ---- 6. operations ---- */
  const normalizedPaths = new Map<string, string>();
  const usedResources = new Set<string>();
  const namesByResource = new Map<string, Map<string, { original: string; where: string }>>();
  const operationIds = new Map<string, { original: string; where: string }>();

  for (const [path, item] of Object.entries(doc.paths as Obj)) {
    const at = `$.paths.${path}`;
    if (!/^\/[^?#]*$/.test(path) || /\/\//.test(path))
      report(
        "APX010",
        at,
        `path must start with "/" and contain no query, fragment or empty segment`,
      );
    const templates = [...path.matchAll(/\{([^}]*)\}/g)].map((m) => m[1] ?? "");
    for (const t of templates)
      if (!/^[A-Za-z0-9_]+$/.test(t))
        report(
          "APX010",
          at,
          `path parameter {${t}} must match [A-Za-z0-9_]+ because Core writes it as :${t}`,
        );
    if (/[{}]/.test(path.replace(/\{[^}]*\}/g, "")))
      report("APX010", at, "unbalanced braces in path template");
    const normal = path.replace(/\{[^}]*\}/g, "{}");
    if (normalizedPaths.has(normal) && normalizedPaths.get(normal) !== path)
      report("APX011", at, `${path} and ${normalizedPaths.get(normal)} are the same path template`);
    normalizedPaths.set(normal, path);
    if (!isObj(item)) continue;
    ((item.parameters ?? []) as unknown[]).forEach((p, i) => {
      checkObjectRef(p, "parameter", `${at}.parameters[${i}]`);
    });
  }

  for (const { method, path, op, item } of listOperations(doc)) {
    const at = `$.paths.${path}.${method}`;
    const M = method.toUpperCase();
    const idAt = `${at}.operationId`;
    if (!isText(op.operationId)) report("APX020", idAt, "missing operationId");
    else if (mangle(op.operationId) === undefined)
      report("APX020", idAt, `operationId ${JSON.stringify(op.operationId)} ${NAME_RULE}`);
    else {
      const id = mangle(op.operationId)!;
      const other = operationIds.get(id);
      if (other === undefined)
        operationIds.set(id, { original: op.operationId, where: `${M} ${path}` });
      else if (other.original === op.operationId)
        report(
          "APX020",
          idAt,
          `duplicate operationId "${op.operationId}" (${other.where} and ${M} ${path})`,
        );
      else
        report(
          "APX025",
          idAt,
          `operationIds ${JSON.stringify(other.original)} and ${JSON.stringify(op.operationId)} are both ${id} in TypeScript; rename one`,
        );
    }

    /* resource & builtin hints */
    const hint = op["x-apixa"] as Obj | undefined;
    const resource = hint?.resource;
    let rel: string | undefined;
    if (typeof resource !== "string") {
      report(
        "APX021",
        `${at}.x-apixa.resource`,
        "x-apixa.resource is required: the generator never guesses resources",
      );
    } else if (!isObj(resources[resource]) || typeof resources[resource].path !== "string") {
      report(
        "APX021",
        `${at}.x-apixa.resource`,
        `resource ${JSON.stringify(resource)} is not declared in x-apixa.resources`,
      );
    } else {
      usedResources.add(resource);
      const base = resources[resource].path as string;
      if (path === base || path.startsWith(`${base}/`) || path.startsWith(`${base}:`))
        rel = toCorePath(path.slice(base.length));
      else
        report(
          "APX021",
          at,
          `${path} is outside resource ${resource} (${base}): an operation path must equal the resource path or continue it after a "/" or a ":"`,
        );
    }
    if (hint?.name !== undefined && mangle(hint.name) === undefined)
      report(
        "APX023",
        `${at}.x-apixa.name`,
        `operation name ${JSON.stringify(hint.name)} ${NAME_RULE}`,
      );
    if (hint?.builtin !== undefined && hint.name !== undefined)
      report(
        "APX022",
        `${at}.x-apixa.name`,
        `name and builtin are set together: the operation is called ${JSON.stringify(hint.builtin)} and name would be ignored. Remove one`,
      );
    if (hint?.builtin !== undefined) {
      const convention = Object.hasOwn(options.builtins ?? {}, hint.builtin)
        ? options.builtins![hint.builtin]
        : undefined;
      if (!convention)
        report(
          "APX022",
          `${at}.x-apixa.builtin`,
          `unknown builtin ${JSON.stringify(hint.builtin)}`,
        );
      else if (rel !== undefined && (convention.method !== M || convention.path !== rel))
        report(
          "APX022",
          `${at}.x-apixa.builtin`,
          `builtin "${hint.builtin}" is ${convention.method} <resource>${convention.path} but this operation is ${M} <resource>${rel}`,
        );
      else if (op.requestBody !== undefined && hint.builtin === "delete")
        report(
          "APX022",
          `${at}.requestBody`,
          'the builtin "delete" sends no body; declare a custom operation (x-apixa.name) for a DELETE with a body',
        );
      else if (op.requestBody === undefined && BODY_BUILTINS.has(hint.builtin))
        report(
          "APX022",
          `${at}.requestBody`,
          `the builtin "${hint.builtin}" sends a body, so the operation must declare a requestBody`,
        );
    }
    if (typeof resource === "string" && typeof op.operationId === "string") {
      const names = namesByResource.get(resource) ?? new Map();
      namesByResource.set(resource, names);
      const name = operationName(hint, op.operationId);
      const original = String(hint?.builtin ?? hint?.name ?? op.operationId);
      const other = names.get(name);
      if (other)
        report(
          "APX024",
          at,
          `generated operation name "${name}" is also used by ${other.where} in resource ${resource}${original === other.original ? "" : ` (from the names ${JSON.stringify(other.original)} and ${JSON.stringify(original)})`}`,
        );
      else names.set(name, { original, where: `${M} ${path}` });
      const shadowed = [original, name].find((n) => Object.hasOwn(options.builtins ?? {}, n));
      if (hint?.builtin === undefined && shadowed !== undefined)
        report(
          "APX024",
          at,
          `custom operation name "${shadowed}" shadows the builtin of the same name; rename it (x-apixa.name) or declare x-apixa.builtin`,
        );
    }

    /* parameters */
    const { params, duplicates } = effectiveParameters(doc, item, op);
    for (const d of duplicates) report("APX034", at, `duplicate ${d}`);
    ((op.parameters ?? []) as unknown[]).forEach((p, i) =>
      checkObjectRef(p, "parameter", `${at}.parameters[${i}]`),
    );
    const templateNames = new Set([...path.matchAll(/\{([^}]*)\}/g)].map((m) => m[1] ?? ""));
    for (const p of params)
      checkParameter(p, `${at}.parameters.${p.name}`, { method: M, path, templateNames });
    for (const t of templateNames) {
      const p = params.find((q) => q.in === "path" && q.name === t);
      if (!p) continue; // missing declaration is already reported by the shared path-parameter check
      if (p.required !== true)
        report("APX012", `${at}.parameters.${t}`, `path parameter "${t}" must be required:true`);
    }
    for (const t of templateNames)
      if (t !== "" && !params.some((q) => q.in === "path" && q.name === t))
        report("APX012", at, `path template {${t}} has no path parameter declaration`);

    /* request body */
    if (op.requestBody !== undefined) {
      const body = checkObjectRef(op.requestBody, "requestBody", `${at}.requestBody`) as
        Obj | undefined;
      if (["GET", "HEAD"].includes(M))
        report("APX040", `${at}.requestBody`, `${M} cannot carry a request body in fetch`);
      if (isObj(body)) checkBody(body, `${at}.requestBody`);
    }

    /* responses */
    const successShapes = new Map<string, string>();
    let sawSuccess = false;
    const statuses = Object.keys(op.responses ?? {});
    for (const status of statuses) {
      const rAt = `${at}.responses.${status}`;
      const isSuccess = SUCCESS.test(status);
      const isError = ERROR.test(status) || status === "default";
      if (!isSuccess && !isError) {
        report(
          "APX050",
          rAt,
          `response status ${JSON.stringify(status)} is not supported: use 2xx/2XX for success, 4xx/5xx/4XX/5XX/default for errors (redirects and informational responses are Core transport behavior)`,
        );
        continue;
      }
      const resp = checkObjectRef(op.responses[status], "response", rAt) as Obj | undefined;
      if (!isObj(resp)) continue;
      const shape = checkResponse(resp, rAt);
      if (isSuccess) {
        sawSuccess = true;
        successShapes.set(status, shape);
      }
    }
    if (statuses.length > 0 && !sawSuccess) {
      report(
        statuses.length === 1 && statuses[0] === "default" ? "APX054" : "APX051",
        `${at}.responses`,
        statuses.length === 1 && statuses[0] === "default"
          ? "`default` is the only response: it covers success and failure alike, so the client cannot tell which schema applies. Declare an explicit 2xx"
          : "the operation declares no 2xx/2XX response",
      );
    }
    if (new Set(successShapes.values()).size > 1)
      report(
        "APX052",
        `${at}.responses`,
        `success responses ${[...successShapes.keys()].join(", ")} have different shapes, but Core has ONE schema.response per operation. Give them one schema or split the operation`,
      );
    checkSecurity(op.security, `${at}.security`);
  }

  for (const name of Object.keys(resources))
    if (!usedResources.has(name))
      report("APX072", `$.x-apixa.resources.${name}`, `resource ${name} has no operation`);

  /* what no operation uses: overridden path-level parameters, and the other components (CMP-9) */
  for (const [path, item] of Object.entries(doc.paths as Obj))
    if (isObj(item))
      ((item.parameters ?? []) as unknown[]).forEach((p, i) => {
        if (isObj(p) && p.$ref === undefined && !checked.has(p))
          checkParameter(p, `$.paths.${path}.parameters[${i}]`);
      });
  const each = (
    kind: "parameters" | "headers" | "responses" | "requestBodies",
    refKind: keyof typeof refKinds,
    check: (component: Obj, at: string) => void,
  ) => {
    for (const [name, c] of Object.entries((components[kind] ?? {}) as Obj)) {
      const at = `$.components.${kind}.${name}`;
      if (isObj(c) && c.$ref !== undefined) checkObjectRef(c, refKind, at);
      else if (isObj(c) && !checked.has(c)) check(c, at);
    }
  };
  each("responses", "response", checkResponse);
  each("parameters", "parameter", (p, at) => checkParameter(p, at));
  each("requestBodies", "requestBody", checkBody);
  for (const [name, h] of Object.entries((components.headers ?? {}) as Obj))
    if (isObj(h) && h.schema !== undefined)
      checkSchema(h.schema, `$.components.headers.${name}.schema`);
    else checkObjectRef(h, "header", `$.components.headers.${name}`);
  return out;
}

/** Convenience: only the errors. */
export { errorsOf } from "../diagnostics.js";

export { formatDiagnostic } from "../diagnostics.js";
