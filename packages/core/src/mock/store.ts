import { AbortError, MockError } from "../errors/index.js";
import { abortable } from "./abort.js";
import { isRawBody } from "../http/multipart.js";
import { clone } from "./clone.js";
import { validateRecords, type MockSource, type Row } from "./source.js";

type Id = string | number;

/** A canonical non-negative decimal integer in the safe range: `7` or `"7"`, never `"007"` or `"1e3"`. */
const isNumericId = (id: unknown): boolean => {
  const text = String(id);
  return /^(0|[1-9]\d*)$/.test(text) && Number.isSafeInteger(Number(text));
};

/** Own-property read: a filter or lookup never sees an inherited value. */
const own = (row: Row, key: string): unknown => (Object.hasOwn(row, key) ? row[key] : undefined);

/**
 * Keys that would change an object's prototype or constructor chain. Mock input containing one
 * (at any depth) is rejected, so a mutation can never alter inherited behavior.
 */
const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function findUnsafeKey(root: unknown): string | undefined {
  const stack: unknown[] = [root];
  const seen = new Set<unknown>();
  while (stack.length > 0) {
    const value = stack.pop();
    if (value === null || typeof value !== "object" || seen.has(value)) continue;
    seen.add(value);
    for (const key of Object.keys(value)) {
      if (UNSAFE_KEYS.has(key)) return key;
      stack.push((value as Record<string, unknown>)[key]);
    }
  }
  return undefined;
}

/** Exact-match filter used by list / findFirst / count. Reserved paging keys are ignored. */
const RESERVED_QUERY_KEYS = new Set(["page", "pageSize", "cursor", "offset", "id", "id[]"]);

function filterEntries(query: Record<string, unknown> | undefined): [string, unknown][] {
  if (!query) return [];
  return Object.entries(query).filter(([k, v]) => !RESERVED_QUERY_KEYS.has(k) && v !== undefined);
}

/**
 * Exact match on a field the row actually has (own, not `undefined`): a missing field never
 * matches, not even the text "undefined". Concrete values compare as strings (`30` equals `"30"`,
 * `true` equals `"true"`), an array means "any of", and an explicit `null` matches `null`.
 */
function matchesField(row: Row, key: string, value: unknown): boolean {
  const actual = own(row, key);
  if (actual === undefined) return false;
  return Array.isArray(value)
    ? value.map(String).includes(String(actual))
    : String(actual) === String(value);
}

function matchesExact(row: Row, entries: [string, unknown][]): boolean {
  return entries.every(([key, value]) => matchesField(row, key, value));
}

/** Logical aliases for the configured identity field (`id`, and `id[]` for several ids). */
const ID_ALIASES = ["id", "id[]"] as const;

/** Drop `undefined` values: an omitted property and an `undefined` one are the same record. */
const withoutUndefined = (fields: Row): Row =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));

/**
 * One initialization attempt. `invalidated` is aborted by `reset()`: every caller still waiting on
 * this attempt is released at once, even if the provider never settles.
 */
interface Load {
  promise: Promise<void>;
  invalidated: AbortController;
}

/**
 * One resource's in-memory records, used by every Core mocked resource. State is private to the
 * instance (one per client resource), seeded lazily on first use, cloned on the way in and out,
 * indexed by id.
 */
export class MockStore {
  readonly idKey: string;
  private readonly source: MockSource;
  private initial: Row[] | undefined;
  /**
   * Working rows. They share row objects with `initial` until a row is replaced: every write
   * builds a new row object, and nothing hands out a reference (reads clone). `liveRows()` is the
   * one exception, so it first makes the working rows private (`shared = false`).
   */
  private rows: Row[] = [];
  private shared = true;
  private index = new Map<string, Row>();
  /** The one in-flight initialization, if any (owned by the generation that started it). */
  private loading: Load | undefined;
  /** Ids are generated only while every id is numeric; `numberTyped` picks number vs string. */
  private numericIds = true;
  private numberTyped = true;
  /**
   * Seeded empty: nothing to infer from, so ids cannot be generated until the first explicit id
   * picks `numericIds` / `numberTyped` (see `learnIdentity`). Committed only with its mutation.
   */
  private identityPending = true;
  /** Monotonic id counter: generated ids are never reused, even after deletes. */
  private counter = 0;
  /** @internal Invalidate asynchronous work synchronously on reset. */
  generation = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private seedSnapshot?: Row[];
  /** @internal Installed by the existing file engine, not a second dataset loader. */
  initializeFiles?: (rows: Row[]) => Promise<{ rows: Row[]; commit(): void; discard(): void }>;
  /** @internal */
  resetFiles?: () => void;

