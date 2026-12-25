import { ConfigError, ResponseShapeError, ValidationError } from "../errors/index.js";
import { extractPathParamNames, joinPath } from "../http/path.js";
import type { BuiltinIntent, MockStore } from "../mock/index.js";
import { requireCapability, type Capabilities } from "../plugins/capabilities.js";
import { DEFAULT_MULTIPART, type MultipartRuntime } from "../http/multipart.js";
import { warnOnce } from "../diagnostics.js";
import { BUILTIN_CONVENTIONS, expandOperations, isBuiltinName } from "../operation/index.js";
import type { BuiltinConventionName, OperationInput } from "../operation/index.js";
import {
  resolveRetryConfig,
  runOperation,
  type CallInput,
  type ClientRuntime,
  type PreparedOperation,
  type ResourceRuntime,
} from "../request/index.js";
import { convertKey } from "../transform/keys.js";
import {
  inheritErrorSchemas,
  isEmptyResponse,
  isStandardSchema,
  prepareQuery,
  type EntitySchemaMode,
  type ErrorSchemaTable,
  type PreparedSchemas,
} from "../schema/index.js";
import {
  finalizeBatch,
  finalizeLookup,
  normalizeCount,
  prepareBatchIds,
} from "../operation/results.js";
import { READ_ONLY_RETRY_METHODS, resolveTimeout } from "../request/retry.js";
import { controlQueryKeys } from "./pagination-request.js";
import type { HttpMethod, QueryParams } from "../types/http.js";
import { resolveResponseAccept, type ResolvedFieldRules } from "../validation/rules.js";
import type { OperationFn, OperationFnContext, OperationFnRequestInit } from "../types/builtins.js";
import {
  describeFunctionOperation,
  describeOperation,
  describeResource,
  type OperationDescription,
  type ResourceDescription,
} from "./describe.js";
import {
  assertJsonStages,
  isBuiltinOperation,
  operationKind,
  operationMethod,
  parseUnwrapPath,
  validateMethodKind,
} from "./validate.js";
import type {
  BulkOptions,
  BulkResult,
  FileFieldOptions,
  FileLimits,
  MultipartOptions,
  OperationDefinition,
  OperationRunDefinition,
  OperationSelection,
  ResourcePagination,
} from "../types/definition.js";
import {
  canonicalResponseOrder,
  inspectLayer,
  resolveScopeSettings,
  type LayerInput,
  type ResolvedSerialization,
  type SettingsInspection,
} from "./settings.js";
import { buildPagination, readPath, resolveOperationPagination } from "./pagination.js";
import {
  OPERATION_METADATA,
  registerIdempotencyGenerators,
  registerQueryPreparers,
  type OperationMetadata,
} from "./metadata.js";
import type { HeadersSource } from "../types/http.js";
import type { RetryOption } from "../types/retry.js";
import type { ApiResponse, GetManyOptions, RequestOptions } from "../types/transport.js";
import { randomUUID } from "../utils/uuid.js";
import { applyResourceSliceToListResult, type ResourceSlice } from "../utils/slice.js";
import { isRecord } from "../utils/object.js";

type Fn = (...args: unknown[]) => Promise<unknown>;

const BODY_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Most specific defined value wins; `false` retry at a lower level disables inherited retry. */
function pick<T>(...values: Array<T | undefined>): T | undefined {
  for (let i = values.length - 1; i >= 0; i--) if (values[i] !== undefined) return values[i];
  return undefined;
}

