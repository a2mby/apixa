import { BUILTIN_CONVENTIONS, describeApi } from "@apixa/core";
import type {
  ApiDescription,
  DeclarativeOperationDescription,
  ResourceDescription,
  StandardSchemaV1,
} from "@apixa/core";
import { diagnostic, errorsOf, type Diagnostic, type Segment } from "../diagnostics.js";
import { walkSchema } from "../reader/checks.js";
import { Definitions } from "./definitions.js";
import { KNOWN_FORMATS, patternProblem, validateProfile } from "../reader/profile.js";

type Json = Record<string, unknown>;

/** What Core does not know, given explicitly by the caller. No overlay means no such metadata, never a guess. */
export interface ExportOverlay {
  info?: {
    title: string;
    version: string;
    description?: string;
    summary?: string;
    termsOfService?: string;
    contact?: { name?: string; url?: string; email?: string };
    license?: { name: string; identifier?: string; url?: string };
  };
  /** `components.securitySchemes`, and the document-level `security` requirement. */
  securitySchemes?: Record<string, Json>;
  security?: Record<string, string[]>[];
  /** Per `"<resource>.<operation>"`: the success status (default `"2XX"`) and descriptive metadata. */
  operations?: Record<
    string,
    {
      status?: string;
      summary?: string;
      description?: string;
      deprecated?: boolean;
      tags?: string[];
    }
  >;
  /**
   * Accept that `unwrap`, `parse`, `validate` and key transforms make the exported wire description inexact
   * (ADR 012 D-5). Without it each flag is an error.
   */
  acceptWireHazards?: boolean;
  /** `"<resource>.<operation>"` entries left out of the export on purpose (for example a function operation). */
  skip?: string[];
}

export interface ExportResult {
  /** The OpenAPI 3.1 document. Absent when a diagnostic is an error: a partial contract is never returned. */
  readonly document?: Json;
  readonly diagnostics: readonly Diagnostic[];
}

/** Exporter codes (`APX3xx`). */
export const EXPORT_CODES = {
  APX300: "a function operation cannot be exported: its requests are built in your code",
  APX301: "a schema the contract needs is a TypeScript type only, erased at runtime",
  APX302: "the result of a builtin is not described (no runtime schema), exported without a body",
  APX303:
    "a wire hazard (unwrap, parse, validate, key transforms or custom query serialization) makes the description inexact",
  APX304: "a schema cannot be converted to JSON Schema",
  APX305: "readOnly and writeOnly are left out: an exported schema describes one direction",
  APX306: "a schema converts to an unconstrained JSON Schema (nothing is validated)",
  APX307: "the query schema is not an object schema with properties",
  APX308: "the exported document is rejected by the import profile",
  APX309: "two operations share one method and path",
  APX310: "info was not given: placeholders are used",
  APX311: "a builtin does not use its conventional method or path",
  APX312: "a status is not validated (false) while a wider entry (a range or default) validates it",
  APX313:
    "a paginated operation: its wire envelope is not described by a schema, so it is not exported",
  APX314: "a response type other than JSON is not exported",
  APX315: "an operation that sends multipart bodies or files is not exported (Q-8)",
  APX316:
    "an array query parameter uses a query array format other than repeat, which a contract cannot state",
  APX317:
    "a bulk operation: its per-item result is not described by a schema, so it is not exported",
  APX318:
    "a presigned operation or an advanced transfer: its requests go to URLs that only the call knows",
  APX319: "the client sends authentication or headers that the document does not state",
  APX320: "a pattern the profile refuses is left out: the format beside it states the rule",
} as const;

type View = "input" | "output";

