/**
 * Contract -> generation PLAN -> `defineApi` module text (pure and dependency-free).
 *
 * Everything that is a DECISION about how a contract maps to Core lives here so it can be unit-tested without Ajv,
 * esbuild or openapi-typescript (those only run in `tools/generate.mjs`):
 *   - which parameters apply (operation-level overrides path-level),
 *   - which response is "the" success response, which bodies are optional,
 *   - names of derived validators and of the generated constants (collision-free by construction),
 *   - the JSON Schemas handed to Ajv (every `$ref` rewritten, nested pointers included),
 *   - the text of the generated module.
 * A plan is only built from a contract that passed `validateProfile` without errors.
 */
import { effectiveParameters, listOperations, resolveObjectRef } from "../reader/checks.js";
import {
  GENERATED_IDENTIFIERS,
  RESERVED_WORDS,
  errorsOf,
  formatDiagnostic,
  mangle,
  normalizeMediaType,
  operationName,
  toCorePath,
  validateProfile,
} from "../reader/profile.js";
import type { Diagnostic, ProfileOptions } from "../reader/profile.js";
import { pointerFromDisplay } from "../reader/pointer.js";
import { splitContract } from "../reader/extensions.js";
import { applyViews } from "../reader/views.js";
import type { CarriedDialect, CarriedExtension } from "../reader/extensions.js";

type Obj = Record<string, any>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

export interface PlanOptions extends ProfileOptions {
  /** Contract name: `store` -> `StoreApi`, `storeConfig`, `store`. Must be a lower-case identifier. */
  name: string;
  /** Import specifier of the Standard Schema adapter, as seen from the generated module. */
  adapterImport: string;
  /** Import specifier of the generated types module (`./store.types.js`). */
  typesImport: string;
}

/** How a constant is built: `required`, `optional` (type includes undefined: bodies) or `acceptUndefined` (runtime only: queries). */
export type Presence = "required" | "optional" | "acceptUndefined";
export interface PlannedOperation {
  operationId: string;
  method: string;
  /** OpenAPI template, e.g. `/users/{id}`. */
  path: string;
  /** Path relative to the resource, in Core syntax (`/:id`). */
  rel: string;
  resource: string;
  name: string;
  builtin?: string;
  /** The operation reads although its method writes (XA-31). */
  readOnly?: boolean;
  /** Whether sending the request twice is safe (XA-32). */
  safeToRetry?: boolean;
  query?: { export: string; optional: boolean };
  body?: { export: string; optional: boolean };
  response?: { export: string; schema: Obj; status: string };
  /**
   * The `schema.error` status map (RSP-9): one entry per declared error status, keyed `404`, `4XX` or `default`.
   * A response with no body is an entry that accepts only the empty body. Absent when no error has a body.
   */
  errors?: { key: string; export: string }[];
  idempotent: boolean;
  summary: string | null;
  deprecated: boolean;
  tags: string[];
  security: Record<string, string[]>[];
}
export interface PlannedResource {
  /** The generated (mangled) name. */
  name: string;
  path: string;
  idKey?: string;
  /** Described contract facts, carried in the sidecar and NOT enforced by Core. */
  envelope?: Obj;
  pagination?: Obj;
  entity?: string;
  operations: PlannedOperation[];
}
export interface DerivedSchema {
  name: string;
  schema: Obj;
  type: string;
}
type Names = Record<string, string>;
export interface ContractPlan {
  name: string;
  baseURL: string;
  resources: PlannedResource[];
  /** Component schema names as the contract writes them, in document order; the generated name is `mangle(name)`. */
  components: string[];
  derived: DerivedSchema[];
  /** export name -> TypeScript type expression (openapi-typescript names). */
  typeOf: Record<string, string>;
  /** [export name, presence] pairs the config uses, in order of first use. */
  usages: [string, Presence][];
  warnings: Diagnostic[];
  /** Every DECLARED resource (used or not): path and the described facts, carried verbatim in the sidecar. */
  facts: Record<string, Obj>;
  securitySchemes: Record<string, Obj>;
  servers: { url: string; description?: string; variables?: Obj }[];
  info: { title: string; version: string };
  /** Vendor extensions of the contract, verbatim, by the pointer of the object that holds them (EXT-3). Never read. */
  extensions: readonly CarriedExtension[];
  /** For every name that mangling changed: generated name -> contract name (NAM-7). An operation is `resource.name`. */
  names: { schemas: Names; resources: Names; operations: Names };
  /** The dialect identifiers the contract named, by pointer (SCH-1). Removed before any validator is compiled (SCH-23). */
  dialects: readonly CarriedDialect[];
}

