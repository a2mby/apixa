/**
 * Dependency-free adapter: an Ajv-shaped validate function (runtime-compiled OR standalone-generated)
 * -> Standard Schema V1. Imports nothing: `apixa generate` copies this file next to the generated client, so it declares the
 * Standard Schema V1 shapes itself (https://standardschema.dev, the same structure Apixa's `schema` options accept).
 *
 * Contract:
 *  - `validate(value)` returns `{ value }` with the SAME reference (never a copy, never mutated by the
 *    adapter) or `{ issues }`.
 *  - It is SYNCHRONOUS (usable for Apixa `schema.query`).
 *  - The underlying validator MUST NOT mutate: do not enable Ajv `coerceTypes`, `useDefaults`,
 *    `removeAdditional`. `mutationGuard` offers defence (see below).
 */
/** Standard Schema V1, structurally (https://standardschema.dev). */
export interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown,
      options?: { readonly libraryOptions?: Record<string, unknown> | undefined } | undefined,
    ) => StandardSchemaResult<Output> | Promise<StandardSchemaResult<Output>>;
    readonly types?: { readonly input: Input; readonly output: Output } | undefined;
  };
}

export type StandardSchemaResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: ReadonlyArray<StandardSchemaIssue> };

export interface StandardSchemaIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
}

/** Subset of Ajv's ErrorObject that the adapter reads. */
export interface AjvLikeError {
  readonly instancePath: string;
  readonly keyword: string;
  readonly message?: string | undefined;
  readonly params: Readonly<Record<string, unknown>>;
  readonly schemaPath?: string | undefined;
}

/** Ajv's ValidateFunction (and standalone output) structurally: a type guard carrying `.errors`. */
export interface AjvLikeValidate<T = unknown> {
  (data: unknown): data is T;
  errors?: AjvLikeError[] | null | undefined;
}

export interface FromJsonSchemaOptions {
  /** Standard Schema `vendor` string. */
  readonly vendor?: string;
  /**
   * "none"   (default) trust the validator not to mutate (zero overhead).
   * "clone"  validate a structuredClone and return the ORIGINAL reference: a mutating validator
   *          (coerceTypes/useDefaults/removeAdditional) can no longer change the caller's data. It does
   *          NOT make coercion safe: the clone is coerced and passes while the ORIGINAL (still the wrong
   *          type) is returned. Prefer refusing such options (assertNonMutatingAjv / generate.mjs).
   *          Costs one clone per call.
   * "detect" validate the original; throw if a JSON snapshot taken before differs from after
   *          (dev/test guard; costs two JSON.stringify per call).
   */
  readonly mutationGuard?: "none" | "clone" | "detect";
  /**
   * How union (`anyOf`/`oneOf`) failures are reported.
   * "all"  (default) every error Ajv produced.
   * "best" for each failing union keep only the branch with the fewest errors, plus the union error.
   */
  readonly unions?: "all" | "best";
  /**
   * Core validates a missing body/query as `undefined` (no silent `{}`). JSON Schema cannot express
   * "undefined", so `optional: true` accepts `undefined` and returns `{ value: undefined }`, and the schema's TYPES
   * include `undefined` too. Use it for a request BODY that may be omitted (a positional argument).
   */
  readonly optional?: boolean;
  /**
   * Runtime-only variant of `optional`: accepts `undefined` but leaves the types alone. Use it for a QUERY whose
   * parameters are all optional: Core already types `query` as an optional property, so adding `undefined` to the
   * schema type would change the generated client's type.
   */
  readonly acceptUndefined?: boolean;
  /**
   * Upper bound on the issues returned (default 100). Defence in depth for `allErrors` validators: one hostile
   * response must not become an unbounded error object that is stored, logged or re-thrown.
   */
  readonly maxIssues?: number;
  /** Override per-error message formatting. `received` is the value found at the issue path. */
  readonly message?: (error: AjvLikeError, received: unknown) => string | undefined;
}