/** Converts one Standard Schema to JSON Schema 2020-12 through Standard JSON Schema, or says why not. */
function toJsonSchema(
  schema: StandardSchemaV1,
  view: View,
  at: readonly Segment[],
  out: Diagnostic[],
  definitions: Definitions,
): Json | undefined {
  const std = (
    schema as unknown as {
      "~standard": {
        jsonSchema?: Record<View, (options: { target: string }) => Json>;
        vendor?: string;
      };
    }
  )["~standard"];
  if (!std.jsonSchema) {
    out.push(
      diagnostic(
        "APX304",
        `the ${std.vendor ?? "unknown"} schema does not implement Standard JSON Schema (~standard.jsonSchema); use a library version that does`,
        at,
      ),
    );
    return undefined;
  }
  let json: Json;
  try {
    json = structuredClone(std.jsonSchema[view]({ target: "draft-2020-12" }));
  } catch (cause) {
    out.push(
      diagnostic(
        "APX304",
        `the schema cannot be converted to JSON Schema: ${cause instanceof Error ? cause.message : String(cause)} (a Date or a transform has no JSON Schema form)`,
        at,
      ),
    );
    return undefined;
  }
  delete json.$schema;
  if (Object.keys(json).length === 0) {
    out.push(
      diagnostic(
        "APX306",
        "the schema converts to `{}`: it validates nothing, so a Date, a transform or an unsupported type was probably dropped silently by the library",
        at,
      ),
    );
    return undefined;
  }
  // Each exported schema is already one direction. Kept in a request, `readOnly` would tell other tools not to send a
  // property that Core requires (`.readonly()` of Zod writes the keyword, and means something else).
  let marked = false;
  const stated = new Set<string>();
  walkSchema(json, "", (s) => {
    // Zod writes its own expression beside the formats email, ipv4 and ipv6, and SCH-8 refuses it.
    if (
      typeof s.pattern === "string" &&
      (KNOWN_FORMATS as readonly unknown[]).includes(s.format) &&
      patternProblem(s.pattern)
    ) {
      stated.add(String(s.format));
      delete s.pattern;
    }
    for (const keyword of ["readOnly", "writeOnly"])
      if (keyword in s) {
        marked = true;
        delete s[keyword];
      }
  });
  if (marked)
    out.push(
      diagnostic(
        "APX305",
        "readOnly / writeOnly is left out: this schema describes one direction, with every property that direction has",
        at,
        { severity: "warning" },
      ),
    );
  if (stated.size > 0)
    out.push(
      diagnostic(
        "APX320",
        `the pattern beside format ${[...stated].join(", ")} is left out: it is not a safe expression, and the format states the rule. A narrower rule of your own needs a simpler pattern`,
        at,
        { severity: "warning" },
      ),
    );
  return definitions.extract(json, view, at);
}

/** `:id` -> `{id}`, and an escaped `\\:` -> the literal colon it stands for (`/cards:batchDelete`). */
const coreToOpenApi = (path: string): string =>
  path.replace(/\\:|:([A-Za-z0-9_]+)/g, (_, name?: string) =>
    name === undefined ? ":" : `{${name}}`,
  );

/** Methods Core reads as a read on their own; any other read was declared `readOnly`. */
const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** The query parameters of an object schema: one parameter per property. */
function queryParameters(
  schema: Json,
  at: readonly Segment[],
  out: Diagnostic[],
): Json[] | undefined {
  const properties = schema.properties;
  if (
    schema.type !== "object" ||
    properties === null ||
    typeof properties !== "object" ||
    Array.isArray(properties)
  ) {
    out.push(
      diagnostic(
        "APX307",
        "schema.query must be an object schema with properties: each property becomes one query parameter",
        at,
      ),
    );
    return undefined;
  }
  const required = new Set(Array.isArray(schema.required) ? (schema.required as string[]) : []);
  return Object.entries(properties as Record<string, Json>).map(([name, property]) => ({
    name,
    in: "query",
    ...(required.has(name) ? { required: true } : {}),
    schema: property,
  }));
}

function errorResponses(
  entries: Readonly<Record<string, StandardSchemaV1 | false>> | undefined,
  at: readonly Segment[],
  out: Diagnostic[],
  definitions: Definitions,
): Record<string, Json> {
  const responses: Record<string, Json> = {};
  const keys = Object.keys(entries ?? {});
  for (const [key, schema] of Object.entries(entries ?? {})) {
    // `false` means "this status is not validated", which a contract says by not declaring the status (RSP-11). That
    // only holds while no wider entry exists: a declared `default` or range would validate the status after all.
    if (schema === false) {
      const wider = /^\d{3}$/.test(key)
        ? [`${key[0]}XX`, "default"].filter((k) => keys.includes(k) && entries![k] !== false)
        : key !== "default" && keys.includes("default") && entries!.default !== false
          ? ["default"]
          : [];
      if (wider.length > 0)
        out.push(
          diagnostic(
            "APX312",
            `status ${key} is not validated (false) but ${wider.join(" and ")} is: a contract cannot say "everything else, except ${key}". Remove the ${key} entry, or the wider one`,
            [...at, key],
          ),
        );
      continue;
    }
    const json = toJsonSchema(schema, "output", [...at, key], out, definitions);
    if (!json) continue;
    responses[key] = {
      description: `Error ${key}.`,
      content: { "application/json": { schema: json } },
    };
  }
  return responses;
}

