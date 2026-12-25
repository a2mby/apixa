/**
 * Standard Schema V1 (https://standardschema.dev), declared here as types only so Apixa has no
 * runtime or type dependency on any validation library. Structurally identical to
 * `@standard-schema/spec`: Zod, Valibot, ArkType and other compliant validators satisfy it.
 */
export interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly "~standard": StandardSchemaProps<Input, Output>;
}

export interface StandardSchemaProps<Input = unknown, Output = Input> {
  readonly version: 1;
  readonly vendor: string;
  readonly validate: (
    value: unknown,
    options?: { readonly libraryOptions?: Record<string, unknown> | undefined } | undefined,
  ) => StandardSchemaResult<Output> | Promise<StandardSchemaResult<Output>>;
  readonly types?: StandardSchemaTypes<Input, Output> | undefined;
}

export type StandardSchemaResult<Output> = StandardSchemaSuccess<Output> | StandardSchemaFailure;

export interface StandardSchemaSuccess<Output> {
  readonly value: Output;
  readonly issues?: undefined;
}

export interface StandardSchemaFailure {
  readonly issues: ReadonlyArray<StandardSchemaIssue>;
}

/** One reported problem. `path` is the standardized location inside the validated value. */
export interface StandardSchemaIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | StandardSchemaPathSegment> | undefined;
}

export interface StandardSchemaPathSegment {
  readonly key: PropertyKey;
}

export interface StandardSchemaTypes<Input = unknown, Output = Input> {
  readonly input: Input;
  readonly output: Output;
}

/** What callers supply (`schema.body`, `schema.query`). */
export type InferSchemaInput<S extends StandardSchemaV1> = NonNullable<
  S["~standard"]["types"]
>["input"];

/** What the validator produces (`schema.response`, and the value the pipeline continues with). */
export type InferSchemaOutput<S extends StandardSchemaV1> = NonNullable<
  S["~standard"]["types"]
>["output"];

/**
 * `schema.error` as a status map. Keys are an exact status (`404`, also written `"404"`), a range
 * (`"3XX"`, `"4XX"`, `"5XX"`) or `default`. For a failed response Core uses the first match: the
 * exact status, then its range, then `default`. A value is a validator, or `false` to skip
 * validation for that status. A status with no match is not validated.
 */
export interface ErrorSchemaMap {
  [status: number]: StandardSchemaV1 | false;
  [status: `${number}`]: StandardSchemaV1 | false;
  "3XX"?: StandardSchemaV1 | false;
  "4XX"?: StandardSchemaV1 | false;
  "5XX"?: StandardSchemaV1 | false;
  default?: StandardSchemaV1 | false;
}

/** Per-operation schemas (explicit object form only). Path parameters stay outside schemas. */
export interface OperationSchema {
  /** Validates the request body before any transformation, serialization or dispatch (async allowed). */
  body?: StandardSchemaV1;
  /** Validates caller query values before defaults and pagination are composed (must be synchronous). */
  /** `"infer"`: only entity fields are accepted as filters. Checked by TypeScript, not at runtime. */
  query?: StandardSchemaV1 | "infer";
  /**
   * Validates each row of a paginated operation (or each item of a `bulk` one) and types it. It runs
   * instead of the resource entity schema and before `response`.
   */
  item?: StandardSchemaV1;
  /** Validates the normalized response payload (async allowed); its output is the result type. */
  response?: StandardSchemaV1;
  /**
   * Validates a non-success HTTP body. One validator applies to every non-2xx status; a status map
   * (`ErrorSchemaMap`) applies one validator per status and is merged key by key over the resource's.
   * `false` turns off the inherited resource error schema. A failure here is an error-phase schema
   * error, not a successful result and not a request `ValidationError`.
   */
  error?: StandardSchemaV1 | ErrorSchemaMap | false;
  /** `false` skips the resource entity schema for this operation. */
  entity?: false;
}

/** Resource-level schemas. `body` and `query` are rejected here: they differ per operation. */
export interface ResourceSchema {
  /** One record. It validates every record the builtins return and types them. */
  entity?: StandardSchemaV1;
  /** The older name of `entity`, with the same meaning. Edition "next" warns about it. */
  response?: StandardSchemaV1;
  /**
   * What a new record looks like. It validates the body of `create` and each item of `createMany`,
   * unless the operation has its own `schema.body`, and types `update` / `patch` as its partial.
   */
  input?: StandardSchemaV1;
  /** Merged over the root's. `false` turns the inherited one off. */
  error?: StandardSchemaV1 | ErrorSchemaMap | false;
}