/* ------------------------------------------------------------------------------------------------ */

/** The generated name of a contract name the profile accepted. */
const mangled = (name: string): string => mangle(name)!;

export const schemaId = (name: string): string => `apixa-contract:/schemas/${name}`;
const DATA_KEYWORDS = new Set(["enum", "const", "default", "examples", "example"]);
const NAME_MAPS = new Set(["properties", "patternProperties", "$defs", "dependentSchemas"]);

/**
 * Rewrite every schema `$ref` (`#/components/schemas/Name` or `#/components/schemas/Name/properties/x`) to the
 * absolute id of the component (`apixa-contract:/schemas/Name` + the remaining JSON pointer as fragment).
 * Walks keywords only: `$ref` inside `enum`/`const`/`default`/`examples` is DATA and a property NAMED `$ref` is a name.
 */
export function rewriteRefs<T>(node: T, inNameMap = false): T {
  if (Array.isArray(node)) return node.map((x) => rewriteRefs(x)) as T;
  if (!isObj(node)) return node;
  const out: Obj = {};
  for (const [k, v] of Object.entries(node)) {
    if (!inNameMap && k === "$ref" && typeof v === "string") {
      const m = /^#\/components\/schemas\/([^/]+)(\/.*)?$/.exec(v);
      out[k] = m ? `${schemaId(decodeURIComponent(m[1]!))}${m[2] ? `#${m[2]}` : ""}` : v;
    } else if (!inNameMap && DATA_KEYWORDS.has(k)) out[k] = v;
    else out[k] = rewriteRefs(v, !inNameMap && NAME_MAPS.has(k));
  }
  return out as T;
}

/** Generated name of a component when a schema is exactly `{ $ref: "#/components/schemas/Name" }`. */
export const componentName = (schema: unknown): string | undefined => {
  if (!isObj(schema) || Object.keys(schema).length !== 1) return undefined;
  const name = /^#\/components\/schemas\/([^/]+)$/.exec(String(schema.$ref ?? ""))?.[1];
  return name === undefined ? undefined : mangle(decodeURIComponent(name));
};
/** The pairs of a list of contract names that mangling changed: generated name -> contract name. */
const changed = (names: string[]): Names =>
  Object.fromEntries(names.map((n) => [mangled(n), n]).filter(([id, n]) => id !== n));

const canonical = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    isObj(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : x,
  );
const pascal = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const statusIndex = (s: string): string => (/^\d+$/.test(s) ? s : JSON.stringify(s));

/** The single JSON media entry of a (validated) body/response: `[normalised key as written, schema]`. */
function jsonEntry(content: unknown): [string, Obj] | undefined {
  if (!isObj(content)) return undefined;
  const entries = Object.entries(content);
  if (entries.length !== 1) return undefined;
  const [media, entry] = entries[0]!;
  if (normalizeMediaType(media) === undefined || !isObj(entry) || entry.schema === undefined)
    return undefined;
  return [media, entry.schema];
}

/** Can the generated module be named `name`? Not when it is a reserved word or a name the module itself declares. */
export const isClientName = (name: string): boolean =>
  /^[a-z][A-Za-z0-9_]*$/.test(name) &&
  !RESERVED_WORDS.has(name) &&
  !GENERATED_IDENTIFIERS.has(name);

export const planContract = (
  doc: unknown,
  options: PlanOptions,
): { diagnostics: Diagnostic[]; plan?: ContractPlan } => plan(doc, options, options.name);