/** Merge collection → API → resource → operation layers once, at construction. */
function prepareLayers(
  where: string,
  layers: Array<LayerInput | undefined>,
  defaultRetryMethods?: HttpMethod[],
) {
  const present = layers.filter((l): l is LayerInput => l !== undefined);
  const retry = pick<RetryOption>(...present.map((l) => l.retry));
  // A target pair sets the query and body rules on their own; a missing one keeps the inherited rule.
  const requestRule = (target: "query" | "body") => {
    const rule = pick(
      ...present.map(({ transforms }) => {
        const request = transforms?.request;
        return request && !("keys" in request) ? request[target] : request;
      }),
    );
    return rule === false ? undefined : rule;
  };
  const hook = <K extends "unwrap" | "parse" | "validate">(key: K) =>
    pick(...present.map((l) => (l.response === false ? false : l.response?.[key])));
  const envelope = pick(...present.map((l) => l.request?.envelope));
  const credentials = pick(...present.map((l) => l.credentials));
  const rawResTransform = pick(...present.map((l) => l.transforms?.response));
  const rawUnwrap = hook("unwrap");
  const rawParse = hook("parse");
  const rawValidate = hook("validate");
  const strict = pick(...present.map((l) => l.strict));
  const auth =
    pick(...present.map((l) => l.auth)) === false
      ? undefined
      : pick(...present.map((l) => l.authHooks));
  const maxResponseSize = pick(...present.map((l) => l.maxResponseSize));
  const responseAccept = pick(...present.map((l) => l.responseAccept));
  return {
    headers: present.map((l) => l.headers).filter((h): h is HeadersSource => h !== undefined),
    timeout: resolveTimeout(pick(...present.map((l) => l.timeout)), `${where}.timeout`),
    retry: resolveRetryConfig(retry, `${where}.retry`, defaultRetryMethods),
    onRequest: present.flatMap((layer) => layer.middleware?.onRequest ?? []),
    onAttempt: [
      ...(auth ? [auth.onAttempt] : []),
      ...present.flatMap((layer) => layer.middleware?.onAttempt ?? []),
    ],
    onAttemptResponse: [
      ...(auth?.onAttemptResponse ? [auth.onAttemptResponse] : []),
      ...present.flatMap((layer) => layer.middleware?.onAttemptResponse ?? []),
    ],
    onResponse: present.flatMap((layer) => layer.middleware?.onResponse ?? []),
    onError: present.flatMap((layer) => layer.middleware?.onError ?? []),
    requestTransform: requestRule("body"),
    queryTransform: requestRule("query"),
    ...(envelope ? { envelope: parseUnwrapPath(envelope) ?? undefined } : {}),
    ...(credentials ? { credentials } : {}),
    responseTransform: rawResTransform === false ? undefined : rawResTransform,
    responseUnwrap: rawUnwrap === false ? undefined : rawUnwrap,
    responseParse: rawParse === false ? undefined : rawParse,
    responseValidate: rawValidate === false ? undefined : rawValidate,
    responseOrder: canonicalResponseOrder(pick(...present.map((l) => l.responseOrder))),
    strict: strict === true,
    ...(maxResponseSize === false ? { unlimited: true } : {}),
    maxResponseSize: maxResponseSize === false ? undefined : maxResponseSize,
    responseAccept: responseAccept === false ? undefined : resolveResponseAccept(responseAccept),
  };
}

/** Public file-field names → wire names (request key transform), with optional verbatim aliases. */
function stripUndefined<T extends object>(value: T | undefined): Partial<T> {
  return Object.fromEntries(
    Object.entries(value ?? {}).filter(([, v]) => v !== undefined),
  ) as Partial<T>;
}

function prepareFiles(
  capabilities: Capabilities,
  def: Record<string, unknown>,
  declared: OperationDefinition | undefined,
  requestKeys: import("../transform/keys.js").KeyCase | undefined,
  where?: string,
): Pick<
  PreparedOperation,
  "dataFormat" | "multipart" | "fileFields" | "fileRules" | "redirectOrigins"
> {
  const wire = (field: string) => (requestKeys ? convertKey(field, requestKeys) : field);
  const config = def.fileFields as readonly string[] | Record<string, FileFieldOptions> | undefined;
  const fields = config === undefined ? [] : Array.isArray(config) ? config : Object.keys(config);
  const aliases = new Map<string, string>();
  if (config !== undefined && !Array.isArray(config)) {
    for (const [field, options] of Object.entries(config as Record<string, FileFieldOptions>)) {
      if (options?.name !== undefined) aliases.set(wire(field), options.name);
    }
  }
  const layers = [def.multipart, declared?.multipart] as Array<MultipartOptions | undefined>;
  const merged = { ...layers[0], ...layers[1] };
  const multipart: MultipartRuntime = {
    options: {
      nulls: merged.nulls ?? DEFAULT_MULTIPART.options.nulls,
      arrays: merged.arrays ?? DEFAULT_MULTIPART.options.arrays,
    },
    aliases,
    jsonFields: new Set((merged.jsonFields ?? []).map(wire)),
  };
  // Opt-in file rules: `undefined` unless something is configured, so unconfigured calls pay nothing.
  const resourceConfig = (config !== undefined && !Array.isArray(config) ? config : {}) as Record<
    string,
    FileFieldOptions
  >;
  const overrides = declared?.fileFields ?? {};
  for (const field of Object.keys(overrides)) {
    if (!(field in resourceConfig) && !fields.includes(field)) {
      throw new ConfigError(
        `${where ?? "operation"}.fileFields.${field}: "${field}" is not declared in the resource's fileFields.`,
      );
    }
  }
  const resolved = new Map<string, ResolvedFieldRules>();
  const partNames = new Map<string, string>();
  for (const field of fields) {
    const wireName = wire(field);
    partNames.set(wireName, wireName);
    const alias = aliases.get(wireName);
    if (alias !== undefined) partNames.set(alias, wireName);
    const rules = capabilities.transfers?.resolveFieldRules(wireName, [
      resourceConfig[field],
      overrides[field],
    ]);
    if (rules) resolved.set(wireName, rules);
  }
  const limits = {
    ...(def.fileLimits as FileLimits | undefined),
    ...stripUndefined(declared?.fileLimits),
  };
  const hasLimits = Object.values(limits).some((v) => v !== undefined);
  return {
    dataFormat: declared?.dataFormat,
    multipart,
    fileFields: fields.length > 0 ? fields.map(wire) : undefined,
    fileRules: resolved.size > 0 || hasLimits ? { fields: resolved, partNames, limits } : undefined,
    redirectOrigins: declared?.redirectOrigins,
  };
}

