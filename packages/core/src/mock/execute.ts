import { MockError } from "../errors/index.js";
import type { BuiltinConventionName } from "../operation/conventions.js";
import type { MockStore } from "./store.js";
import type { MockSource, Row } from "./source.js";

export type PaginationMode = "page" | "cursor" | "offset";

export type MockResult = { status: number; data: unknown };

/** Arguments a builtin call resolved to, independent of HTTP wire shape. */
export interface BuiltinIntent {
  op: BuiltinConventionName;
  id?: unknown;
  ids?: unknown;
  field?: string;
  value?: unknown;
  query?: Record<string, unknown>;
  body?: unknown;
}

const DEFAULT_PAGE_SIZE = 20;

function positiveInt(
  store: string,
  name: string,
  raw: unknown,
  fallback: number,
  min: number,
): number {
  if (raw === undefined || raw === null || raw === "") return fallback;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(n) || n < min) {
    throw new MockError(
      "MOCK_INVALID_INPUT",
      `${store}: ${name} must be an integer >= ${min} (got ${String(raw)})`,
    );
  }
  return n;
}

/**
 * Slice rows into the normalized contract for `mode`. `copy` runs only on the returned window.
 * Mock cursors are decimal row indexes: a documented mock format, not a model of any backend's
 * opaque cursors, ordering guarantees or snapshot behaviour. Mocks are forward-only (no
 * `previousCursor`) and report a fixed total.
 */
function slicePage(
  label: string,
  rows: readonly unknown[],
  mode: PaginationMode,
  query: Record<string, unknown>,
  copy: (rows: readonly unknown[]) => unknown[],
): unknown {
  const pageSize = positiveInt(label, "pageSize", query.pageSize, DEFAULT_PAGE_SIZE, 1);
  if (mode === "page") {
    const page = positiveInt(label, "page", query.page, 1, 1);
    const start = (page - 1) * pageSize;
    return { data: copy(rows.slice(start, start + pageSize)), total: rows.length, page, pageSize };
  }
  if (mode === "offset") {
    const offset = positiveInt(label, "offset", query.offset, 0, 0);
    const end = offset + pageSize;
    return {
      data: copy(rows.slice(offset, end)),
      total: rows.length,
      offset,
      pageSize,
      nextOffset: end < rows.length ? end : null,
    };
  }
  const start = positiveInt(label, "cursor", query.cursor, 0, 0);
  const end = start + pageSize;
  return {
    data: copy(rows.slice(start, end)),
    nextCursor: end < rows.length ? String(end) : null,
  };
}

/** Paginate an unpaginated collection (a custom mock handler's array) into the normalized contract. */
export function paginateList(
  label: string,
  rows: readonly unknown[],
  mode: PaginationMode,
  query: Record<string, unknown> = {},
): unknown {
  return slicePage(label, rows, mode, query, (r) => [...r]);
}

/**
 * Select the page window over rows held by reference, then copy only what is returned. Without
 * pagination the whole selection is returned (and so copied).
 */
function paginate(
  store: MockStore,
  label: string,
  rows: readonly Row[],
  mode: PaginationMode | undefined,
  query: Record<string, unknown> = {},
): unknown {
  if (!mode) return store.cloneRows(rows);
  return slicePage(label, rows, mode, query, (r) => store.cloneRows(r as readonly Row[]));
}

const ok = (data: unknown, status = 200): MockResult => ({ status, data });

/** Run one builtin straight against the store — never through another builtin. */
export async function runBuiltin(
  store: MockStore,
  source: MockSource,
  intent: BuiltinIntent,
  pagination: PaginationMode | undefined,
): Promise<MockResult> {
  await store.ready();
  const q = intent.query;
  const { op, id, body } = intent;
  const page = (rows: readonly Row[]) => paginate(store, source.label, rows, pagination, q);
  switch (op) {
    case "getAll":
      return ok(page(store.select(q)));
    case "getById":
      return ok(store.get(id));
    case "getMany":
      return ok(page(store.getMany(intent.ids)));
    case "getBy":
      return ok(store.getBy(intent.field!, intent.value));
    case "findFirst":
      return ok(store.findFirst(q));
    case "exists":
      return ok(store.exists(id));
    case "count":
      return ok(store.count(q));
    case "create":
    case "createMany":
      return ok(store[op](body), 201);
    case "update":
    case "patch":
      return ok(store[op](id, body));
    case "delete":
      store.delete(id);
      return ok(null, 204);
    case "deleteMany":
      store.deleteMany(body);
      return ok(null, 204);
  }
}

/**
 * Simulate a request issued through `ctx.request()` or a declarative custom operation on a
 * mocked resource. `relativePath` is already interpolated and relative to the resource path.
 * Anything outside the resource conventions is a `MOCK_UNSUPPORTED` error — never HTTP.
 */
export function routeToIntent(
  method: string,
  relativePath: string,
  query: Record<string, unknown> | undefined,
  body: unknown,
  label: string,
): BuiltinIntent {
  if (/^[a-z][a-z0-9+.-]*:/i.test(relativePath)) {
    throw new MockError(
      "MOCK_UNSUPPORTED",
      `${label}: cannot simulate absolute URL "${relativePath}" on a mocked resource`,
    );
  }
  const path = relativePath.split("?")[0]!.replace(/\/+$/, "");
  const segments = path.split("/").filter(Boolean).map(decodeURIComponent);
  const m = method.toUpperCase();

  if (segments.length === 0) {
    if (m === "GET") return { op: "getAll", query };
    if (m === "POST") return { op: "create", body };
  } else if (segments.length === 1) {
    const [seg] = segments as [string];
    if (seg === "count" && m === "GET") return { op: "count", query };
    if (seg === "bulk" && m === "POST") return { op: "createMany", body };
    if (seg === "bulk" && m === "DELETE") return { op: "deleteMany", body };
    if (m === "GET") return { op: "getById", id: seg };
    if (m === "PUT") return { op: "update", id: seg, body };
    if (m === "PATCH") return { op: "patch", id: seg, body };
    if (m === "DELETE") return { op: "delete", id: seg };
  }
  throw new MockError(
    "MOCK_UNSUPPORTED",
    `${label}: cannot simulate ${m} "${relativePath || "/"}" against in-memory records. ` +
      `Supported: GET/POST "", GET/PUT/PATCH/DELETE "/:id", GET "/count", POST/DELETE "/bulk".`,
  );
}