// ---------------------------------------------------------------------------------------------

const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** JSON Pointer ("/lines/0/qty", with ~0 ~1 escapes) -> ["lines", 0, "qty"]; index segments become numbers only when the parent is really an array. */
export function pointerToPath(pointer: string, root?: unknown): (string | number)[] {
  if (pointer === "") return [];
  const out: (string | number)[] = [];
  let cur: unknown = root;
  for (const raw of pointer.slice(1).split("/")) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (Array.isArray(cur) && /^(?:0|[1-9]\d*)$/.test(key)) {
      out.push(Number(key));
      cur = cur[Number(key)];
    } else {
      out.push(key);
      cur =
        cur !== null && typeof cur === "object" && hasOwn(cur, key)
          ? (cur as Record<string, unknown>)[key]
          : undefined;
    }
  }
  return out;
}

function valueAt(root: unknown, path: readonly (string | number)[]): unknown {
  let cur: unknown = root;
  for (const k of path) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string | number, unknown>)[k];
  }
  return cur;
}

function describe(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (v === undefined) return "undefined";
  return typeof v === "number" && Number.isInteger(v) ? "integer" : typeof v;
}

function pathOf(e: AjvLikeError, root: unknown): (string | number)[] {
  const base = pointerToPath(e.instancePath, root);
  // Keywords whose error points at the PARENT object but name a child key: point at the child.
  const child =
    (e.params["missingProperty"] as string | undefined) ??
    (e.params["additionalProperty"] as string | undefined) ??
    (e.params["unevaluatedProperty"] as string | undefined) ??
    (e.params["propertyName"] as string | undefined);
  return child !== undefined &&
    [
      "required",
      "additionalProperties",
      "unevaluatedProperties",
      "propertyNames",
      "dependentRequired",
      "dependencies",
    ].includes(e.keyword)
    ? [...base, child]
    : base;
}

function messageOf(e: AjvLikeError, received: unknown): string {
  const p = e.params;
  switch (e.keyword) {
    case "required":
      return `Required property "${String(p["missingProperty"])}" is missing`;
    case "additionalProperties":
      return `Unexpected property "${String(p["additionalProperty"])}"`;
    case "unevaluatedProperties":
      return `Unexpected property "${String(p["unevaluatedProperty"])}"`;
    case "type":
      return `Expected ${[p["type"]].flat().join(" | ")}, received ${describe(received)}`;
    case "enum":
      return `Expected one of ${(p["allowedValues"] as unknown[]).map((v) => JSON.stringify(v)).join(", ")}`;
    case "const":
      return `Expected ${JSON.stringify(p["allowedValue"])}`;
    case "anyOf":
    case "oneOf":
      return e.message === undefined
        ? "Value does not match any allowed shape"
        : `Value ${e.message}`;
    default:
      return e.message === undefined
        ? `Failed "${e.keyword}"`
        : e.message.charAt(0).toUpperCase() + e.message.slice(1);
  }
}

function collapseUnions(errors: readonly AjvLikeError[]): readonly AjvLikeError[] {
  const unions = errors.filter((e) => e.keyword === "anyOf" || e.keyword === "oneOf");
  if (unions.length === 0) return errors;
  let kept = errors;
  for (const u of unions) {
    const unionSchemaPath = u.schemaPath ?? "";
    const branchRe = new RegExp(
      `^${unionSchemaPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/(\\d+)/`,
    );
    const inBranch = (e: AjvLikeError) =>
      e !== u && e.instancePath.startsWith(u.instancePath) && branchRe.test(e.schemaPath ?? "");
    const branches = new Map<string, AjvLikeError[]>();
    for (const e of kept) {
      if (!inBranch(e)) continue;
      const m = branchRe.exec(e.schemaPath ?? "");
      if (m?.[1] !== undefined) branches.set(m[1], [...(branches.get(m[1]) ?? []), e]);
    }
    if (branches.size === 0) continue;
    const best = [...branches.entries()].sort((a, b) => a[1].length - b[1].length)[0]![1];
    kept = kept.filter((e) => !inBranch(e) || best.includes(e));
  }
  return kept;
}