/** With no `clientName` every rule applies but the ones about that name; only `validateContract` leaves it out. */
function plan(
  doc: any,
  options: ProfileOptions,
  clientName: string | undefined,
): { diagnostics: Diagnostic[]; plan?: ContractPlan } {
  const diagnostics = validateProfile(doc, options);
  // From here on the plan reads the contract without its extensions and dialect identifiers; it carries them aside.
  const split = splitContract(doc);
  doc = split.view;
  if (errorsOf(diagnostics).length === 0) doc = applyViews(doc);
  const bad = (code: "APX025" | "APX093", path: string, message: string) =>
    diagnostics.push({
      code,
      severity: "error",
      message,
      path,
      pointer: pointerFromDisplay(doc, path),
    });
  if (clientName !== undefined && !isClientName(clientName))
    bad(
      "APX025",
      "$",
      `contract name ${JSON.stringify(clientName)} must be an identifier starting with a lower-case letter that is not reserved or one the generated module declares (operationMeta, contractServers, defineApi, ...)`,
    );

  const server = doc?.servers?.[0]?.url;
  if (typeof server !== "string" || !/^https?:\/\/[^{}\s]+$/.test(server))
    bad(
      "APX093",
      "$.servers[0].url",
      "servers[0].url must be a concrete absolute http(s) URL (it becomes baseURL; server variables are not supported)",
    );
  if (errorsOf(diagnostics).length) return { diagnostics };

  const components = Object.keys(doc.components?.schemas ?? {});
  const resourceHints = (doc["x-apixa"]?.resources ?? {}) as Obj;
  const operations = listOperations(doc);
  const names: ContractPlan["names"] = {
    schemas: changed(components),
    resources: changed(Object.keys(resourceHints)),
    operations: {},
  };
  for (const { op } of operations) {
    const hint = op["x-apixa"] as Obj;
    const original = hint.builtin ?? hint.name ?? op.operationId;
    const name = operationName(hint, op.operationId);
    if (name !== original) names.operations[`${mangled(hint.resource)}.${name}`] = original;
  }
  // Names of the module that come from the contract name; `<name>Names` is declared only when a name was mangled.
  const own =
    clientName === undefined
      ? []
      : [
          `${pascal(clientName)}Api`,
          `${clientName}Config`,
          clientName,
          ...(hasNames(names) ? [`${clientName}Names`] : []),
        ];
  const taken = new Set<string>(own);
  for (const c of components)
    if (taken.has(mangled(c)))
      bad(
        "APX025",
        `$.components.schemas.${c}`,
        `component name ${JSON.stringify(c)} collides with an identifier of the generated module (${own.join(", ")})`,
      );
  for (const r of Object.keys(resourceHints))
    if (taken.has(mangled(r)) && mangled(r) !== clientName)
      bad(
        "APX025",
        `$.x-apixa.resources.${r}`,
        `resource name ${JSON.stringify(r)} collides with a generated identifier`,
      );

  const typeOf: Record<string, string> = {};
  const exportNames = new Set(components.map(mangled));
  for (const c of components) typeOf[mangled(c)] = `components["schemas"][${JSON.stringify(c)}]`;
  const derived: DerivedSchema[] = [];
  const derive = (name: string, schema: Obj, type: string, at: string): string => {
    if (exportNames.has(name)) {
      bad(
        "APX025",
        at,
        `derived validator name "${name}" collides with a component schema or another derived name; rename the operation/resource/schema`,
      );
      return name;
    }
    exportNames.add(name);
    derived.push({ name, schema, type });
    typeOf[name] = type;
    return name;
  };
  const exportFor = (schema: Obj, derivedName: string, type: string, at: string) =>
    componentName(schema) ?? derive(derivedName, schema, type, at);

  const byResource = new Map<string, PlannedResource>();
  const warnings = diagnostics.filter((d) => d.severity === "warning");

  for (const { method, path, op, item } of operations) {
    const at = `$.paths.${path}.${method}`;
    const hint = (op["x-apixa"] ?? {}) as Obj;
    const resourceName = String(hint.resource);
    let resource = byResource.get(resourceName);
    if (!resource) {
      resource = {
        name: mangled(resourceName),
        path: resourceHints[resourceName].path,
        ...(resourceHints[resourceName].idKey !== undefined
          ? { idKey: resourceHints[resourceName].idKey }
          : {}),
        ...(resourceHints[resourceName].envelope !== undefined
          ? { envelope: resourceHints[resourceName].envelope }
          : {}),
        ...(resourceHints[resourceName].pagination !== undefined
          ? { pagination: resourceHints[resourceName].pagination }
          : {}),
        operations: [],
      };
      byResource.set(resourceName, resource);
    }
    const id = String(op.operationId);
    const typed = `operations[${JSON.stringify(id)}]`;
    const base = mangled(id);
    const { params } = effectiveParameters(doc, item, op);
    const M = method.toUpperCase();

    const planned: PlannedOperation = {
      operationId: id,
      method: M,
      path,
      rel: toCorePath(path.slice(resource.path.length)),
      resource: resource.name,
      name: operationName(hint, id),
      ...(hint.builtin !== undefined ? { builtin: hint.builtin } : {}),
      ...(hint.readOnly === true ? { readOnly: true } : {}),
      ...(hint.safeToRetry !== undefined ? { safeToRetry: hint.safeToRetry } : {}),
      idempotent: params.some(
        (p) => p.in === "header" && String(p.name).toLowerCase() === "idempotency-key",
      ),
      summary: typeof op.summary === "string" ? op.summary : null,
      deprecated: op.deprecated === true,
      tags: Array.isArray(op.tags) ? op.tags : [],
      security: op.security ?? doc.security ?? [],
    };

    const query = params.filter((p) => p.in === "query");
    if (query.length) {
      const required = query.filter((p) => p.required === true).map((p) => p.name);
      planned.query = {
        export: derive(
          `${base}_query`,
          {
            type: "object",
            properties: Object.fromEntries(query.map((p) => [p.name, p.schema])),
            ...(required.length ? { required } : {}),
          },
          `NonNullable<${typed}["parameters"]["query"]>`,
          at,
        ),
        // Core validates a MISSING query as `undefined`: only a query with no required parameter may be absent.
        optional: required.length === 0,
      };
    }

    const body = resolveObjectRef(doc, op.requestBody) as Obj | undefined;
    if (body) {
      const [media, schema] = jsonEntry(body.content)!;
      const optional = body.required !== true;
      planned.body = {
        export: exportFor(
          schema,
          `${base}_body`,
          `${optional ? `NonNullable<${typed}["requestBody"]>` : `${typed}["requestBody"]`}["content"][${JSON.stringify(media)}]`,
          at,
        ),
        optional,
      };
    }

    // One success shape (validated). Prefer an explicit 2xx over a 2XX range for the type path; both carry the same schema.
    const successes = Object.keys(op.responses)
      .filter((s) => /^2(\d\d|XX)$/.test(s))
      .sort();
    for (const status of successes) {
      const resp = resolveObjectRef(doc, op.responses[status]) as Obj;
      const entry = jsonEntry(resp.content);
      if (!entry) continue;
      const [media, schema] = entry;
      planned.response = {
        export: exportFor(
          schema,
          `${base}_response`,
          `${typed}["responses"][${statusIndex(status)}]["content"][${JSON.stringify(media)}]`,
          at,
        ),
        schema,
        status,
      };
      break;
    }
    resource.operations.push(planned);
  }

  // One `schema.error` status map per operation (RSP-9 to RSP-12): an entry per DECLARED error status, never a union.
  // A status the contract does not declare has no entry, so Core leaves it a plain HttpError (RSP-11).
  const opsById = new Map(operations.map((x) => [String(x.op.operationId), x.op as Obj]));
  let emptyBody: string | undefined;
  for (const resource of byResource.values()) {
    for (const o of resource.operations) {
      const op = opsById.get(o.operationId)!;
      const entries: { key: string; export: string; order: [number, string] }[] = [];
      let anyBody = false;
      const declared: { status: string; entry?: [string, Obj] }[] = [];
      for (const status of Object.keys(op.responses)) {
        if (!/^([45](\d\d|XX)|default)$/.test(status)) continue;
        const entry = jsonEntry((resolveObjectRef(doc, op.responses[status]) as Obj).content);
        if (entry) anyBody = true;
        declared.push({ status, entry });
      }
      // With no JSON error body at all there is nothing to validate: the operation has no map (RSP-10).
      if (!anyBody) continue;
      for (const { status, entry } of declared) {
        const rank: [number, string] = [
          /^\d+$/.test(status) ? 0 : status === "default" ? 2 : 1,
          status,
        ];
        if (!entry) {
          // A declared error with NO body: Core hands `null` to the validator for an empty body, and the entry
          // accepts only that, so a body-less 404 stays an HttpError (data: null).
          emptyBody ??= derive("empty_error_body", { type: "null" }, "null", "$.x-apixa");
          entries.push({ key: status, export: emptyBody, order: rank });
          continue;
        }
        const [media, schema] = entry;
        entries.push({
          key: status,
          export: exportFor(
            schema,
            `${mangled(o.operationId)}_error_${status}`,
            `operations[${JSON.stringify(o.operationId)}]["responses"][${statusIndex(status)}]["content"][${JSON.stringify(media)}]`,
            `$.paths.${o.path}.${o.method.toLowerCase()}.responses.${status}`,
          ),
          order: rank,
        });
      }
      entries.sort((x, y) => x.order[0] - y.order[0] || (x.order[1] < y.order[1] ? -1 : 1));
      o.errors = entries.map(({ key, export: name }) => ({ key, export: name }));
    }
    const getById = resource.operations.find((o) => o.builtin === "getById");
    if (getById?.response) resource.entity = componentName(getById.response.schema);
  }

  // Constants: one per (export, optional) the config actually uses.
  const usages: [string, Presence][] = [];
  const use = (name: string, presence: Presence) => {
    if (!usages.some(([n, p]) => n === name && p === presence)) usages.push([name, presence]);
  };
  for (const r of byResource.values()) {
    if (r.entity) use(r.entity, "required");
    for (const o of r.operations) {
      for (const e of o.errors ?? []) use(e.export, "required");
      if (o.query) use(o.query.export, o.query.optional ? "acceptUndefined" : "required");
      if (o.body) use(o.body.export, o.body.optional ? "optional" : "required");
      if (o.response && !isEntityShaped(o, r)) use(o.response.export, "required");
    }
  }
  if (errorsOf(diagnostics).length) return { diagnostics };

  return {
    diagnostics,
    plan: {
      name: clientName ?? "",
      baseURL: server,
      resources: [...byResource.values()],
      components,
      derived,
      typeOf,
      usages,
      warnings,
      facts: Object.fromEntries(
        Object.entries(resourceHints).map(([name, h]) => [
          mangled(name),
          Object.fromEntries(
            ["path", "idKey", "envelope", "pagination"]
              .filter((k) => (h as Obj)[k] !== undefined)
              .map((k) => [k, (h as Obj)[k]]),
          ),
        ]),
      ),
      securitySchemes: doc.components?.securitySchemes ?? {},
      servers: (doc.servers ?? []).map((s: Obj) => ({
        url: s.url,
        ...(s.description ? { description: s.description } : {}),
        ...(isObj(s.variables) ? { variables: s.variables } : {}),
      })),
      info: { title: doc.info?.title ?? "", version: doc.info?.version ?? "" },
      extensions: split.extensions,
      names,
      dialects: split.dialects,
    },
  };
}

