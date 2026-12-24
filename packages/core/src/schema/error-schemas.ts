import { ConfigError } from "../errors/index.js";
import type { StandardSchemaV1 } from "../types/standard-schema.js";
import { isStandardSchema } from "./validate.js";

/**
 * Resolved `schema.error`: one validator (or an explicit "not validated") per key. Keys are an exact
 * status ("404"), a range ("4XX") or "default". A single validator is the `default` entry.
 */
export type ErrorSchemaTable = ReadonlyMap<string, StandardSchemaV1 | false>;

const RANGE_KEYS = new Set(["3XX", "4XX", "5XX"]);
const EXACT_STATUS = /^[1-5]\d\d$/;

/** Does an error schema value look like a status map rather than a validator or `false`? */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Static shape check for `schema.error` on a resource (`allowFalse: false`) or an operation.
 * A validator is recognized by its `~standard` interface and is never executed here.
 */
export function validateErrorSchemaOption(
  where: string,
  value: unknown,
  allowFalse: boolean,
): void {
  if (value === false) {
    if (allowFalse) return;
    throw new ConfigError(
      `${where}: Expected a Standard Schema V1-compatible validator or a status map. false is only accepted on a resource or an operation.`,
    );
  }
  if (isStandardSchema(value)) return;
  if (!isPlainRecord(value)) {
    throw new ConfigError(
      `${where}: Expected a Standard Schema V1-compatible validator${allowFalse ? ", false" : ""} or a status map such as { 404: NotFound, default: Problem }.`,
    );
  }
  const keys = Object.keys(value);
  if (keys.length === 0) {
    throw new ConfigError(
      `${where}: A status map needs at least one entry (an exact status, "3XX", "4XX", "5XX" or "default").`,
    );
  }
  for (const key of keys) {
    const entry = value[key];
    if (!isErrorStatusKey(key)) {
      throw new ConfigError(
        `${where}.${key}: Unknown error status key. Use an exact status from 300 to 599 (404 or "404"), "3XX", "4XX", "5XX" or "default". Success statuses are declared with schema.response.`,
      );
    }
    if (entry !== false && !isStandardSchema(entry)) {
      throw new ConfigError(
        `${where}.${key}: Expected a Standard Schema V1-compatible validator or false.`,
      );
    }
  }
}

function isErrorStatusKey(key: string): boolean {
  if (key === "default" || RANGE_KEYS.has(key)) return true;
  return EXACT_STATUS.test(key) && Number(key) >= 300;
}

/** Normalizes a validated `schema.error` value (validator or map) to a table. */
export function toErrorSchemaTable(value: unknown): ErrorSchemaTable | undefined {
  if (isStandardSchema(value)) return new Map([["default", value]]);
  if (!isPlainRecord(value)) return undefined;
  const table = new Map<string, StandardSchemaV1 | false>();
  for (const key of Object.keys(value)) {
    const entry = value[key];
    if (entry === false || isStandardSchema(entry)) table.set(key, entry);
  }
  return table;
}

/**
 * One scope's `schema.error` over the inherited table: `false` turns it off, a validator replaces it
 * and a status map is merged key by key.
 */
export function inheritErrorSchemas(
  base: ErrorSchemaTable | undefined,
  value: unknown,
): ErrorSchemaTable | undefined {
  if (value === undefined) return base;
  const own = value === false ? undefined : toErrorSchemaTable(value);
  return own && !isStandardSchema(value) ? mergeErrorSchemaTables(base, own) : own;
}

/** A deeper scope's map merged over the inherited table: its keys win, other keys stay. */
function mergeErrorSchemaTables(
  base: ErrorSchemaTable | undefined,
  override: ErrorSchemaTable,
): ErrorSchemaTable {
  if (!base) return override;
  const merged = new Map(base);
  for (const [key, entry] of override) merged.set(key, entry);
  return merged;
}

/**
 * The validator for a failed response status: the first match in the order exact status, range,
 * `default`. An entry of `false` is a match that skips validation. Entries are never combined.
 */
export function pickErrorSchema(
  table: ErrorSchemaTable,
  status: number,
): StandardSchemaV1 | undefined {
  const entry =
    table.get(String(status)) ?? table.get(`${Math.floor(status / 100)}XX`) ?? table.get("default");
  return entry === false ? undefined : entry;
}