function exportOperation(
  resource: ResourceDescription,
  op: DeclarativeOperationDescription,
  overlay: ExportOverlay,
  queryArrayFormat: string,
  out: Diagnostic[],
  definitions: Definitions,
): { path: string; method: string; operation: Json } | undefined {
  const where: Segment[] = ["resources", resource.name, "operations", op.name];
  const key = `${resource.name}.${op.name}`;
  const meta = overlay.operations?.[key] ?? {};
  const before = out.length;
  // Core adds every default builtin to a resource, declared or not. A builtin without the runtime schema the contract
  // needs is reported and left out; a custom operation the caller wrote on purpose is an error.
  let skipped = false;
  const noSchema = (message: string) => {
    skipped = true;
    out.push(diagnostic("APX301", message, where, { severity: op.builtin ? "warning" : "error" }));
  };

  for (const [flag, on] of Object.entries(op.wire)) {
    if (on && overlay.acceptWireHazards !== true)
      out.push(
        diagnostic(
          "APX303",
          `${flag} reshapes the wire, so the exported schemas are not exactly what travels; set overlay.acceptWireHazards to export anyway`,
          where,
        ),
      );
  }
  if (op.pagination)
    out.push(
      diagnostic(
        "APX313",
        `${key} paginates (${op.pagination.strategy}): the wire envelope comes from the pagination configuration, not from a schema, so the exported array would be wrong. List "${key}" in overlay.skip to leave it out`,
        where,
      ),
    );
  if (op.bulk)
    out.push(
      diagnostic(
        "APX317",
        `${key} reports one status per item (bulk): its schemas describe the result Core builds, not the response body, so the exported response would be wrong. List "${key}" in overlay.skip to leave it out`,
        where,
      ),
    );
  if (op.responseType !== undefined && op.responseType !== "json" && op.responseType !== "auto")
    out.push(
      diagnostic(
        "APX314",
        `${key} reads a ${op.responseType} response: only JSON bodies are exported. List "${key}" in overlay.skip to leave it out`,
        where,
      ),
    );
  if (op.presigned || op.transfer)
    out.push(
      diagnostic(
        "APX318",
        `${key} is ${op.presigned ? "presigned" : "an advanced transfer"}: its requests are not the method and path of the definition. List "${key}" in overlay.skip to leave it out`,
        where,
      ),
    );
  if (op.dataFormat === "multipart" && op.hasBody)
    out.push(
      diagnostic(
        "APX315",
        `${key} sends multipart: only JSON bodies are exported (Q-8). List "${key}" in overlay.skip to leave it out`,
        where,
      ),
    );
  else if (resource.fileFields.length > 0 && op.hasBody)
    out.push(
      diagnostic(
        "APX315",
        `${resource.name} has file fields (${resource.fileFields.join(", ")}), so ${key} may send multipart: multipart and files are not exported (Q-8). List "${key}" in overlay.skip to leave it out`,
        where,
      ),
    );
  const convention = op.builtin
    ? (BUILTIN_CONVENTIONS as Record<string, { method: string; path: string } | undefined>)[op.name]
    : undefined;
  if (op.builtin && convention) {
    const relative = op.path.slice(resource.path.length);
    if (op.method !== convention.method || relative !== convention.path)
      out.push(
        diagnostic(
          "APX311",
          `the builtin ${op.name} runs ${op.method} ${op.path} instead of ${convention.method} ${resource.path}${convention.path}; a contract can only say so with a custom operation`,
          where,
        ),
      );
  }

  const parameters: Json[] = op.pathParams.map((name) => ({
    name,
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
  if (op.schema.query) {
    const json = toJsonSchema(
      op.schema.query,
      "input",
      [...where, "schema", "query"],
      out,
      definitions,
    );
    const found =
      json && queryParameters(definitions.resolve(json), [...where, "schema", "query"], out);
    if (found) {
      parameters.push(...found);
      if (queryArrayFormat !== "repeat" && found.some((p) => (p.schema as Json).type === "array"))
        out.push(
          diagnostic(
            "APX316",
            `the query array format is "${queryArrayFormat}", but a contract states only the default (repeat): ${key} has an array query parameter`,
            [...where, "schema", "query"],
          ),
        );
    }
  }
  if (op.idempotency)
    parameters.push({
      name: op.idempotency.header,
      in: "header",
      required: false,
      schema: { type: "string" },
    });

  const operation: Json = {
    operationId: `${resource.name}_${op.name}`,
    ...(meta.summary ? { summary: meta.summary } : {}),
    ...(meta.description ? { description: meta.description } : {}),
    ...(meta.deprecated ? { deprecated: true } : {}),
    ...(meta.tags?.length ? { tags: meta.tags } : {}),
    "x-apixa": {
      resource: resource.name,
      ...(op.builtin ? { builtin: op.name } : { name: op.name }),
      ...(op.kind === "read" && !READ_METHODS.has(op.method) ? { readOnly: true } : {}),
      ...(op.safeToRetry !== undefined ? { safeToRetry: op.safeToRetry } : {}),
    },
  };
  if (parameters.length) operation.parameters = parameters;

  if (op.hasBody) {
    // The body as it travels: `schema.body`, or the resource's `schema.input` where the operation declares none.
    const [body, name] = op.schema.body
      ? [op.schema.body, "body"]
      : [op.schema.input?.schema, "input"];
    if (!body) {
      noSchema(
        `${key} sends a body but has no runtime body schema (a TypeScript type is erased); declare schema.body, or schema.input on the resource${op.builtin ? "; the builtin is left out of the contract" : ""}`,
      );
    } else {
      let json = toJsonSchema(body, "input", [...where, "schema", name!], out, definitions);
      if (json) {
        if (name === "input" && op.schema.input!.mode === "list")
          json = { type: "array", items: json };
        for (const wrap of [...(op.envelope ?? [])].reverse())
          json = { type: "object", properties: { [wrap]: json }, required: [wrap] };
        operation.requestBody = {
          required: true,
          content: { "application/json": { schema: json } },
        };
      }
    }
  }

  // The success response: an explicit schema, or the resource entity as Core applies it to a builtin.
  const status = meta.status ?? "2XX";
  const success: Json = { description: `Success ${status}.` };
  const view = "output" as const;
  if (op.schema.response) {
    const json = toJsonSchema(
      op.schema.response,
      view,
      [...where, "schema", "response"],
      out,
      definitions,
    );
    if (json) success.content = { "application/json": { schema: json } };
  } else if (op.schema.entity) {
    const entity = toJsonSchema(
      op.schema.entity.schema,
      view,
      [...where, "schema", "entity"],
      out,
      definitions,
    );
    if (entity) {
      const schema: Json =
        op.schema.entity.mode === "list"
          ? { type: "array", items: entity }
          : op.schema.entity.mode === "nullable"
            ? { anyOf: [entity, { type: "null" }] }
            : entity;
      success.content = { "application/json": { schema } };
    }
  } else if (op.builtin && ["getById", "create", "update", "patch", "getAll"].includes(op.name)) {
    noSchema(
      `${key} returns the entity, but the resource has no runtime entity schema (schema.entity): a TypeScript type is erased and cannot be exported; the builtin is left out of the contract`,
    );
  } else if (op.builtin && !["delete", "deleteMany"].includes(op.name)) {
    // count, exists and the other builtins that return data have no runtime schema to describe it with
    skipped = true;
    out.push(
      diagnostic(
        "APX302",
        `the result of ${key} is not described (no runtime schema), so the builtin is left out of the contract`,
        where,
        { severity: "warning" },
      ),
    );
  }
  const responses: Record<string, Json> = { [status]: success };
  Object.assign(
    responses,
    errorResponses(op.schema.error, [...where, "schema", "error"], out, definitions),
  );
  operation.responses = responses;

  if (skipped || out.slice(before).some((d) => d.severity === "error")) return undefined;
  return {
    path: coreToOpenApi(op.path),
    method: op.method.toLowerCase(),
    operation,
  };
}

const usesProfile11 = (paths: Record<string, Record<string, Json>>): boolean =>
  Object.entries(paths).some(
    ([path, item]) =>
      path.includes(":") ||
      Object.values(item).some((op) => {
        const hint = op["x-apixa"] as Json;
        return "readOnly" in hint || "safeToRetry" in hint;
      }),
  );

/**
 * `describeApi()` data to a strict OpenAPI 3.1 document. Every construct that cannot be exported is a diagnostic, never
 * a silent drop, and the document is only returned when the result passes the import profile: what is exported can
 * always be imported. The overlay supplies what Core does not know.
 */
export function exportOpenApi(
  description: ApiDescription,
  overlay: ExportOverlay = {},
  options: { secure?: boolean } = {},
): ExportResult {
  const diagnostics: Diagnostic[] = [];
  const skip = new Set(overlay.skip ?? []);
  const paths: Record<string, Record<string, Json>> = {};
  const resources: Record<string, Json> = {};
  const definitions = new Definitions();
  let sendsHeaders = false;

  for (const resource of Object.values(description.resources)) {
    resources[resource.name] = {
      path: coreToOpenApi(resource.path),
      ...(resource.idKey !== "id" ? { idKey: resource.idKey } : {}),
    };
    for (const op of Object.values(resource.operations)) {
      const key = `${resource.name}.${op.name}`;
      if (skip.has(key)) continue;
      // getMany, exists, findFirst and getBy are client strategies over GET on the collection or on one id: they are
      // not operations of their own, so a contract describes them through getAll and getById.
      if (
        op.builtin &&
        "strategy" in ((BUILTIN_CONVENTIONS as Record<string, object>)[op.name] ?? {})
      ) {
        const convention = BUILTIN_CONVENTIONS[op.name as "getBy"];
        if (op.source === "declarative" && op.path !== `${resource.path}${convention.path}`)
          diagnostics.push(
            diagnostic(
              "APX311",
              `${key} runs ${op.method} ${op.path}, which no other operation describes. Declare it as a custom operation, or list "${key}" in overlay.skip`,
              ["resources", resource.name, "operations", op.name],
            ),
          );
        continue;
      }
      if (op.source === "function") {
        diagnostics.push(
          diagnostic(
            "APX300",
            `${key} is a function operation: its method, path and schemas are built in your code. Rewrite it as a declarative operation, or list "${key}" in overlay.skip`,
            ["resources", resource.name, "operations", op.name],
          ),
        );
        continue;
      }
      // Core adds every default builtin next to the declared ones; an unused builtin of a resource without a
      // runtime schema would only add noise, so only operations a user could meaningfully call are checked.
      const exported = exportOperation(
        resource,
        op,
        overlay,
        description.queryArrayFormat,
        diagnostics,
        definitions,
      );
      if (!exported) continue;
      sendsHeaders ||= op.headers === true;
      const item = (paths[exported.path] ??= {});
      if (item[exported.method]) {
        diagnostics.push(
          diagnostic(
            "APX309",
            `${key} and another operation both use ${exported.method.toUpperCase()} ${exported.path}`,
            ["resources", resource.name, "operations", op.name],
          ),
        );
        continue;
      }
      item[exported.method] = exported.operation;
    }
  }

  const sends = [
    ...(description.auth && !overlay.security ? ["auth (overlay.security states it)"] : []),
    ...(sendsHeaders ? ["headers"] : []),
  ];
  if (sends.length > 0)
    diagnostics.push(
      diagnostic(
        "APX319",
        `the client also sends ${sends.join(" and ")}: values are never exported, so add what the backend needs by hand`,
        [],
        { severity: "warning" },
      ),
    );
  if (!overlay.info)
    diagnostics.push(
      diagnostic(
        "APX310",
        "overlay.info was not given: the title and version are placeholders",
        [],
        {
          severity: "warning",
        },
      ),
    );
  const schemas = definitions.usedBy(paths);
  const components = {
    ...(Object.keys(schemas).length > 0 ? { schemas } : {}),
    ...(overlay.securitySchemes ? { securitySchemes: overlay.securitySchemes } : {}),
  };
  const document: Json = {
    openapi: "3.1.0",
    info: overlay.info ?? { title: "API", version: "0.0.0" },
    servers: [{ url: description.baseURL }],
    paths,
    ...(overlay.security ? { security: overlay.security } : {}),
    ...(Object.keys(components).length > 0 ? { components } : {}),
    // VER-11: the lowest profile that has every construct used, so that an older reader still reads the rest.
    "x-apixa": { profile: usesProfile11(paths) ? "1.1.0" : "1.0.0", resources },
  };

  if (errorsOf(diagnostics).length > 0) return { diagnostics };
  // The gate: what is exported must be importable, or the exporter would hand out contracts nobody can read.
  const imported = validateProfile(document, {
    builtins: BUILTIN_CONVENTIONS,
    secure: options.secure ?? true,
  });
  for (const d of imported)
    diagnostics.push({
      ...d,
      code: d.severity === "error" ? "APX308" : d.code,
      message: d.severity === "error" ? `import profile ${d.code}: ${d.message}` : d.message,
    });
  if (errorsOf(diagnostics).length > 0) return { diagnostics };
  return { document, diagnostics };
}

/** `defineApi()` client to OpenAPI: {@link describeApi} then {@link exportOpenApi}. */
export function exportClient(
  client: object,
  overlay: ExportOverlay = {},
  options: { secure?: boolean } = {},
): ExportResult {
  return exportOpenApi(describeApi(client), overlay, options);
}
