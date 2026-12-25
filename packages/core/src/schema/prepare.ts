import { ConfigError, SchemaValidationError } from "../errors/index.js";
import type { QueryParams } from "../types/http.js";
import type { StandardSchemaV1 } from "../types/standard-schema.js";
import { validateAsync, validateSync, type SchemaSite } from "./validate.js";

/** Per-operation validators, resolved once at construction. */
export interface PreparedSchemas {
  body?: StandardSchemaV1;
  query?: StandardSchemaV1;
  response?: StandardSchemaV1;
}

/** How a resource entity schema applies to one builtin. */
export type EntitySchemaMode = "entity" | "nullable" | "list" | "bulk";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Validate entities with the resource schema and keep the parsed output.
 * Lists validate items. A paginated result validates `data` items and keeps the envelope.
 * A value that is not the expected shape is left for the builtin shape check.
 */
export async function applyEntitySchema(
  data: unknown,
  schema: StandardSchemaV1,
  mode: EntitySchemaMode,
  site: SchemaSite,
  paginated: boolean,
): Promise<unknown> {
  if (mode === "nullable" && (data === null || data === undefined)) return data;
  if (mode === "entity" || mode === "nullable") return validateAsync(schema, data, site);
  if (mode === "bulk") {
    if (!isRecord(data) || !Array.isArray(data.items)) return data;
    const items = [];
    for (const entry of data.items)
      items.push({ ...entry, item: await validateAsync(schema, entry.item, site) });
    return { ...data, items };
  }
  if (paginated && isRecord(data) && Array.isArray(data.data)) {
    const items = [];
    for (const item of data.data) items.push(await validateAsync(schema, item, site));
    return { ...data, data: items };
  }
  if (Array.isArray(data)) {
    const items = [];
    for (const item of data) items.push(await validateAsync(schema, item, site));
    return items;
  }
  return data;
}

/**
 * Query objects that already went through a schema (never validated twice). Remembers which schema
 * and control keys produced them: a query prepared for one operation is never trusted by another.
 */
const PREPARED_QUERIES = new WeakMap<
  object,
  { schema: StandardSchemaV1; controlKeys: readonly string[] | undefined }
>();

function sameKeys(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  if (a === b) return true;
  return !!a && !!b && a.length === b.length && a.every((key, i) => key === b[i]);
}

/**
 * An omitted query is valid in the types whenever every field is optional, so it validates as `{}`
 * too: the value is tried as given first (a schema that accepts `undefined` keeps its result), and
 * only a rejection of `undefined` is retried with `{}`. When `{}` fails as well, its issues are the
 * ones reported, because they name the missing field rather than "expected object".
 */
function validateOmittedAsEmpty(schema: StandardSchemaV1, input: unknown, site: SchemaSite) {
  if (input !== undefined) return validateSync(schema, input, site);
  try {
    return validateSync(schema, undefined, site);
  } catch (error) {
    if (!(error instanceof SchemaValidationError)) throw error;
    return validateSync(schema, {}, site);
  }
}

/**
 * Validate the caller's query synchronously and return the parsed value. `controlKeys` are the
 * SDK-owned pagination controls (`page`, `pageSize`, ...): they are not application filters, so
 * they bypass the schema and are merged back untouched (an object schema would otherwise strip
 * them silently). A query that was already prepared is returned as is.
 */
export function prepareQuery(
  schema: StandardSchemaV1,
  query: QueryParams | undefined,
  site: SchemaSite,
  controlKeys?: readonly string[],
): QueryParams | undefined {
  if (query !== undefined && isRecord(query)) {
    const known = PREPARED_QUERIES.get(query);
    if (known && known.schema === schema && sameKeys(known.controlKeys, controlKeys)) return query;
  }
  let input: unknown = query;
  let controls: Record<string, unknown> | undefined;
  if (controlKeys && isRecord(query)) {
    const rest: Record<string, unknown> = {};
    for (const key of Object.keys(query)) {
      if (controlKeys.includes(key)) (controls ??= {})[key] = query[key];
      else rest[key] = query[key];
    }
    input = controls ? rest : query;
  }
  const parsed = validateOmittedAsEmpty(schema, input, site);
  if (parsed !== undefined && !isRecord(parsed)) {
    throw new ConfigError(
      `${site.resource}.${site.operation}.schema.query: the schema must produce an object (or undefined), got ${parsed === null ? "null" : Array.isArray(parsed) ? "an array" : typeof parsed}.`,
    );
  }
  if (parsed === undefined && controls === undefined) return undefined;
  const out = { ...(parsed ?? {}), ...(controls ?? {}) } as QueryParams;
  PREPARED_QUERIES.set(out, { schema, controlKeys });
  return out;
}