function toArray(result: unknown, response: ApiResponse<unknown>): unknown[] {
  if (Array.isArray(result)) return result;
  throw new ResponseShapeError(
    `${response.request.resource}.${response.request.operation}: expected an array response.`,
    { status: response.status, data: response.data, response },
  );
}

const ENTITY_SCHEMA_MODE: Partial<Record<string, EntitySchemaMode>> = {
  getById: "entity",
  create: "entity",
  update: "entity",
  patch: "entity",
  getBy: "nullable",
  findFirst: "nullable",
  getAll: "list",
  getMany: "list",
  createMany: "list",
};

export interface ResourceBuildInput {
  name: string;
  definition: Record<string, unknown> & { path: string };
  baseLayers: LayerInput[];
  rootError?: ErrorSchemaTable;
  serialization: ResolvedSerialization;
}

/**
 * Build one resource client: operation selection, defaults, layers, and request strategies are
 * resolved here exactly once; the returned functions only bind call arguments.
 */
export function createResourceClient(
  client: ClientRuntime,
  input: ResourceBuildInput,
): {
  client: Record<string, Fn>;
  store: MockStore | undefined;
  inspection: SettingsInspection;
  description: ResourceDescription;
} {
  const { name, definition: def, baseLayers, serialization } = input;
  const resourcePath = def.path;
  const resourceLayer = resolveScopeSettings(`resources.${name}`, def, "resource").layer;
  const resourceSchema = isRecord(def.schema) ? def.schema : undefined;
  const entitySchema = resourceSchema?.entity ?? resourceSchema?.response;
  const resourceEntity = isStandardSchema(entitySchema) ? entitySchema : undefined;
  if (client.next && resourceSchema?.response !== undefined)
    warnOnce(
      `schema-response:${name}`,
      `resources.${name}.schema.response is named schema.entity in edition "next".`,
    );
  const resourceInput = isStandardSchema(resourceSchema?.input) ? resourceSchema.input : undefined;
  const resourceError = inheritErrorSchemas(input.rootError, resourceSchema?.error);
  const listLayer = def.list ? { response: def.list as LayerInput["response"] } : undefined;
  const runtime: ResourceRuntime = {
    name,
    path: resourcePath,
  };
  const resourcePagination = def.paginationConfig as ResourcePagination | undefined;
  const sharedPagination = buildPagination(
    name,
    resourcePagination,
    undefined,
    client.capabilities.presets,
  );
  if (sharedPagination) runtime.pagination = sharedPagination;
  const resourceEffective = prepareLayers(name, [...baseLayers, resourceLayer]);
  if (def.mock !== undefined) {
    const engine = requireCapability(client.capabilities, "mock", `resources.${name}.mock`);
    const files = (client.files ??= new engine.MockFileStorage());
    const source = engine.normalizeMockSource(name, def.mock, def.idKey as string | undefined);
    runtime.mock = { source, store: new engine.MockStore(source), files };
    const seedFiles = prepareFiles(
      client.capabilities,
      def,
      undefined,
      resourceEffective.requestTransform?.keys,
    );
    engine.attachMockFiles(
      runtime.mock.store,
      source,
      files,
      name,
      seedFiles.fileFields ?? [],
      seedFiles.fileRules,
    );
  }
  const slice = def.slice as ResourceSlice | undefined;
  const resourceParamNames = extractPathParamNames(resourcePath);

  const operations = expandOperations(
    def.operations as Record<string, OperationInput> | OperationSelection | undefined,
  );

  const out: Record<string, Fn> = {};
  const described: Record<string, OperationDescription> = {};
  const metadata: Record<string, OperationMetadata> = {};
  const generators: Record<string, () => string> = {};
  const queryPreparers: Record<string, (query: unknown) => unknown> = {};
  for (const [opName, definition] of Object.entries(operations)) {
    const where = `resources.${name}.operations.${opName}`;
    const convention = isBuiltinOperation(opName, definition, client.next)
      ? BUILTIN_CONVENTIONS[opName]
      : undefined;
    const fn =
      typeof definition === "function"
        ? definition
        : isRunDefinition(definition)
          ? definition.run
          : undefined;
    if (fn) {
      out[opName] = functionOperation(
        client,
        runtime,
        opName,
        fn,
        convention?.access ?? (definition as OperationRunDefinition).kind!,
        prepareLayers(where, [...baseLayers, resourceLayer]),
        def,
        resourceError,
        typeof definition === "object"
          ? (definition as OperationRunDefinition).presigned
          : undefined,
        typeof definition === "object" && (definition as OperationRunDefinition).readOnly === true,
      );
      described[opName] = describeFunctionOperation(
        opName,
        convention !== undefined,
        convention?.access ?? (definition as OperationRunDefinition).kind!,
      );
      metadata[opName] = Object.freeze({
        kind: convention?.access ?? (definition as OperationRunDefinition).kind!,
        builtin: convention !== undefined,
        implementation: "function",
        optionsIndex: null,
        idempotency: false,
      });
      continue;
    }
    const declared = definition as OperationDefinition;
    if (
      convention?.path.includes("/:id") &&
      declared.path !== undefined &&
      extractPathParamNames(declared.path).length === 0
    ) {
      warnOnce(
        `builtin-name:${name}.${opName}`,
        `${name}.${opName} keeps the builtin call shape (id, body, options?), but its path has no parameter for the id. Set signature: "declared" or rename the operation.`,
      );
    }
    const method = operationMethod(opName, declared as Record<string, unknown>);
    const relativePath = declared.path ?? convention?.path ?? "";
    const hasBody =
      declared.hasBody ??
      (convention && "hasBody" in convention ? convention.hasBody : undefined) ??
      (convention && "strategy" in convention
        ? false
        : BODY_METHODS.has(method) && !(client.next && method === "DELETE"));
    const op: PreparedOperation = {
      name: opName,
      method,
      path: joinPath(resourcePath, relativePath, declared.join === "append"),
      relativePath,
      hasBody,
      pagination: resolveOperationPagination(
        name,
        resourcePagination,
        opName,
        declared.pagination,
        convention !== undefined,
        client.capabilities.presets ?? {},
      ),
      ...prepareLayers(
        where,
        [
          ...baseLayers,
          resourceLayer,
          convention && COLLECTION_READS.has(opName) ? listLayer : undefined,
          declared,
        ],
        declared.transfer !== undefined ? READ_ONLY_RETRY_METHODS : undefined,
      ),
    };
    if (declared.schema !== undefined) {
      op.schema = prepareSchemas(where, declared, op, hasBody);
      op.emptyResponse = isEmptyResponse(declared.schema.response);
    }
    Object.assign(
      op,
      prepareFiles(client.capabilities, def, declared, op.requestTransform?.keys, where),
    );
    if (declared.transfer !== undefined) {
      op.transfer = declared.transfer;
      if (typeof declared.transfer.source === "string") {
        const fields = def.fileFields;
        if (
          !(Array.isArray(fields)
            ? fields.includes(declared.transfer.source)
            : fields &&
              typeof fields === "object" &&
              Object.hasOwn(fields, declared.transfer.source))
        )
          throw new ConfigError("Transfer source must name a declared file field.");
      }
      op.transferLayers = prepareLayers(
        where,
        // The steps take their options from the resource; only "send no token" follows the operation.
        [...baseLayers, resourceLayer, declared.auth === false ? { auth: false } : undefined],
        READ_ONLY_RETRY_METHODS,
      );
    }
    if (declared.safeToRetry !== undefined) op.safeToRetry = declared.safeToRetry;
    if (declared.safeToReplay !== undefined) op.safeToReplay = declared.safeToReplay;
    if (declared.presigned !== undefined) op.presigned = declared.presigned;
    if (declared.responseType !== undefined) op.responseType = declared.responseType;
    const entityMode = convention ? ENTITY_SCHEMA_MODE[opName] : undefined;
    const optedOut = declared.schema?.entity === false;
    const explicitResult = isStandardSchema(declared.schema?.response);
    if (declared.schema?.item) {
      if (!op.pagination && !declared.bulk)
        throw new ConfigError(
          `${where}.schema.item validates the rows of a paginated or bulk operation. Use schema.response for any other result.`,
        );
      op.entitySchema = declared.schema.item;
      op.entityMode = declared.bulk ? "bulk" : "list";
    } else if (resourceEntity && entityMode && !optedOut && !explicitResult && !declared.bulk) {
      op.entitySchema = resourceEntity;
      op.entityMode = entityMode;
    }
    op.selectable =
      convention?.access === "read" &&
      entityMode !== undefined &&
      !explicitResult &&
      !declared.bulk;
    if (resourceInput && !declared.schema?.body && hasBody && convention) {
      if (opName === "create" || opName === "createMany") {
        op.inputSchema = resourceInput;
        op.inputMode = opName === "create" ? "entity" : "list";
      }
    }
    // The error body is decoded for JSON responses only, so the schema applies to those (F-024).
    if (op.responseType === undefined || op.responseType === "json" || op.responseType === "auto") {
      const errorSchema = inheritErrorSchemas(resourceError, declared.schema?.error);
      if (errorSchema) op.errorSchema = errorSchema;
    }
    if (declared.notModified) op.notModified = true;
    assertJsonStages(
      where,
      op.responseType ?? "json",
      op.pagination !== undefined,
      op.responseOrder !== undefined,
    );
    if (declared.onTransfer !== undefined) op.onTransfer = declared.onTransfer;
    if (declared.mock !== undefined) {
      op.mockHandler = declared.mock as PreparedOperation["mockHandler"];
    }
    if (declared.idempotency !== undefined && declared.idempotency !== false) {
      const config = declared.idempotency === true ? {} : declared.idempotency;
      op.idempotency = {
        header: config.header ?? "Idempotency-Key",
        generate: config.generate ?? defaultIdempotencyKey,
      };
      generators[opName] = op.idempotency.generate;
    }
    if (convention && "strategy" in convention && hasBody) {
      throw new ConfigError(
        `${where}: hasBody is unsupported on ${opName} (it has no body mapping).`,
      );
    }
    const kind = operationKind(method, declared.readOnly);
    described[opName] = describeOperation(
      op,
      convention !== undefined,
      kind,
      declared.bulk,
      client.querySerializer !== undefined ||
        client.query?.booleans === "number" ||
        (client.query?.nulls ?? "omit") !== "omit" ||
        client.query?.emptyArrays === "empty",
    );
    metadata[opName] = Object.freeze({
      kind,
      builtin: convention !== undefined,
      implementation: "request",
      optionsIndex: optionsIndexOf(convention ? opName : "", op),
      idempotency: op.idempotency !== undefined,
    });
    if (op.schema?.query) {
      const schema = op.schema.query;
      const site = { resource: name, operation: opName, phase: "query" } as const;
      const controls = op.pagination ? controlQueryKeys(op.pagination) : undefined;
      queryPreparers[opName] = (query) =>
        prepareQuery(schema, query as QueryParams | undefined, site, controls);
    }
    const run = (call: CallInput) => runOperation(client, runtime, op, call);
    out[opName] = convention
      ? builtinOperation(opName as BuiltinConventionName, op, run, {
          resourceParamNames,
          slice,
          idKey: (def.idKey as string | undefined) ?? runtime.mock?.source.idKey ?? "id",
          paginated: op.pagination !== undefined,
          falseOn: declared.falseOn,
          verify: client.next && declared.verify !== false,
          bulk: declared.bulk,
        })
      : declarativeOperation(op, run, declared.bulk);
  }

  Object.defineProperty(out, OPERATION_METADATA, { value: Object.freeze(metadata) });
  // Identity for integrations (the query-key collision warning). A registered symbol, so it is
  // found across duplicated bundles; it is not a public export.
  Object.defineProperty(out, Symbol.for("apixa.resource"), {
    value: Object.freeze({
      name,
      path: resourcePath,
      base: client.base.origin ? `${client.base.origin}${client.base.path}` : client.base.raw,
      // edition "next": the resource is part of every generated query key (F-054), and the hooks own
      // the retries (F-055).
      ...(client.next
        ? { key: `${client.name === undefined ? "" : `${client.name}.`}${name}:${resourcePath}` }
        : {}),
    }),
  });
  if (Object.keys(generators).length > 0)
    registerIdempotencyGenerators(out, Object.freeze(generators));
  if (Object.keys(queryPreparers).length > 0)
    registerQueryPreparers(out, Object.freeze(queryPreparers));
  return {
    client: out,
    store: runtime.mock?.store,
    inspection: inspectLayer(resourceEffective, serialization),
    description: describeResource({
      name,
      path: resourcePath,
      idKey: (def.idKey as string | undefined) ?? runtime.mock?.source.idKey ?? "id",
      mocked: runtime.mock !== undefined,
      entity: resourceEntity,
      error: resourceError,
      fileFields: fileFieldNames(def.fileFields),
      operations: described,
    }),
  };
}

