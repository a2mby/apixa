import { ResponseShapeError, ValidationError } from "../errors/index.js";
import { isRecord } from "../utils/object.js";
import type { ApiResponse, GetManySort } from "../types/transport.js";

type Id = string | number;

/** A result that is not what `resource.operation` returns. */
export function shapeError(response: ApiResponse<unknown>, message: string): ResponseShapeError {
  const { resource, operation } = response.request;
  return new ResponseShapeError(`${resource}.${operation}: ${message}`, {
    status: response.status,
    data: response.data,
    response,
  });
}

/** Canonical integers share a domain; codes such as '001' remain exact strings. */
function identity(value: unknown): string | undefined {
  if (typeof value === "number") return Number.isSafeInteger(value) ? `n:${value}` : undefined;
  if (typeof value !== "string" || value.length === 0) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) && String(n) === value ? `n:${n}` : `s:${value}`;
}

export function prepareBatchIds(value: unknown): Id[] {
  if (!Array.isArray(value)) throw new ValidationError("getMany: ids must be an array.");
  const seen = new Set<string>();
  const ids: Id[] = [];
  for (const id of value) {
    const key = identity(id);
    if (key === undefined)
      throw new ValidationError("getMany: each id must be a nonempty string or safe integer.");
    if (!seen.has(key)) {
      seen.add(key);
      ids.push(id);
    }
  }
  return ids;
}

export function normalizeCount(value: unknown, response: ApiResponse<unknown>): number {
  let candidate = value;
  if (isRecord(value)) {
    const key = ["count", "total", "data", "records", "quantity", "numberOfUsers"].find((key) =>
      Object.hasOwn(value, key),
    );
    candidate =
      key !== undefined
        ? value[key]
        : Object.hasOwn(value, "statistics") &&
            isRecord(value.statistics) &&
            Object.hasOwn(value.statistics, "count")
          ? value.statistics.count
          : undefined;
  }
  if (typeof candidate === "string" && /^\d+$/.test(candidate.trim()))
    candidate = Number(candidate.trim());
  if (typeof candidate === "number" && Number.isSafeInteger(candidate) && candidate >= 0)
    return candidate;
  throw new ResponseShapeError(
    "count: expected a nonnegative safe integer in a supported count response.",
    { response, status: response.status },
  );
}

/** Validate membership once, then restore requested order and optionally sort without mutating records. */
export function finalizeBatch(
  value: unknown,
  ids: readonly Id[],
  idKey: string,
  sort: GetManySort | undefined,
  response: ApiResponse<unknown>,
  allowSubset = false,
): unknown[] {
  const fail = (message: string): never => {
    throw new ResponseShapeError(`getMany: ${message}`, { response, status: response.status });
  };
  if (!Array.isArray(value)) return fail("expected an array response.");
  const requested = new Set(ids.map((id) => identity(id)!));
  const found = new Map<string, Record<string, unknown>>();
  const extraIds: Id[] = [],
    duplicateIds: Id[] = [];
  for (const item of value) {
    if (!isRecord(item) || !Object.hasOwn(item, idKey))
      return fail(`missing identity property "${idKey}".`);
    const key = identity(item[idKey]);
    if (key === undefined) return fail(`invalid identity property "${idKey}".`);
    if (found.has(key)) duplicateIds.push(item[idKey] as Id);
    if (!requested.has(key)) extraIds.push(item[idKey] as Id);
    found.set(key, item);
  }
  const missingIds = allowSubset ? [] : ids.filter((id) => !found.has(identity(id)!));
  if (missingIds.length || extraIds.length || duplicateIds.length) {
    throw new ResponseShapeError("getMany: response identities do not match the requested ids.", {
      response,
      status: response.status,
      missingIds,
      extraIds,
      duplicateIds,
    });
  }
  const orderedIds = allowSubset ? ids.filter((id) => found.has(identity(id)!)) : ids;
  const result = orderedIds.map((id) => found.get(identity(id)!)!);
  if (sort === undefined) return result;
  const config = typeof sort === "string" ? { field: sort } : sort;
  if (
    !isRecord(config) ||
    typeof config.field !== "string" ||
    !config.field ||
    (config.order !== undefined && config.order !== "asc" && config.order !== "desc") ||
    (config.type !== undefined && config.type !== "number" && config.type !== "string")
  ) {
    throw new ValidationError("getMany: invalid sortBy configuration.");
  }
  const numeric = config.type === "number";
  const keys = result.map((item) => {
    let v = item[config.field];
    if (!Object.hasOwn(item, config.field)) return fail(`missing sort field "${config.field}".`);
    if (numeric && typeof v === "string" && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v)) v = Number(v);
    if (numeric) {
      if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER)
        return fail(`invalid numeric sort field "${config.field}".`);
      return v;
    }
    if (typeof v !== "string" && (typeof v !== "number" || !Number.isFinite(v)))
      return fail(`invalid sort field "${config.field}".`);
    return v;
  });
  const direction = config.order === "desc" ? -1 : 1;
  return result
    .map((item, i) => ({ item, i }))
    .sort((a, b) => {
      const x = keys[a.i]!,
        y = keys[b.i]!;
      return (x < y ? -direction : x > y ? direction : 0) || a.i - b.i;
    })
    .map(({ item }) => item);
}

/** Does a row's value answer the filter? `undefined` when the two cannot be compared. */
function matches(actual: unknown, wanted: unknown): boolean | undefined {
  if (Array.isArray(wanted)) {
    const each = wanted.map((value) => matches(actual, value));
    return (
      each.includes(true) || (each.length === 0 || each.includes(undefined) ? undefined : false)
    );
  }
  const types = [typeof actual, typeof wanted];
  if (types.some((type) => type !== "string" && type !== "number" && type !== "boolean"))
    return undefined;
  if (types[0] !== types[1]) {
    if (types.includes("boolean")) return undefined;
    // A query string has no numbers: `1`, `"1"` and `"1.0"` are the same value.
    return Number(actual) === Number(wanted);
  }
  return actual === wanted;
}

/**
 * `getBy` / `findFirst` in edition "next": the row must match every filter that names one of its
 * fields, as `getMany` checks ids (F-011). Filters that are no field of the row (`sort`, `q`), and
 * values that are not plain (operators, dates), say nothing about the row and are not compared.
 */
export function finalizeLookup(
  filter: Record<string, unknown> | undefined,
  wireName: (field: string) => string,
) {
  return (row: unknown, status: number, response: ApiResponse<unknown>): unknown => {
    if (!isRecord(row)) return row;
    for (const [field, wanted] of Object.entries(filter ?? {})) {
      const key = [field, wireName(field)].find((name) => Object.hasOwn(row, name));
      if (key !== undefined && matches(row[key], wanted) === false)
        throw new ResponseShapeError(
          `${response.request.resource}.${response.request.operation}: the returned record does not match "${field}". Set verify: false on the operation to accept it.`,
          { response, status },
        );
    }
    return row;
  };
}