const hasNames = (names: ContractPlan["names"]): boolean =>
  Object.values(names).some((group) => Object.keys(group).length > 0);

/**
 * What `apixa validate` reports: every rule `apixa generate` applies before its tools run, the planner's included. It
 * runs none of those tools, so it says nothing about them (`APX2xx`). `name` is the client name `generate` would use:
 * the generated module declares names made from it (NAM-4). Without one, only collisions with those are not checked.
 */
export const validateContract = (
  doc: unknown,
  options: ProfileOptions & { name?: string },
): Diagnostic[] => plan(doc, options, options.name).diagnostics;

/**
 * Core's resource-level `schema.entity` is applied to a builtin per EntitySchemaMode (resource-client.ts,
 * ENTITY_SCHEMA_MODE; a test compares this copy with Core's source). `nullable` builtins (getBy, findFirst) and builtins
 * with no mode (count, exists, delete, ...) are never covered, so they always get their own response validator.
 */
export const ENTITY_SCHEMA_MODE: Record<string, "entity" | "list"> = {
  getById: "entity",
  create: "entity",
  update: "entity",
  patch: "entity",
  getAll: "list",
  getMany: "list",
  createMany: "list",
};
const DESCRIPTIVE_KEYS = new Set([
  "title",
  "description",
  "example",
  "examples",
  "$comment",
  "deprecated",
]);