function fileFieldNames(fields: unknown): readonly string[] {
  if (Array.isArray(fields))
    return fields.filter((field): field is string => typeof field === "string");
  return isRecord(fields) ? Object.keys(fields) : [];
}

/**
 * Resolve an operation's `schema` against its effective configuration. A body schema is rejected
 * when the operation sends no body. `response.parse` and `schema.response` compose: parse runs
 * first, and the schema validates the value returned after `onResponse`.
 */
function prepareSchemas(
  where: string,
  declared: OperationDefinition,
  op: PreparedOperation,
  hasBody: boolean,
): PreparedSchemas {
  const schema = declared.schema!;
  if (schema.body && !hasBody) {
    throw new ConfigError(
      `${where}.schema.body: this operation sends no request body (hasBody is false), so a body schema would never run.`,
    );
  }
  const out: PreparedSchemas = {};
  if (schema.body) out.body = schema.body;
  if (schema.query && schema.query !== "infer") out.query = schema.query;
  if (isStandardSchema(schema.response)) out.response = schema.response;
  return out;
}

const defaultIdempotencyKey = () => randomUUID();

function isRunDefinition(value: unknown): value is OperationRunDefinition {
  return isRecord(value) && typeof value.run === "function";
}

/** Trailing `RequestOptions` slot index for every request-backed operation. */
function optionsIndexOf(name: string, op: PreparedOperation): number {
  if (!isBuiltinName(name)) return op.hasBody ? 1 : 0;
  if (name === "getBy" || ((name === "update" || name === "patch") && op.hasBody)) return 2;
  if (
    name === "getAll" ||
    name === "findFirst" ||
    name === "count" ||
    name === "create" ||
    name === "createMany" ||
    name === "deleteMany"
  ) {
    return op.hasBody ? 1 : 0;
  }
  return 1; // getById, delete, update, patch, exists, getMany
}