  /** @internal Serialize managed operations without locking other resources. */
  async exclusive<T>(work: () => Promise<T>): Promise<T> {
    const generation = this.generation;
    const previous = this.queue;
    let release!: () => void;
    this.queue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      if (generation !== this.generation)
        throw this.fail("MOCK_INVALID_INPUT", "mock state was reset before execution");
      return await work();
    } finally {
      release();
    }
  }

  /** @internal Copy record indexes, not binary data; writes replace rows. */
  fork(): MockStore {
    const draft = new MockStore(this.source);
    draft.initial = this.initial;
    draft.rows = this.rows.slice();
    draft.index = new Map(this.index);
    draft.numericIds = this.numericIds;
    draft.numberTyped = this.numberTyped;
    draft.identityPending = this.identityPending;
    draft.counter = this.counter;
    draft.generation = this.generation;
    return draft;
  }
  /** @internal Publish one completed draft synchronously. */
  adopt(draft: MockStore): void {
    if (this.generation !== draft.generation)
      throw this.fail("MOCK_INVALID_INPUT", "mock state was reset before commit");
    this.rows = draft.rows;
    this.index = draft.index;
    this.counter = draft.counter;
    this.numericIds = draft.numericIds;
    this.numberTyped = draft.numberTyped;
    this.identityPending = draft.identityPending;
    this.shared = true;
  }

  constructor(source: MockSource) {
    this.source = source;
    this.idKey = source.idKey;
  }

  private fail(code: ConstructorParameters<typeof MockError>[0], message: string): MockError {
    return new MockError(code, `${this.source.label}: ${message}`);
  }

  /**
   * Wait until the store is seeded. Initialization is one shared piece of work owned by the store:
   * concurrent callers join it and share its outcome, and a failure is retried by the next call.
   * A caller stops waiting in exactly two ways, neither of which touches the provider:
   * - its own `signal` aborts (only that caller is released; the shared load keeps running), or
   * - `reset()` invalidates the load (every waiter is released with a reset error).
   */
  ready(signal?: AbortSignal): Promise<void> {
    if (this.initial) return Promise.resolve();
    if (signal?.aborted) return Promise.reject(signal.reason ?? new AbortError());
    const load = (this.loading ??= this.initialize());
    const waiting = abortable(load.promise, load.invalidated.signal);
    return signal ? abortable(waiting, signal) : waiting;
  }

  private initialize(): Load {
    const generation = this.generation;
    const load: Load = {
      invalidated: new AbortController(),
      // Only the attempt that is still current may clear `loading`: a stale one settling late must
      // never remove the newer generation's load.
      promise: this.seed(generation).finally(() => {
        if (this.loading === load) this.loading = undefined;
      }),
    };
    // Callers observe the rejection; this keeps it handled when every caller has stopped waiting.
    load.promise.catch(() => undefined);
    return load;
  }

  private async seed(generation: number): Promise<void> {
    let prepared: Awaited<ReturnType<NonNullable<MockStore["initializeFiles"]>>> | undefined;
    try {
      let seeded = this.seedSnapshot;
      if (!seeded) {
        const records = await this.source.load();
        validateRecords(this.source.label, records, this.idKey);
        const { limit, offset = 0 } = this.source.seed ?? {};
        seeded = records.slice(offset, limit === undefined ? undefined : offset + limit) as Row[];
        seeded = this.source.immutable ? seeded : seeded.map(clone);
      }
      if (generation !== this.generation)
        throw this.fail("MOCK_INVALID_INPUT", "mock state was reset during initialization");
      if (this.initializeFiles) prepared = await this.initializeFiles(seeded);
      if (generation !== this.generation)
        throw this.fail("MOCK_INVALID_INPUT", "mock state was reset during initialization");
      const initial = prepared?.rows ?? seeded;
      // Build indexes before publishing file state; all failure-prone preparation is complete.
      const index = new Map(initial.map((row) => [String(row[this.idKey]), row]));
      prepared?.commit();
      // `commit()` is the last step that can fail. From here on everything is synchronous and
      // cannot throw, so the snapshot, records and files become visible together or not at all.
      this.seedSnapshot = seeded;
      this.initial = initial;
      this.applyInitial();
      this.index = index;
    } catch (cause) {
      prepared?.discard();
      if (
        cause instanceof MockError ||
        (cause instanceof Error && "code" in cause && cause.code === "VALIDATION")
      )
        throw cause;
      const detail = cause instanceof Error ? cause.message : String(cause);
      throw new MockError(
        "MOCK_LOAD",
        `${this.source.label}: failed to load mock data — ${detail}`,
        { cause },
      );
    }
  }

  private applyInitial(): void {
    this.rows = this.initial!.slice();
    this.shared = true;
    this.index = new Map(this.rows.map((row) => [String(row[this.idKey]), row]));
    // The first record decides number vs string; an empty dataset waits for its first explicit id.
    this.numericIds = this.rows.every((row) => isNumericId(row[this.idKey]));
    this.numberTyped = this.rows.length === 0 || typeof this.rows[0]![this.idKey] === "number";
    this.identityPending = this.rows.length === 0;
    // A reduce, not `Math.max(...rows)`: spreading a very large dataset can overflow the call stack,
    // and this runs after the file state has already been committed.
    this.counter = this.numericIds
      ? this.rows.reduce((max, row) => Math.max(max, Number(row[this.idKey])), 0)
      : 0;
  }

  /**
   * Live, unchecked rows for code that edits records in place. Call `reindex()` afterwards if ids
   * were added, removed, or changed. Nothing here validates the edits: duplicate ids, missing ids,
   * the id strategy and the id counter are the caller's responsibility.
   */
  liveRows(): Row[] {
    if (this.shared) {
      this.rows = this.rows.map(clone);
      this.shared = false;
      this.reindex();
    }
    return this.rows;
  }

  reindex(): void {
    this.index = new Map(this.rows.map((row) => [String(row[this.idKey]), row]));
  }

  /**
   * Back to the seeded state. A store that never loaded stays unloaded (next call seeds it).
   * A load still in flight is invalidated: its waiters are released at once and the next call
   * starts a fresh one. A provider cannot be cancelled, so the old one may keep running; its
   * result is discarded by the generation checks in `seed()`.
   */
  reset(): void {
    this.generation++;
    const stale = this.loading;
    this.loading = undefined;
    stale?.invalidated.abort(
      this.fail("MOCK_INVALID_INPUT", "mock state was reset during initialization"),
    );
    this.queue = Promise.resolve();
    this.resetFiles?.();
    if (this.initializeFiles) {
      this.initial = undefined;
      this.rows = [];
      this.index.clear();
    } else if (this.initial) this.applyInitial();
  }

  private key(id: unknown): string {
    if ((typeof id !== "string" && typeof id !== "number") || id === "") {
      throw this.fail(
        "MOCK_INVALID_INPUT",
        `invalid ${this.idKey} ${JSON.stringify(id) ?? String(id)} (expected a non-empty string or number)`,
      );
    }
    return String(id);
  }

  private find(id: unknown): Row {
    const key = this.key(id);
    const row = this.index.get(key);
    if (!row) throw this.fail("MOCK_NOT_FOUND", `no record with ${this.idKey} "${key}"`);
    return row;
  }

  private input(value: unknown, what: string): Row {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      throw this.fail("MOCK_INVALID_INPUT", `${what} must be a plain object`);
    }
    if (isRawBody(value)) {
      // A raw body is valid on the wire, but no record can be built from it: storing its own
      // enumerable properties would keep a meaningless `{ "0": 1, … }` or `{}` row.
      throw this.fail(
        "MOCK_INVALID_INPUT",
        `${what} must be a plain object, not a raw ${(value as object).constructor?.name ?? "body"}; a mocked record cannot be built from raw bytes or a form body`,
      );
    }
    let copy: Row;
    try {
      copy = clone(value as Row);
    } catch (cause) {
      throw new MockError(
        "MOCK_INVALID_INPUT",
        `${this.source.label}: ${what} must be structured-cloneable`,
        { cause },
      );
    }
    const unsafe = findUnsafeKey(copy);
    if (unsafe !== undefined) {
      throw this.fail("MOCK_INVALID_INPUT", `${what} must not contain the key "${unsafe}"`);
    }
    return copy;
  }

  /** Next unused numeric id, skipping `reserved` keys (explicit ids elsewhere in the same batch). */
  private nextId(reserved?: ReadonlySet<string>): Id {
    if (this.identityPending) {
      throw this.fail(
        "MOCK_INVALID_INPUT",
        `cannot generate "${this.idKey}" automatically: there are no records to infer the id type ` +
          `from. Provide an explicit "${this.idKey}" on the first record; its type decides how later ` +
          `ids are generated.`,
      );
    }
    if (!this.numericIds) {
      throw this.fail(
        "MOCK_INVALID_INPUT",
        `cannot generate "${this.idKey}" automatically: ids are only generated when every existing ` +
          `id is numeric. Provide an explicit "${this.idKey}" value.`,
      );
    }
    do {
      if (this.counter >= Number.MAX_SAFE_INTEGER) {
        throw this.fail("MOCK_INVALID_INPUT", `no numeric ${this.idKey} is left to generate`);
      }
      this.counter++;
    } while (this.index.has(String(this.counter)) || reserved?.has(String(this.counter)));
    return this.numberTyped ? this.counter : String(this.counter);
  }

  private assertSameId(input: Row, current: Row): void {
    if (
      input[this.idKey] !== undefined &&
      String(input[this.idKey]) !== String(current[this.idKey])
    ) {
      throw this.fail(
        "MOCK_INVALID_INPUT",
        `cannot change ${this.idKey} from "${String(current[this.idKey])}"`,
      );
    }
  }

  /** An empty dataset has no ids to infer from: its first explicit id sets the generation strategy. */
  private learnIdentity(id: unknown): void {
    if (!this.identityPending) return;
    this.identityPending = false;
    this.numericIds = isNumericId(id);
    this.numberTyped = typeof id === "number";
  }

  private insert(row: Row, reserved?: ReadonlySet<string>): Row {
    if (row[this.idKey] === undefined) row[this.idKey] = this.nextId(reserved);
    const key = this.key(row[this.idKey]);
    if (this.index.has(key))
      throw this.fail("MOCK_DUPLICATE_ID", `a record with ${this.idKey} "${key}" already exists`);
    this.learnIdentity(row[this.idKey]);
    this.rows.push(row);
    this.index.set(key, row);
    return row;
  }

  private replaceRow(current: Row, next: Row): Row {
    const i = this.rows.indexOf(current);
    this.rows[i] = next;
    this.index.set(String(current[this.idKey]), next);
    return next;
  }

  // ---- reads (each independent; none calls another public operation) ----

  /**
   * Matching rows by reference, for the engine only: callers must clone (`cloneRows`) whatever
   * they return. Lets a paginated read copy one page instead of the whole dataset.
   */
  select(query?: Record<string, unknown>): readonly Row[] {
    const entries = filterEntries(query);
    let rows = this.rows;
    // `id` / `id[]` are aliases for the configured identity field (which, like any other field,
    // can also be filtered by its own name). Every filter given must match (AND).
    for (const alias of ID_ALIASES) {
      const ids = query?.[alias];
      if (ids === undefined || ids === null) continue;
      const wanted = new Set((Array.isArray(ids) ? ids : [ids]).map(String));
      rows = rows.filter((row) => wanted.has(String(own(row, this.idKey))));
    }
    return entries.length ? rows.filter((row) => matchesExact(row, entries)) : rows;
  }

  cloneRows(rows: readonly Row[]): Row[] {
    return rows.map(clone);
  }

  /** Exact-match filter over non-paging query keys; `id` values select those ids. */
  list(query?: Record<string, unknown>): Row[] {
    return this.cloneRows(this.select(query));
  }

  get(id: unknown): Row {
    return clone(this.find(id));
  }

  /**
   * Requested order, duplicates collapsed; ids with no record are skipped here. Strictness is not
   * the store's job: a non-paginated `getMany` rejects missing ids when its result is finalized
   * (`finalizeBatch`), while a paginated one accepts the subset.
   */
  getMany(ids: unknown): Row[] {
    if (!Array.isArray(ids))
      throw this.fail("MOCK_INVALID_INPUT", "getMany expects an array of ids");
    const out: Row[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      const key = this.key(id);
      if (seen.has(key)) continue;
      seen.add(key);
      const row = this.index.get(key);
      if (row) out.push(clone(row));
    }
    return out;
  }

  exists(id: unknown): boolean {
    return this.index.has(this.key(id));
  }

  getBy(name: string, value: unknown): Row | null {
    const row = this.rows.find((r) => matchesField(r, name, value));
    return row ? clone(row) : null;
  }

  /** First row `list()` would return for the same query (ids included). */
  findFirst(query?: Record<string, unknown>): Row | null {
    const row = this.select(query)[0];
    return row ? clone(row) : null;
  }

  /** Number of rows `list()` would return for the same query (ids included). */
  count(query?: Record<string, unknown>): number {
    return this.select(query).length;
  }

  // ---- writes ----

  create(body: unknown): Row {
    return clone(this.insert(this.input(body, "create() input")));
  }

  /** Validates every item first, then inserts all (no partial writes on duplicate ids). */
  createMany(bodies: unknown): Row[] {
    if (!Array.isArray(bodies))
      throw this.fail("MOCK_INVALID_INPUT", "createMany expects an array");
    const rows = bodies.map((body, i) => this.input(body, `createMany[${i}]`));
    const keys = new Set<string>();
    for (const row of rows) {
      if (row[this.idKey] === undefined) continue;
      const key = this.key(row[this.idKey]);
      if (this.index.has(key) || keys.has(key)) {
        throw this.fail("MOCK_DUPLICATE_ID", `a record with ${this.idKey} "${key}" already exists`);
      }
      keys.add(key);
    }
    // Allocate and validate the complete batch on a draft before publishing any row or counter.
    const draft = this.fork();
    // A still-empty dataset takes its strategy from the batch's first explicit id, up front, so
    // records without ids generate the same kind of id regardless of their position.
    const firstExplicit = rows.find((row) => row[this.idKey] !== undefined);
    if (firstExplicit) draft.learnIdentity(firstExplicit[this.idKey]);
    if (draft.identityPending && rows.length > 0) {
      throw this.fail(
        "MOCK_INVALID_INPUT",
        `createMany has no explicit "${this.idKey}" on any record: there are no records to infer ` +
          `the id type from, so at least one record needs an explicit "${this.idKey}".`,
      );
    }
    if (!draft.numericIds) {
      const missing = rows.findIndex((row) => row[this.idKey] === undefined);
      if (missing !== -1) {
        throw this.fail(
          "MOCK_INVALID_INPUT",
          `createMany[${missing}] has no "${this.idKey}": ids are only generated when every existing ` +
            `id is numeric. Provide an explicit "${this.idKey}" for every record.`,
        );
      }
    }
    // Generated ids skip every explicit id in the batch, wherever it appears.
    const result = rows.map((row) => clone(draft.insert(row, keys)));
    this.adopt(draft);
    return result;
  }

  update(id: unknown, body: unknown): Row {
    const changes = this.input(body, "update() input");
    const current = this.find(id);
    this.assertSameId(changes, current);
    const { [this.idKey]: _ignored, ...fields } = changes;
    return clone(
      this.replaceRow(current, { [this.idKey]: current[this.idKey], ...withoutUndefined(fields) }),
    );
  }

  patch(id: unknown, body: unknown): Row {
    const changes = this.input(body, "patch() input");
    const current = this.find(id);
    this.assertSameId(changes, current);
    const next: Row = { ...current };
    for (const [key, value] of Object.entries(changes)) {
      if (value !== undefined && key !== this.idKey) next[key] = value;
    }
    return clone(this.replaceRow(current, next));
  }

  /** Replace when the id exists, otherwise insert with that id. */
  upsert(id: unknown, body: unknown): Row {
    const key = this.key(id);
    const changes = this.input(body, "upsert() input");
    const current = this.index.get(key);
    if (current) {
      this.assertSameId(changes, current);
      const { [this.idKey]: _ignored, ...fields } = changes;
      return clone(
        this.replaceRow(current, {
          [this.idKey]: current[this.idKey],
          ...withoutUndefined(fields),
        }),
      );
    }
    if (changes[this.idKey] !== undefined && String(changes[this.idKey]) !== key) {
      throw this.fail("MOCK_INVALID_INPUT", `body ${this.idKey} does not match "${key}"`);
    }
    return clone(this.insert({ ...changes, [this.idKey]: id }));
  }

  delete(id: unknown): void {
    const row = this.find(id);
    this.rows.splice(this.rows.indexOf(row), 1);
    this.index.delete(String(row[this.idKey]));
  }

  /** Removes the listed ids that exist; missing ids are ignored (idempotent bulk delete). */
  deleteMany(ids: unknown): void {
    if (!Array.isArray(ids))
      throw this.fail("MOCK_INVALID_INPUT", "deleteMany expects an array of ids");
    const keys = new Set(ids.map((id) => this.key(id)));
    this.rows = this.rows.filter((row) => !keys.has(String(row[this.idKey])));
    for (const key of keys) this.index.delete(key);
  }
}
