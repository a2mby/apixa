import { ConfigError } from "../errors/index.js";
import { extractPathParamNames } from "../http/path.js";
import type { PreparedOperation } from "../request/index.js";
import type { ErrorSchemaTable } from "../schema/index.js";
import type { EntitySchemaMode } from "../schema/index.js";
import type { BulkOptions, QueryArrayFormat } from "../types/definition.js";
import type { HttpMethod } from "../types/http.js";
import type { StandardSchemaV1 } from "../types/standard-schema.js";
import type { ResponseType } from "../types/transport.js";

/** Error schemas of a resource or operation by key: an exact status, a range (`4XX`) or `default`. */
export type ErrorSchemaDescription = Readonly<Record<string, StandardSchemaV1 | false>>;

/**
 * Hazards between the wire and the typed result, reported as flags only. Core reshapes the body in
 * user code (`unwrap`, `parse`, `validate`, `query`) or renames keys (`requestKeys`, `responseKeys`), so a
 * description of the wire is not exact when a flag is set. The functions themselves are never carried.
 */
export interface WireHazards {
  readonly unwrap: boolean;
  readonly parse: boolean;
  readonly validate: boolean;
  readonly requestKeys: boolean;
  /** A `querySerializer`, or `query` options that write `null`, booleans or empty arrays another way. */
  readonly query: boolean;
  readonly responseKeys: boolean;
}

export interface OperationSchemas {
  readonly body?: StandardSchemaV1;
  readonly query?: StandardSchemaV1;
  /** An explicit `schema.response` of this operation. */
  readonly response?: StandardSchemaV1;
  /**
   * The resource entity schema Core applies to this builtin, and how: a single `entity`, a
   * `nullable` one or a `list` of them; or this operation's `schema.item`, as a paginated `list` or
   * the items of a `bulk` result. Absent when only an explicit `response` applies or the operation
   * opted out.
   */
  readonly entity?: { readonly schema: StandardSchemaV1; readonly mode: EntitySchemaMode };
  /** The resource `schema.input` that validates this body: one record, or a `list` of them. */
  readonly input?: { readonly schema: StandardSchemaV1; readonly mode: EntitySchemaMode };
  /** Resolved after root, resource and operation inheritance. Absent when none applies. */
  readonly error?: ErrorSchemaDescription;
}

/** An operation Core builds the request for: method, path and schemas are known. */
export interface DeclarativeOperationDescription {
  readonly source: "declarative";
  readonly name: string;
  /** `true` for the conventional operations (`getAll`, `create`, ...), `false` for a custom one. */
  readonly builtin: boolean;
  readonly kind: "read" | "write";
  readonly method: HttpMethod;
  /** The full path template, resource path included (`/users/:id`), or an absolute URL. */
  readonly path: string;
  /** The `:name` segments of `path`. Core treats every path parameter as a string. */
  readonly pathParams: readonly string[];
  readonly hasBody: boolean;
  /** How the body is read when it was declared; absent otherwise. */
  readonly responseType?: ResponseType;
  readonly schema: OperationSchemas;
  /** The pagination strategy name, when the operation paginates. */
  readonly pagination?: { readonly strategy: string };
  /** The header name, when idempotency is on. Never a generated key. */
  readonly idempotency?: { readonly header: string };
  /** Keys a JSON body is wrapped in on the wire, outermost first. */
  readonly envelope?: readonly string[];
  /** The response reports one status per item. */
  readonly bulk?: BulkOptions;
  /** `true` when the API, a resource or an operation declares `headers`. Never their names or values. */
  readonly headers?: true;
  /** `"multipart"` when the operation always sends a form. */
  readonly dataFormat?: "multipart";
  /** `true` when each call brings its own URL. */
  readonly presigned?: true;
  /** `true` for an advanced transfer, which sends several requests. */
  readonly transfer?: true;
  /** `safeToRetry` as the operation declares it. Absent when the method decides. */
  readonly safeToRetry?: boolean;
  readonly wire: WireHazards;
}

/**
 * A function operation (`{ kind, run }` or a bare function). Its requests are built in user code,
 * so nothing about its method, path or schemas is known. It is reported, never guessed.
 */
export interface FunctionOperationDescription {
  readonly source: "function";
  readonly name: string;
  readonly builtin: boolean;
  readonly kind: "read" | "write";
}

export type OperationDescription = DeclarativeOperationDescription | FunctionOperationDescription;

export interface ResourceDescription {
  readonly name: string;
  readonly path: string;
  readonly idKey: string;
  /** `true` when the resource runs on mock data. No mock data is carried. */
  readonly mocked: boolean;
  /** The resource entity schema (`schema.entity` of the resource), when declared. */
  readonly entity?: StandardSchemaV1;
  /** The resource-level error schemas, before an operation merges its own. */
  readonly error?: ErrorSchemaDescription;
  /** Names of the entity fields that hold files. */
  readonly fileFields: readonly string[];
  readonly operations: Readonly<Record<string, OperationDescription>>;
}