interface BuiltinContext {
  resourceParamNames: string[];
  slice?: ResourceSlice;
  idKey: string;
  /** This operation resolves pagination, so live results map to the page contract. */
  paginated?: boolean;
  /** Statuses `exists` reads as `false`. */
  falseOn?: readonly number[];
  /** `getBy` and `findFirst` reject a row that does not match what was asked for. */
  verify?: boolean;
  bulk?: BulkOptions;
}

/** Builtins that read a collection response: the resource's `list` hooks apply to them (F-012). */
const COLLECTION_READS = new Set(["getAll", "getMany", "findFirst", "getBy"]);

/** One item per row of a bulk response. The mock engine has no statuses: it returns the records. */
function bulkCall(config: BulkOptions, args: unknown[]): Partial<CallInput> {
  const ok = (status: unknown) =>
    config.okStatuses
      ? config.okStatuses.some((expected) => String(expected) === String(status))
      : Number(status) >= 200 && Number(status) < 300;
  const fail = (what: string, response: ApiResponse<unknown>): never => {
    throw new ResponseShapeError(
      `${response.request.resource}.${response.request.operation}: ${what}`,
      { status: response.status, data: response.data, response },
    );
  };
  return {
    fromHttp: (data, _status, response): BulkResult => {
      const rows = config.itemsPath ? readPath(data, config.itemsPath).value : data;
      if (!Array.isArray(rows))
        return fail(`expected an array at bulk.itemsPath "${config.itemsPath ?? ""}".`, response);
      const items = rows.map((item: unknown, index) => {
        const { value } = readPath(item, config.statusPath ?? "status");
        if (typeof value !== "number" && typeof value !== "string")
          return fail(`bulk item ${index} has no status at bulk.statusPath.`, response);
        return { index, ok: ok(value), status: value, item };
      });
      return { ok: items.every((item) => item.ok), items };
    },
    shape: (data) => {
      const rows = Array.isArray(data)
        ? data
        : data === undefined || data === null
          ? args[0]
          : data;
      if (!Array.isArray(rows)) return data;
      return {
        ok: true,
        items: rows.map((item, index) => ({ index, ok: true, status: 200, item })),
      };
    },
    checkResult: (data, _status, response) => {
      if (!isRecord(data) || !Array.isArray(data.items)) fail("expected a bulk result.", response);
    },
  };
}