/**
 * True only when the resource-level entity schema validates EXACTLY what the contract says for this builtin:
 * an entity-mode builtin returning the entity, or a list-mode builtin returning a bare `array of entity`. Array-level
 * constraints (`maxItems`, ...) are not applied by Core's per-item validation, so such a response keeps its own validator.
 */
function isEntityShaped(o: PlannedOperation, r: PlannedResource): boolean {
  if (!o.builtin || !o.response || !r.entity) return false;
  const mode = ENTITY_SCHEMA_MODE[o.builtin];
  const schema = o.response.schema;
  if (mode === "entity") return o.response.export === r.entity;
  if (mode === "list")
    return (
      schema.type === "array" &&
      componentName(schema.items) === r.entity &&
      Object.keys(schema).every((k) => k === "type" || k === "items" || DESCRIPTIVE_KEYS.has(k))
    );
  return false;
}

/** The JSON Schemas Ajv compiles (components + the derived views the config uses), with every `$ref` absolute. */
export function schemaSet(
  doc: any,
  plan: ContractPlan,
): {
  schemas: Obj[];
  exportsMap: Record<string, string>;
} {
  const used = new Set(plan.usages.map(([n]) => n));
  const schemas: Obj[] = [];
  const exportsMap: Record<string, string> = {};
  for (const name of plan.components) {
    schemas.push({ ...rewriteRefs(doc.components.schemas[name]), $id: schemaId(name) });
    exportsMap[mangled(name)] = schemaId(name);
  }
  for (const d of plan.derived) {
    if (!used.has(d.name)) continue;
    schemas.push({ ...rewriteRefs(d.schema), $id: schemaId(d.name) });
    exportsMap[d.name] = schemaId(d.name);
  }
  return { schemas, exportsMap };
}