/**
 * What a client built by `defineApi()` or `defineApis()` declares, resolved: root, resource and
 * operation settings already inherited. Plain data plus opaque Standard Schema references (the very
 * objects the caller passed), so an exporter can call `~standard.jsonSchema` on them. It never
 * carries a transport, middleware, hook or key-transform function, header values, a token provider,
 * mock data or a secret. A resource typed only by a TypeScript type has no schema to describe.
 */
export interface ApiDescription {
  readonly version: 1;
  /** Origin and path of `baseURL`, without credentials, query or fragment. */
  readonly baseURL: string;
  /** Present when the client opted into `edition: "next"`. */
  readonly edition?: "next";
  /** `true` when `auth` adds a token. Never the token or its provider. */
  readonly auth?: true;
  readonly queryArrayFormat: QueryArrayFormat;
  readonly resources: Readonly<Record<string, ResourceDescription>>;
}

const DESCRIPTIONS = new WeakMap<object, () => ApiDescription>();

function errorDescription(table: ErrorSchemaTable | undefined): ErrorSchemaDescription | undefined {
  if (!table) return undefined;
  return Object.freeze(Object.fromEntries(table));
}

/** Describe a declarative operation from its resolved runtime form. */
export function describeOperation(
  op: PreparedOperation,
  builtin: boolean,
  kind: "read" | "write",
  bulk?: BulkOptions,
  customQuery = false,
): DeclarativeOperationDescription {
  const schema: { -readonly [K in keyof OperationSchemas]: OperationSchemas[K] } = {};
  if (op.schema?.body) schema.body = op.schema.body;
  if (op.schema?.query) schema.query = op.schema.query;
  if (op.schema?.response) schema.response = op.schema.response;
  if (op.entitySchema && op.entityMode) {
    schema.entity = Object.freeze({ schema: op.entitySchema, mode: op.entityMode });
  }
  if (op.inputSchema && op.inputMode) {
    schema.input = Object.freeze({ schema: op.inputSchema, mode: op.inputMode });
  }
  const error = errorDescription(op.errorSchema);
  if (error) schema.error = error;
  return Object.freeze({
    source: "declarative",
    name: op.name,
    builtin,
    kind,
    method: op.method,
    path: op.path,
    pathParams: Object.freeze(extractPathParamNames(op.path)),
    hasBody: op.hasBody,
    ...(op.responseType !== undefined ? { responseType: op.responseType } : {}),
    schema: Object.freeze(schema),
    ...(op.pagination ? { pagination: Object.freeze({ strategy: op.pagination.mode }) } : {}),
    ...(op.idempotency ? { idempotency: Object.freeze({ header: op.idempotency.header }) } : {}),
    ...(op.envelope && op.hasBody ? { envelope: Object.freeze([...op.envelope]) } : {}),
    ...(bulk ? { bulk: Object.freeze({ ...bulk }) } : {}),
    ...(op.dataFormat === "multipart" ? { dataFormat: op.dataFormat } : {}),
    ...(op.headers.length > 0 ? { headers: true as const } : {}),
    ...(op.presigned ? { presigned: true as const } : {}),
    ...(op.transfer ? { transfer: true as const } : {}),
    ...(op.safeToRetry !== undefined ? { safeToRetry: op.safeToRetry } : {}),
    wire: Object.freeze({
      unwrap: op.responseUnwrap !== undefined,
      parse: op.responseParse !== undefined,
      validate: op.responseValidate !== undefined,
      requestKeys: op.requestTransform !== undefined || op.queryTransform !== undefined,
      query: customQuery && op.schema?.query !== undefined,
      responseKeys: op.responseTransform !== undefined,
    }),
  });
}

export function describeFunctionOperation(
  name: string,
  builtin: boolean,
  kind: "read" | "write",
): FunctionOperationDescription {
  return Object.freeze({ source: "function", name, builtin, kind });
}

export function describeResource(input: {
  name: string;
  path: string;
  idKey: string;
  mocked: boolean;
  entity?: StandardSchemaV1;
  error?: ErrorSchemaTable;
  fileFields: readonly string[];
  operations: Record<string, OperationDescription>;
}): ResourceDescription {
  const error = errorDescription(input.error);
  return Object.freeze({
    name: input.name,
    path: input.path,
    idKey: input.idKey,
    mocked: input.mocked,
    ...(input.entity ? { entity: input.entity } : {}),
    ...(error ? { error } : {}),
    fileFields: Object.freeze([...input.fileFields]),
    operations: Object.freeze({ ...input.operations }),
  });
}

/** Register how to describe a built client. The description is built on first use and cached. */
export function rememberDescription(client: object, build: () => ApiDescription): void {
  let cached: ApiDescription | undefined;
  DESCRIPTIONS.set(client, () => (cached ??= build()));
}

/**
 * Describe a client built by `defineApi()` or `defineApis()` (each client of a collection is
 * described on its own). The result is frozen and the same object on every call. Describing
 * anything else is a `ConfigError`.
 */
export function describeApi(client: object): ApiDescription {
  const describe = DESCRIPTIONS.get(client);
  if (!describe) {
    throw new ConfigError("describeApi() expects a client created by defineApi() or defineApis().");
  }
  return describe();
}