function expectPaginatedRecord(data: unknown, response: ApiResponse<unknown>) {
  if (isRecord(data)) return data;
  throw new ResponseShapeError(
    `${response.request.resource}.${response.request.operation}: expected a paginated object response.`,
    { status: response.status, data: response.data, response },
  );
}

/** A declarative custom operation: body first when needed, then one options object. */
function declarativeOperation(
  op: PreparedOperation,
  run: (call: CallInput) => Promise<unknown>,
  bulk?: BulkOptions,
): Fn {
  const paginated = op.pagination !== undefined;
  return (...args) => {
    const options = args[op.hasBody ? 1 : 0] as RequestOptions | undefined;
    return run({
      params: options?.params,
      body: op.hasBody ? args[0] : undefined,
      options,
      ...(bulk ? bulkCall(bulk, args) : {}),
      ...(paginated
        ? {
            paginated: true,
            fromHttp: (data, _status, response) => expectPaginatedRecord(data, response),
          }
        : {}),
    });
  };
}

/** `getBy("/path/:x", value)`: a path where the field name belongs (F-020). */
const CALL_SITE_TEMPLATE = /^\/|\/:/;

/**
 * Every builtin builds its own request (HTTP) and its own store intent (mock). None calls
 * another public operation, so disabling or overriding one never changes another.
 */