/** The exports (validators) the generated `validators.mjs` must provide, with their TS types. */
export function validatorTypes(plan: ContractPlan): [string, string][] {
  const used = new Set(plan.usages.map(([n]) => n));
  return [
    ...plan.components.map(mangled).map((c): [string, string] => [c, plan.typeOf[c]!]),
    ...plan.derived.filter((d) => used.has(d.name)).map((d): [string, string] => [d.name, d.type]),
  ];
}

/** `listUsers_query` -> `ListUsersQuerySchema`. Distinct exports may still map to one name: `allocate` resolves that. */
export const constName = (n: string): string => {
  // Only a LETTER after an underscore is folded (`a_1` keeps its underscore): `_1` must not become `1Schema`.
  const name = `${pascal(n)}Schema`.replace(/_([A-Za-z])/g, (_, c: string) => c.toUpperCase());
  return /^[A-Za-z_$]/.test(name) ? name : `_${name}`;
};

export function emitApiModule(
  plan: ContractPlan,
  options: Pick<PlanOptions, "name" | "adapterImport" | "typesImport">,
): string {
  const L: string[] = [];
  const w = (s = "") => L.push(s);
  const apiName = `${pascal(plan.name)}Api`;

  // Constant names: unique by construction (a clash gets a numeric suffix, deterministically).
  const vars = new Map<string, string>();
  const taken = new Set<string>([
    ...GENERATED_IDENTIFIERS,
    apiName,
    `${plan.name}Config`,
    plan.name,
    ...plan.components.map(mangled),
  ]);
  const varOf = (name: string, presence: Presence): string => {
    const key = `${name}|${presence}`;
    const hit = vars.get(key);
    if (hit) return hit;
    const base = constName(name);
    let candidate = base;
    for (let i = 2; taken.has(candidate); i++) candidate = `${base}_${i}`;
    taken.add(candidate);
    vars.set(key, candidate);
    return candidate;
  };
  for (const [name, presence] of plan.usages) varOf(name, presence);

  w("/* GENERATED by apixa generate from the contract. DO NOT EDIT. */");
  w('import { defineApi } from "apixa";');
  w('import type { ApiRootConfig } from "apixa";');
  w(`import { fromJsonSchemaValidator } from ${JSON.stringify(options.adapterImport)};`);
  w('import * as V from "./validators.mjs";');
  w(`import type { components } from ${JSON.stringify(options.typesImport)};`);
  w();
  w('type S = components["schemas"];');
  for (const name of plan.components)
    w(`export type ${mangled(name)} = S[${JSON.stringify(name)}];`);
  w();
  for (const [name, presence] of plan.usages)
    w(
      `export const ${varOf(name, presence)} = fromJsonSchemaValidator(V.${name}${presence === "required" ? "" : presence === "optional" ? ", { optional: true }" : ", { acceptUndefined: true }"});`,
    );
  w();
  w("/** Entity map for `defineApi<…>()`. */");
  w(`export interface ${apiName} {`);
  for (const r of plan.resources) if (r.entity) w(`  ${r.name}: ${r.entity};`);
  w("}");
  w();
  w(
    "/** Literal config. `as const` keeps literal inference; `satisfies` checks it at the emission site. */",
  );
  w(`export const ${plan.name}Config = {`);
  w(`  baseURL: ${JSON.stringify(plan.baseURL)},`);
  w("  resources: {");
  for (const r of plan.resources) {
    w(`    ${r.name}: {`);
    w(`      path: ${JSON.stringify(toCorePath(r.path))},`);
    if (r.idKey) w(`      idKey: ${JSON.stringify(r.idKey)},`);
    const rs: string[] = [];
    if (r.entity) rs.push(`entity: ${varOf(r.entity, "required")}`);
    if (rs.length) w(`      schema: { ${rs.join(", ")} },`);
    w("      operations: {");
    w("        preset: [],");
    for (const o of r.operations) {
      const schema: string[] = [];
      if (o.query)
        schema.push(
          `query: ${varOf(o.query.export, o.query.optional ? "acceptUndefined" : "required")}`,
        );
      if (o.body)
        schema.push(`body: ${varOf(o.body.export, o.body.optional ? "optional" : "required")}`);
      if (o.response && !isEntityShaped(o, r))
        schema.push(`response: ${varOf(o.response.export, "required")}`);
      if (o.errors?.length)
        schema.push(
          `error: { ${o.errors
            .map(
              (e) =>
                `${/^\d+$/.test(e.key) || e.key === "default" ? e.key : JSON.stringify(e.key)}: ${varOf(e.export, "required")}`,
            )
            .join(", ")} }`,
        );
      const props: string[] = [];
      if (!o.builtin)
        props.push(`method: ${JSON.stringify(o.method)}`, `path: ${JSON.stringify(o.rel)}`);
      // Edition "next" sends a DELETE without a body unless the operation says otherwise.
      if (o.method === "DELETE" && o.body && !o.builtin) props.push("hasBody: true");
      // Core expects a body for these methods; without one the call would ask for an argument that is never sent.
      if (["POST", "PUT", "PATCH"].includes(o.method) && !o.body && !o.builtin)
        props.push("hasBody: false");
      // `/cards:batchDelete` continues the resource path without a slash.
      if (!o.builtin && o.rel.startsWith("\\:")) props.push('join: "append"');
      if (o.readOnly) props.push("readOnly: true");
      if (o.safeToRetry !== undefined) props.push(`safeToRetry: ${o.safeToRetry}`);
      if (o.idempotent) props.push("idempotency: true");
      if (schema.length) props.push(`schema: { ${schema.join(", ")} }`);
      w(`        ${o.name}: ${o.builtin && !props.length ? "true" : `{ ${props.join(", ")} }`},`);
    }
    w("      },");
    w("    },");
  }
  w("  },");
  w("} as const satisfies ApiRootConfig;");
  w();
  w(
    "/** Contract facts Core has no config key for: ids, descriptions, deprecation, tags and the FULL security requirements (scopes included). */",
  );
  w("export const operationMeta = {");
  for (const r of plan.resources)
    for (const o of r.operations)
      w(
        `  ${JSON.stringify(`${r.name}.${o.name}`)}: { operationId: ${JSON.stringify(o.operationId)}, method: ${JSON.stringify(o.method)}, path: ${JSON.stringify(o.path)}, ` +
          `summary: ${JSON.stringify(o.summary)}, deprecated: ${o.deprecated}, tags: ${JSON.stringify(o.tags)}, security: ${JSON.stringify(o.security)} },`,
      );
  w("} as const;");
  w();
  w(
    "/** The contract's security SCHEMES (descriptions only: Core never authenticates from a contract). */",
  );
  w(
    `export const securitySchemes = ${JSON.stringify(describeSchemes(plan.securitySchemes))} as const;`,
  );
  w();
  w(
    "/** Resource facts the contract DESCRIBES (idKey is also in the config; envelope and pagination are NOT enforced by Core). */",
  );
  w(`export const contractResources = ${JSON.stringify(plan.facts)} as const;`);
  w();
  w("/** Every `servers` entry; the first one is `baseURL`. */");
  w(`export const contractServers = ${JSON.stringify(plan.servers)} as const;`);
  w();
  if (hasNames(plan.names)) {
    w(
      "/** Names that are not TypeScript identifiers in the contract: generated name -> contract name. */",
    );
    w(`export const ${plan.name}Names = ${JSON.stringify(plan.names)} as const;`);
    w();
  }
  if (plan.extensions.length > 0) {
    w(
      "/** Vendor extensions of the contract, verbatim, by the JSON Pointer of the object that holds them. Never read by this module. */",
    );
    w(`export const contractExtensions = ${JSON.stringify(plan.extensions)} as const;`);
    w();
  }
  if (plan.dialects.length > 0) {
    w(
      '/** The JSON Schema dialect identifiers the contract named (`""` is the document). Removed before validators are compiled. */',
    );
    w(`export const contractDialects = ${JSON.stringify(plan.dialects)} as const;`);
    w();
  }
  w(
    "/** Accepted-but-not-enforced contract facts the generator reports instead of dropping them. */",
  );
  w(
    `export const contractWarnings = ${JSON.stringify(plan.warnings.map(({ code, path, message }) => ({ code, path, message })))} as const;`,
  );
  w();
  w(`export const ${plan.name} = defineApi<${apiName}>()(${plan.name}Config);`);
  return L.join("\n") + "\n";
}

function describeSchemes(schemes: Obj): Obj {
  const out: Obj = {};
  for (const [name, s] of Object.entries(schemes)) {
    out[name] = {
      type: s.type,
      ...(s.scheme !== undefined ? { scheme: s.scheme } : {}),
      ...(s.bearerFormat !== undefined ? { bearerFormat: s.bearerFormat } : {}),
      ...(s.name !== undefined ? { name: s.name } : {}),
      ...(s.in !== undefined ? { in: s.in } : {}),
      ...(s.openIdConnectUrl !== undefined ? { openIdConnectUrl: s.openIdConnectUrl } : {}),
      ...(isObj(s.flows)
        ? {
            flows: Object.fromEntries(
              Object.entries(s.flows).map(([flow, f]) => [
                flow,
                {
                  ...Object.fromEntries(
                    ["authorizationUrl", "tokenUrl", "refreshUrl"]
                      .filter((k) => (f as Obj)[k] !== undefined)
                      .map((k) => [k, (f as Obj)[k]]),
                  ),
                  scopes: Object.keys((f as Obj).scopes ?? {}),
                },
              ]),
            ),
          }
        : {}),
    };
  }
  return out;
}

export { errorsOf, formatDiagnostic };