/** Throws for options that make Ajv rewrite the validated value; call on a runtime Ajv instance. */
export function assertNonMutatingAjv(ajv: { opts: Record<string, unknown> }): void {
  const o = ajv.opts;
  const bad = (["coerceTypes", "useDefaults"] as const).filter(
    (k) => o[k] !== undefined && o[k] !== false,
  );
  if (o["removeAdditional"] !== undefined && o["removeAdditional"] !== false)
    bad.push("removeAdditional" as never);
  if (bad.length > 0) {
    throw new Error(
      `Ajv option(s) ${bad.join(", ")} mutate the validated value in place; Apixa JSON Schema validators must not mutate. Remove them.`,
    );
  }
}

// NoInfer<Input>: stops TS from inferring Input = unknown out of the CONTEXTUAL return type
// (e.g. when called inline inside `schema: { body: fromJsonSchemaValidator(...) }`), which silently turned the body type into `unknown`.
export function fromJsonSchemaValidator<Output, Input = Output>(
  validate: AjvLikeValidate<Output>,
  options: FromJsonSchemaOptions & { readonly optional: true },
): StandardSchemaV1<NoInfer<Input> | undefined, Output | undefined>;
export function fromJsonSchemaValidator<Output, Input = Output>(
  validate: AjvLikeValidate<Output>,
  options?: FromJsonSchemaOptions,
): StandardSchemaV1<NoInfer<Input>, Output>;
export function fromJsonSchemaValidator<Output, Input = Output>(
  validate: AjvLikeValidate<Output>,
  options: FromJsonSchemaOptions = {},
): StandardSchemaV1<NoInfer<Input> | undefined, Output | undefined> {
  const guard = options.mutationGuard ?? "none";
  const run = (value: unknown): StandardSchemaResult<Output> => {
    if (value === undefined && (options.optional === true || options.acceptUndefined === true))
      return { value: undefined as Output };
    let subject = value;
    let before: string | undefined;
    if (guard === "clone") subject = structuredClone(value);
    else if (guard === "detect") before = JSON.stringify(value);
    let ok: boolean;
    try {
      ok = validate(subject);
    } catch (error) {
      // A recursive schema validated against a hostile, deeply nested payload overflows the stack. Fail CLOSED with an
      // ordinary validation issue instead of an untyped RangeError escaping from Core's schema step.
      if (error instanceof RangeError)
        return { issues: [{ message: "Value is nested too deeply to validate" }] };
      throw error;
    }
    if (guard === "detect" && JSON.stringify(value) !== before) {
      throw new Error(
        "JSON Schema validator mutated its input (coerceTypes/useDefaults/removeAdditional?)",
      );
    }
    if (ok) return { value: value as Output }; // SAME reference, unmodified
    const raw = validate.errors ?? [];
    const errors = options.unions === "best" ? collapseUnions(raw) : raw;
    const seen = new Set<string>();
    const issues: StandardSchemaIssue[] = [];
    const limit = options.maxIssues ?? 100;
    for (const e of errors) {
      if (issues.length >= limit) break;
      const path = pathOf(e, value);
      const received = valueAt(value, pointerToPath(e.instancePath, value));
      const message = options.message?.(e, received) ?? messageOf(e, received);
      const key = `${path.join("\u0000")}\u0001${message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      issues.push({ message, path });
    }
    // Ajv returned false without errors (should not happen): still fail, never silently pass.
    if (issues.length === 0) issues.push({ message: "Value does not satisfy the JSON Schema" });
    return { issues };
  };
  return {
    "~standard": {
      version: 1,
      vendor: options.vendor ?? "apixa-json-schema",
      validate: run,
      // Phantom: carries Input/Output for InferSchemaInput/Output. Never read at runtime.
      types: undefined as unknown as { input: Input | undefined; output: Output | undefined },
    },
  };
}