function builtinOperation(
  name: BuiltinConventionName,
  op: PreparedOperation,
  run: (call: CallInput) => Promise<unknown>,
  ctx: BuiltinContext,
): Fn {
  // Mocks already supply logical results; validate those without repeating HTTP shaping.
  const execute = run;
  run = (call) =>
    execute({
      ...call,
      checkResult:
        call.checkResult ??
        ((data, status, response) => {
          if (name === "getAll" || name === "getMany" || name === "createMany") {
            toArray(data, response);
            return;
          }
          if (name === "delete" || name === "deleteMany") return;
          const valid =
            name === "exists"
              ? typeof data === "boolean"
              : name === "count"
                ? typeof data === "number" && Number.isSafeInteger(data) && data >= 0
                : isRecord(data) || (data === null && (name === "getBy" || name === "findFirst"));
          if (!valid)
            throw new ResponseShapeError(
              `${response.request.resource}.${name}: invalid final ${name} response.`,
              { status, data: response.data, response },
            );
        }),
    });
  const paramNames = extractPathParamNames(op.path);
  const idParam = paramNames.find((p) => !ctx.resourceParamNames.includes(p));
  const keyName = (field: string) =>
    op.queryTransform ? convertKey(field, op.queryTransform.keys) : field;

  switch (name) {
    case "exists": {
      const falseOn = ctx.falseOn ?? [404];
      return (id, input) => {
        const options = input as RequestOptions | undefined;
        const params = options?.params;
        return run({
          params: { ...params, ...(idParam ? { [idParam]: id as string | number } : {}) },
          query: options?.query,
          ...(idParam ? {} : { queryExtra: { [ctx.idKey]: id as string | number } }),
          options,
          emptyOn: falseOn,
          fromHttp: (_data, status) => !falseOn.includes(status),
          intent: () => ({ op: "exists", id }),
        });
      };
    }
    case "getMany":
      return async (inputIds, input) => {
        const options = input as GetManyOptions | undefined;
        const ids = prepareBatchIds(inputIds);
        if (ids.length === 0)
          return options?.full
            ? { data: [], skipped: true, reason: "empty-ids", status: null, headers: null }
            : [];
        const finalIdKey = op.responseTransform
          ? convertKey(ctx.idKey, op.responseTransform.keys)
          : ctx.idKey;
        const result = await run({
          params: options?.params,
          query: options?.query,
          queryExtra: { [ctx.idKey]: ids },
          options,
          paginated: ctx.paginated,
          fromHttp: (data, _status, response) =>
            ctx.paginated ? expectPaginatedRecord(data, response) : toArray(data, response),
          finalize: (data, _status, response) => {
            if (ctx.paginated && isRecord(data))
              return {
                ...data,
                data: finalizeBatch(data.data, ids, finalIdKey, options?.sortBy, response, true),
              };
            return finalizeBatch(data, ids, finalIdKey, options?.sortBy, response, false);
          },
          intent: (wire) => ({ op: "getMany", ids, query: wire.query }),
        });
        return options?.full ? { ...(result as ApiResponse<unknown>), skipped: false } : result;
      };
    case "findFirst":
      return (input) => {
        const options = input as RequestOptions | undefined;
        return run({
          params: options?.params,
          query: options?.query,
          options,
          fromHttp: (data, _status, response) => toArray(data, response)[0] ?? null,
          ...(ctx.verify ? { finalize: finalizeLookup(options?.query, keyName) } : {}),
          intent: (wire) => ({ op: "findFirst", query: wire.query }),
        });
      };
    case "getBy":
      return (fieldOrName, value, input) => {
        const options = input as RequestOptions | undefined;
        const field = String(fieldOrName);
        if (CALL_SITE_TEMPLATE.test(field)) {
          return Promise.reject(
            new ConfigError(
              `${op.name}: the first argument is a field name, not a path (got ${JSON.stringify(field)}). Set the path in the definition: operations: { getBy: { path: "/by/:field/:value" } }.`,
            ),
          );
        }
        const wireField = keyName(field);
        const encoded = encodeURIComponent(String(value));
        const hasTemplate = /:field\b|:value\b/.test(op.path);
        const path = hasTemplate
          ? op.path
              .replace(/:field\b/g, encodeURIComponent(wireField))
              .replace(/:value\b/g, encoded)
          : undefined;
        return run({
          params: options?.params,
          ...(path !== undefined ? { path } : {}),
          query: options?.query,
          ...(hasTemplate ? {} : { queryExtra: { [wireField]: value as string | number } }),
          options,
          ...(ctx.verify ? { finalize: finalizeLookup({ [field]: value }, keyName) } : {}),
          emptyOn: [404],
          fromHttp: (data, status, response) => {
            if (status === 404 || data === null || data === undefined) return null;
            if (Array.isArray(data)) return data[0] ?? null;
            if (isRecord(data)) return data;
            throw new ResponseShapeError(
              `${response.request.resource}.${response.request.operation}: expected an object or array response.`,
              { status: response.status, data: response.data, response },
            );
          },
          intent: () => ({ op: "getBy", field: wireField, value }),
        });
      };
    default:
      break;
  }

  return (...args) => {
    const isIdentity =
      name === "getById" || name === "delete" || name === "update" || name === "patch";
    let params: RequestOptions["params"];
    let body: unknown;
    let options: RequestOptions | undefined;
    if (isIdentity) {
      const writeBody = (name === "update" || name === "patch") && op.hasBody;
      options = args[writeBody ? 2 : 1] as RequestOptions | undefined;
      body = writeBody ? args[1] : undefined;
      if (writeBody && body === undefined)
        return Promise.reject(new ValidationError(`${name}: a positional body is required.`));
      params = {
        ...options?.params,
        ...(idParam ? { [idParam]: args[0] as string | number } : {}),
      };
    } else {
      body = op.hasBody ? args[0] : undefined;
      options = args[op.hasBody ? 1 : 0] as RequestOptions | undefined;
      params = options?.params;
    }
    const id = idParam ? params?.[idParam] : undefined;
    const call: CallInput = { params, body, options };
    call.intent = (wire): BuiltinIntent => {
      switch (name) {
        case "getAll":
        case "count":
          return { op: name, query: wire.query ?? (isRecord(wire.body) ? wire.body : undefined) };
        case "getById":
        case "delete":
          return { op: name, id };
        case "update":
        case "patch":
          return { op: name, id, body: wire.body };
        default:
          return { op: name, body: wire.body };
      }
    };
    if (name === "getAll") {
      if (ctx.paginated) {
        call.paginated = true;
        call.fromHttp = (data, _status, response) => {
          if (isRecord(data)) return data;
          throw new ResponseShapeError(
            `${response.request.resource}.${response.request.operation}: expected a paginated object response.`,
            { status: response.status, data: response.data, response },
          );
        };
      } else {
        call.fromHttp = (data, _status, response) => toArray(data, response);
      }
    } else if (name === "count") {
      call.fromHttp = (data, _status, response) => normalizeCount(data, response);
    } else if (name === "createMany") {
      call.bulk = true;
      call.fromHttp = (data, _status, response) => toArray(data, response);
    } else if (name === "getById" || name === "create" || name === "update" || name === "patch") {
      call.fromHttp = (data, status, response) => {
        if (isRecord(data)) return data;
        throw new ResponseShapeError(
          `${response.request.resource}.${response.request.operation}: expected an object response.`,
          { status: response.status, data: response.data, response },
        );
      };
    }
    if (name === "delete" || name === "deleteMany") call.shape = () => undefined;
    if (name === "getAll" && ctx.slice !== undefined) {
      const slice = ctx.slice;
      call.shape = (data: unknown) => applyResourceSliceToListResult(data, slice);
    }
    if (ctx.bulk) Object.assign(call, bulkCall(ctx.bulk, args));
    return run(call);
  };
}

