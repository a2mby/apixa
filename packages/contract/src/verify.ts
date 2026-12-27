import { describeApi, ResponseShapeError } from "@apixa/core";

export type LookupOperation = "getBy" | "findFirst" | "getMany";

/** What one lookup did against the real backend. */
export interface LookupCheck {
  readonly resource: string;
  readonly operation: LookupOperation;
  /**
   * `ok`: the backend applied the filter. `ignored`: it returned records the filter excludes.
   * `failed`: the request failed or found nothing. `skipped`: there was nothing to compare.
   */
  readonly status: "ok" | "ignored" | "failed" | "skipped";
  readonly message: string;
}

export interface VerifyContractResult {
  /** `false` when a check is `ignored` or `failed`. A skipped check does not fail the result. */
  readonly ok: boolean;
  readonly checks: readonly LookupCheck[];
}

export interface VerifyResourceOptions {
  /** The field `getBy` and `findFirst` filter by. Default: the resource's `idKey`. */
  field?: string;
  /** Path parameters of the resource, for example `{ orgId: "1" }`. */
  params?: Record<string, string | number>;
  /** Query parameters every request of this resource needs. */
  query?: Record<string, unknown>;
}

export interface VerifyContractOptions {
  /** Per resource: how to look it up, or `false` to leave it out. */
  resources?: Record<string, VerifyResourceOptions | false>;
}

type Row = Record<string, unknown>;
type Call = (...args: unknown[]) => Promise<unknown>;

const LOOKUPS = ["getBy", "findFirst", "getMany"] as const;
const isRow = (value: unknown): value is Row =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isValue = (value: unknown): value is string | number =>
  (typeof value === "string" && value !== "") || typeof value === "number";
const show = (value: unknown): string => JSON.stringify(value) ?? String(value);

/** The records of a list result: an array, or the `data` of a page. */
function rowsOf(result: unknown): Row[] {
  const list = isRow(result) ? result.data : result;
  return Array.isArray(list) ? list.filter(isRow) : [];
}

async function check(
  operation: LookupOperation,
  call: Call,
  field: string,
  value: string | number,
  request: { params?: object; query?: object },
): Promise<Omit<LookupCheck, "resource" | "operation">> {
  const filter = `${field}=${show(value)}`;
  try {
    if (operation === "getMany") {
      const found = rowsOf(await call([value], request));
      return found.length > 0
        ? { status: "ok", message: `returned only the requested record (${filter})` }
        : { status: "failed", message: `found nothing for ${filter}, which getAll returned` };
    }
    const row =
      operation === "getBy"
        ? await call(field, value, request)
        : await call({ ...request, query: { ...request.query, [field]: value } });
    if (!isRow(row))
      return { status: "failed", message: `found nothing for ${filter}, which getAll returned` };
    return String(row[field]) === String(value)
      ? { status: "ok", message: `returned the matching record (${filter})` }
      : {
          status: "ignored",
          message: `asked for ${filter} and got ${field}=${show(row[field])}: the backend ignores this filter, so ${operation} returns the wrong record`,
        };
  } catch (error) {
    if (error instanceof ResponseShapeError && error.extraIds?.length)
      return {
        status: "ignored",
        message: `asked for ${filter} and also got ${error.extraIds.length} other record(s): the backend ignores this filter`,
      };
    // Core refuses a record that does not match the filter, unless the operation has `verify: false`.
    if (error instanceof ResponseShapeError && error.message.includes(`does not match "${field}"`))
      return {
        status: "ignored",
        message: `asked for ${filter} and got another record: the backend ignores this filter, so ${operation} fails`,
      };
    return { status: "failed", message: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Runs `getBy`, `findFirst` and `getMany` of every resource against the real backend and reports the backends that
 * ignore the filter: a server that drops an unknown query parameter answers `200` with its first record, whatever was
 * asked. Core refuses such a record at the call; this finds it before a user does.
 *
 * It sends real read requests with the client's own configuration (base URL, headers, token), so point the client at a
 * development or staging backend that has at least two records per resource. It never writes. Mocked resources are
 * skipped: the mock engine always filters.
 */
export async function verifyContract(
  api: object,
  options: VerifyContractOptions = {},
): Promise<VerifyContractResult> {
  const checks: LookupCheck[] = [];
  for (const resource of Object.values(describeApi(api).resources)) {
    const settings = options.resources?.[resource.name];
    if (settings === false) continue;
    const operations = LOOKUPS.filter((name) => Object.hasOwn(resource.operations, name));
    if (operations.length === 0) continue;
    const report = (
      operation: LookupOperation,
      result: Omit<LookupCheck, "resource" | "operation">,
    ) => void checks.push({ resource: resource.name, operation, ...result });
    const skipAll = (message: string, status: "skipped" | "failed" = "skipped") =>
      operations.forEach((operation) => report(operation, { status, message }));

    if (resource.mocked) {
      skipAll("the resource is mocked");
      continue;
    }
    const client = (api as Record<string, Record<string, Call>>)[resource.name]!;
    if (!Object.hasOwn(resource.operations, "getAll")) {
      skipAll("getAll is disabled, so there is no record to look for");
      continue;
    }
    const request = { params: settings?.params, query: settings?.query };
    let rows: Row[];
    try {
      rows = rowsOf(await client.getAll!(request));
    } catch (error) {
      skipAll(`getAll failed: ${error instanceof Error ? error.message : String(error)}`, "failed");
      continue;
    }
    for (const operation of operations) {
      const field = operation === "getMany" ? resource.idKey : (settings?.field ?? resource.idKey);
      // A backend that ignores the filter answers with its first record, so look for a different one.
      const value = rows
        .map((row) => row[field])
        .find((found) => isValue(found) && String(found) !== String(rows[0]![field]));
      if (!isValue(value))
        report(operation, {
          status: "skipped",
          message: `needs two records with different "${field}" values; getAll returned ${rows.length} record(s)`,
        });
      else report(operation, await check(operation, client[operation]!, field, value, request));
    }
  }
  return {
    ok: checks.every(({ status }) => status === "ok" || status === "skipped"),
    checks,
  };
}