/** Custom function operation: `ctx.request()` goes through the same lifecycle (and mock scope). */
function functionOperation(
  client: ClientRuntime,
  runtime: ResourceRuntime,
  opName: string,
  fn: OperationFn,
  kind: "read" | "write",
  layers: ReturnType<typeof prepareLayers>,
  def: Record<string, unknown>,
  resourceError: ErrorSchemaTable | undefined,
  presigned?: import("../types/advanced-transfer.js").PresignedPolicy,
  readOnly?: boolean,
): Fn {
  const base: PreparedOperation = {
    presigned,
    name: opName,
    method: "GET",
    path: runtime.path,
    relativePath: "",
    hasBody: false,
    ...layers,
    ...prepareFiles(client.capabilities, def, undefined, layers.requestTransform?.keys),
    ...(resourceError ? { errorSchema: resourceError } : {}),
  };
  const context = (ended?: AbortSignal): OperationFnContext => ({
    transfer: <T, F extends boolean = false>(
      config: import("../types/advanced-transfer.js").AdvancedTransferConfig<T>,
      body: unknown,
      options?: RequestOptions & { full?: F },
    ) => {
      if (kind !== "write")
        return Promise.reject(new ConfigError("Read operations cannot start an upload."));
      return runOperation(
        client,
        runtime,
        { ...base, transfer: config, hasBody: true, method: "POST" },
        { body, options, ended },
      ) as Promise<F extends true ? import("../types/transport.js").ApiResponse<T> : T>;
    },
    resource: runtime.name,
    operation: opName,
    request: <T>(init: OperationFnRequestInit = {}) => {
      const method = init.method ?? "GET";
      // A kind/method mismatch rejects like every other `ctx.request()` failure (and like
      // `ctx.transfer()` above), so `ctx.request(...).catch(...)` always sees it.
      try {
        validateMethodKind(
          `resources.${runtime.name}.operations.${opName}`,
          kind,
          method,
          readOnly,
        );
      } catch (error) {
        return Promise.reject(error);
      }
      const options: RequestOptions = {
        headers: init.headers,
        signal: init.signal,
        timeout: init.timeout,
        retry: init.retry,
        maxResponseSize: init.maxResponseSize,
        presigned: init.presigned,
        onTransfer: init.onTransfer,
        meta: init.meta,
        full: init.full,
      };
      return runOperation(client, runtime, base, {
        method,
        ...(init.presigned ? {} : { path: joinPath(runtime.path, init.path ?? "") }),
        relativePath: init.path ?? "",
        params: init.params,
        query: init.query,
        body: init.body,
        responseType: init.responseType,
        // Definition code, not a caller: it may set its own ceiling over an inherited one.
        maxResponseSize: init.maxResponseSize,
        redirectOrigins: init.redirectOrigins,
        dataFormat: init.dataFormat,
        hasBody: init.body !== undefined,
        routed: true,
        options,
        ended,
      }) as Promise<T>;
    },
  });
  const start =
    (ctx: OperationFnContext): Fn =>
    (...args) =>
      Promise.resolve().then(() => fn(ctx, ...args));
  // Core does not own these arguments, so the hooks tie the requests to a signal through a
  // registered symbol. Like `apixa.resource`, it is not a public export.
  return Object.defineProperty(start(context()), Symbol.for("apixa.bind"), {
    value: (ended: AbortSignal) => start(context(ended)),
  });
}
