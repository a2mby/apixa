import { extractPathParamNames } from "../http/path.js";
import { resolveTimeout } from "../request/retry.js";
import { assertRedirectOrigins } from "../http/redirect-origins.js";
import { requireCapability, type Capabilities } from "../plugins/capabilities.js";
import { validatePresignedPolicy } from "../http/url.js";
import type { AdvancedTransferConfig, PresignedPolicy } from "../types/advanced-transfer.js";
import { ConfigError } from "../errors/index.js";
import { validateAuth } from "./auth.js";
import { checkPagination } from "./pagination.js";
import {
  BUILTIN_CONVENTIONS,
  isBuiltinName,
  type BuiltinConventionName,
} from "../operation/conventions.js";
import { resolveRetryConfig } from "../request/retry.js";
import { isResponseType, RESPONSE_TYPES } from "../transport/read-body.js";
import type { ResponseType } from "../types/transport.js";
import { isKeyCase, KEY_CASES } from "../transform/keys.js";
import type { HttpMethod } from "../types/http.js";
import type { MiddlewareHooks } from "../types/middleware.js";
import type { TransformsConfig } from "../types/transform.js";
import { assertResourceSlice } from "../utils/slice.js";
import { normalizeAcceptEntry } from "../validation/rules.js";
import { validateErrorSchemaOption } from "../schema/error-schemas.js";
import { isStandardSchema } from "../schema/validate.js";

/**
 * Construction-time validation. Everything TypeScript cannot prove (dynamic spreads, untyped
 * JS callers) is rejected here with the offending option named — never on a later request.
 */

export const ROOT_KEYS = new Set([
  "baseURL",
  "edition",
  "headers",
  "transport",
  "timeout",
  "retry",
  "middleware",
  "transforms",
  "response",
  "queryArrayFormat",
  "query",
  "querySerializer",
  "resources",
  "settings",
  "auth",
  "maxResponseSize",
  "responseAccept",
  "schema",
  "request",
  "credentials",
]);

export const RESOURCE_KEYS = new Set([
  "path",
  "idKey",
  "headers",
  "timeout",
  "retry",
  "middleware",
  "transforms",
  "response",
  "operations",
  "mock",
  "paginationConfig",
  "slice",
  "fileFields",
  "fileLimits",
  "multipart",
  "settings",
  "schema",
  "auth",
  "maxResponseSize",
  "responseAccept",
  "request",
  "credentials",
  "list",
]);

export const OPERATION_KEYS = new Set([
  "transfer",
  "presigned",
  "kind",
  "idempotency",
  "method",
  "path",
  "hasBody",
  "headers",
  "timeout",
  "retry",
  "middleware",
  "transforms",
  "response",
  "mock",
  "dataFormat",
  "multipart",
  "responseType",
  "onTransfer",
  "fileFields",
  "fileLimits",
  "maxResponseSize",
  "redirectOrigins",
  "responseAccept",
  "pagination",
  "schema",
  "auth",
  "readOnly",
  "safeToRetry",
  "safeToReplay",
  "request",
  "credentials",
  "signature",
  "join",
  "falseOn",
  "notModified",
  "bulk",
  "verify",
]);

export const RUN_KEYS = new Set(["kind", "run", "presigned", "readOnly"]);

const METHODS = new Set<HttpMethod>(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
export function requiredKind(method: HttpMethod): "read" | "write" {
  return method === "GET" || method === "HEAD" || method === "OPTIONS" ? "read" : "write";
}

/** Read or write: the method decides, unless the operation declares itself `readOnly` (F-043). */
export function operationKind(method: HttpMethod, readOnly?: boolean): "read" | "write" {
  return readOnly === true ? "read" : requiredKind(method);
}

export function validateMethodKind(
  where: string,
  kind: "read" | "write",
  method: HttpMethod,
  readOnly?: boolean,
): void {
  if (!METHODS.has(method)) {
    throw new ConfigError(
      `${where}: HTTP method "${String(method)}" is invalid. Use GET, HEAD, OPTIONS, POST, PUT, PATCH, or DELETE.`,
    );
  }
  const required = operationKind(method, readOnly);
  if (kind !== required) {
    if (readOnly === true) {
      throw new ConfigError(`${where}: readOnly: true makes a read, so kind cannot be "${kind}".`);
    }
    throw new ConfigError(
      `${where}: Operation kind "${kind}" is incompatible with HTTP method "${method}". ${method} requires kind "${required}"${required === "write" ? " (or readOnly: true when the request changes nothing)" : ""}.`,
    );
  }
}
const HOOK_KEYS = new Set(["onRequest", "onAttempt", "onAttemptResponse", "onResponse", "onError"]);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function typeName(value: unknown): string {
  return Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
}

/** `value` is left out, or one of `choices`. */
export function assertChoice(label: string, value: unknown, choices: readonly string[]): void {
  if (value === undefined || choices.includes(value as string)) return;
  const names = choices.map((choice) => `"${choice}"`);
  const last = names.pop();
  throw new ConfigError(
    `${label} must be ${names.join(", ")} or ${last} (got ${JSON.stringify(value)}).`,
  );
}

/** `value` is left out, or a function. */
function assertFunction(label: string, value: unknown): void {
  if (value !== undefined && typeof value !== "function")
    throw new ConfigError(`${label} must be a function (got ${typeName(value)}).`);
}

/** The `queryArrayFormat`, `query` and `querySerializer` of a client. */
export function validateSerialization(
  where: string,
  value: Record<string, unknown>,
  queryLabel = `${where}query`,
): void {
  assertChoice(`${where}queryArrayFormat`, value.queryArrayFormat, ["repeat", "comma", "brackets"]);
  if (value.query !== undefined) validateQueryOptions(queryLabel, value.query);
  assertFunction(`${where}querySerializer`, value.querySerializer);
}

/**
 * `dataFormat` is exactly `"json"` or `"multipart"`; anything else is a configuration mistake, never
 * a silent fall back to the automatic choice. Shared by operation definitions and by every
 * request that chooses its own encoding (`ctx.request`, protocol steps).
 */
export function assertDataFormat(label: string, value: unknown): void {
  if (value === "json" || value === "multipart") return;
  throw new ConfigError(
    `${label} must be "json" or "multipart" (got ${
      typeof value === "string" ? JSON.stringify(value) : typeName(value)
    }).`,
  );
}

function unknownKey(where: string, key: string, allowed: Set<string>): never {
  throw new ConfigError(
    `${where} has unknown option "${key}". Supported: ${[...allowed].join(", ")}.`,
  );
}

export function assertKnownKeys(
  where: string,
  value: Record<string, unknown>,
  allowed: Set<string>,
): void {
  for (const key of Object.keys(value)) if (!allowed.has(key)) unknownKey(where, key, allowed);
}

export function validateRoot(
  config: unknown,
): asserts config is Record<string, unknown> & { resources: Record<string, unknown> } {
  if (!isPlainObject(config)) {
    throw new ConfigError(`defineApi() expects a config object (got ${typeName(config)}).`);
  }
  for (const key of Object.keys(config)) {
    if (ROOT_KEYS.has(key)) continue;
    const value = config[key];
    if (isPlainObject(value) && "path" in value) {
      throw new ConfigError(
        `"${key}" looks like a resource at the root of the config. Resources must be nested: ` +
          `defineApi({ baseURL, resources: { ${key}: { path: ${JSON.stringify(value.path)} } } }).`,
      );
    }
    unknownKey("defineApi config", key, ROOT_KEYS);
  }
  if (config.edition !== undefined && config.edition !== "next") {
    throw new ConfigError(
      `edition must be "next" or left out (got ${JSON.stringify(config.edition)}).`,
    );
  }
  if (!("resources" in config)) {
    throw new ConfigError(
      `defineApi config needs a "resources" object, e.g. resources: { users: { path: "/users" } }.`,
    );
  }
  if (!isPlainObject(config.resources)) {
    throw new ConfigError(
      `"resources" must be an object of resource definitions (got ${typeName(config.resources)}).`,
    );
  }
  if (config.transport !== undefined) {
    const transport = config.transport as { request?: unknown } | null;
    if (!transport || typeof transport !== "object" || typeof transport.request !== "function") {
      throw new ConfigError(`transport must be an object with a request(input) function.`);
    }
  }
  validateSerialization("", config, "defineApi config.query");
  if (config.schema !== undefined) {
    if (!isPlainObject(config.schema)) {
      throw new ConfigError(`defineApi config.schema must be an object { error }.`);
    }
    assertKnownKeys("defineApi config.schema", config.schema, new Set(["error"]));
    if (config.schema.error !== undefined)
      validateErrorSchemaOption("defineApi config.schema.error", config.schema.error, false);
  }
  validateLayer("defineApi config", config);
  validateAuth("defineApi config", config.auth, true);
}

const QUERY_OPTION_KEYS = new Set(["nulls", "emptyArrays", "booleans"]);

export function validateQueryOptions(where: string, value: unknown): void {
  if (!isPlainObject(value)) {
    throw new ConfigError(`${where} must be an object { nulls?, emptyArrays?, booleans? }.`);
  }
  assertKnownKeys(where, value, QUERY_OPTION_KEYS);
  assertChoice(`${where}.nulls`, value.nulls, ["omit", "empty", "null"]);
  assertChoice(`${where}.emptyArrays`, value.emptyArrays, ["omit", "empty"]);
  assertChoice(`${where}.booleans`, value.booleans, ["string", "number"]);
}

export function parseUnwrapPath(path: string): string[] | null {
  const trimmed = path.startsWith("$.") ? path.slice(2) : path;
  if (!trimmed || trimmed.startsWith(".") || trimmed.endsWith(".")) return null;
  const segments = trimmed.split(".");
  for (const segment of segments) {
    if (!segment || UNSAFE_NAMES.has(segment)) return null;
  }
  return segments;
}

const RESPONSE_OPTION_KEYS = new Set(["unwrap", "parse", "validate"]);

export function validateResponseOptions(where: string, value: unknown): void {
  if (value === false) return;
  if (!isPlainObject(value)) {
    throw new ConfigError(`${where} must be an object { unwrap?, parse?, validate? } or false.`);
  }
  assertKnownKeys(where, value, RESPONSE_OPTION_KEYS);
  if (value.unwrap !== undefined && value.unwrap !== false) {
    if (typeof value.unwrap === "string") {
      if (!parseUnwrapPath(value.unwrap)) {
        throw new ConfigError(
          `${where}.unwrap must be a non-empty dot-path without empty or unsafe segments (got ${JSON.stringify(value.unwrap)}).`,
        );
      }
    } else if (typeof value.unwrap !== "function") {
      throw new ConfigError(`${where}.unwrap must be a path string, function, or false.`);
    }
  }
  for (const key of ["parse", "validate"])
    if (value[key] !== undefined && value[key] !== false && typeof value[key] !== "function")
      throw new ConfigError(`${where}.${key} must be a function or false.`);
}

/** Options shared by root, resource, and operation levels. */
export function validateLayer(where: string, layer: Record<string, unknown>): void {
  const { headers, timeout, retry, middleware, transforms, response } = layer;
  resolveRetryConfig(retry as never, `${where}.retry`);
  if (headers !== undefined && typeof headers !== "function" && typeof headers !== "object") {
    throw new ConfigError(
      `${where}.headers must be an object, Headers, entries array, or a (sync/async) function.`,
    );
  }
  if (headers === null) throw new ConfigError(`${where}.headers must not be null.`);
  resolveTimeout(timeout as never, `${where}.timeout`);
  if (middleware !== undefined) validateHooks(`${where}.middleware`, middleware);
  if (transforms !== undefined) validateTransforms(`${where}.transforms`, transforms);
  if (response !== undefined) validateResponseOptions(`${where}.response`, response);
  const { request, credentials } = layer;
  if (request !== undefined) {
    if (!isPlainObject(request)) throw new ConfigError(`${where}.request must be { envelope? }.`);
    assertKnownKeys(`${where}.request`, request, new Set(["envelope"]));
    const { envelope } = request;
    if (
      envelope !== undefined &&
      envelope !== false &&
      (typeof envelope !== "string" || !parseUnwrapPath(envelope))
    ) {
      throw new ConfigError(
        `${where}.request.envelope must be a key or dot-path without empty or unsafe segments, or false.`,
      );
    }
  }
  assertChoice(`${where}.credentials`, credentials, ["include", "same-origin", "omit"]);
  validateResponseLimits(where, layer);
}

function validateResponseLimits(where: string, layer: Record<string, unknown>): void {
  const { maxResponseSize: size, responseAccept: accept } = layer;
  if (size !== undefined && size !== false) {
    if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0) {
      throw new ConfigError(
        `${where}.maxResponseSize must be a non-negative integer or false (got ${String(size)}).`,
      );
    }
  }
  if (accept === undefined || accept === false) return;
  if (!Array.isArray(accept) || accept.length === 0) {
    throw new ConfigError(
      `${where}.responseAccept must be a non-empty array of MIME types, or false.`,
    );
  }
  accept.forEach((entry, i) => {
    const normalized = normalizeAcceptEntry(`${where}.responseAccept[${i}]`, entry);
    if (normalized.startsWith(".")) {
      throw new ConfigError(
        `${where}.responseAccept[${i}] must be a MIME type or wildcard, not an extension.`,
      );
    }
  });
}

export function validateHooks(where: string, value: unknown): asserts value is MiddlewareHooks {
  if (!isPlainObject(value)) {
    throw new ConfigError(
      `${where} must be an object { onRequest?, onAttempt?, onAttemptResponse?, onResponse?, onError? }.`,
    );
  }
  assertKnownKeys(where, value, HOOK_KEYS);
  for (const key of HOOK_KEYS) {
    const list = value[key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) {
      throw new ConfigError(`${where}.${key} must be an array of functions.`);
    }
    list.forEach((entry, index) => {
      if (typeof entry !== "function") {
        throw new ConfigError(`${where}.${key}[${index}] must be a function.`);
      }
    });
  }
}

const TRANSFORM_RULE_KEYS = new Set(["keys", "exclude", "preserve", "maxDepth"]);

function validatePatternList(where: string, value: unknown): void {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string" || entry === "")) {
    throw new ConfigError(`${where} must be an array of non-empty key names or dot-paths.`);
  }
}

function validateTransforms(where: string, value: unknown): asserts value is TransformsConfig {
  if (!isPlainObject(value))
    throw new ConfigError(
      `${where} must be { request?: { keys, ... } | false, response?: { keys, ... } | false }.`,
    );
  for (const [direction, rule] of Object.entries(value)) {
    if (direction !== "request" && direction !== "response")
      unknownKey(where, direction, new Set(["request", "response"]));
    if (direction === "request" && isPlainObject(rule) && ("query" in rule || "body" in rule)) {
      assertKnownKeys(`${where}.request`, rule, new Set(["query", "body"]));
      validateTransformRule(`${where}.request.query`, rule.query);
      validateTransformRule(`${where}.request.body`, rule.body);
    } else validateTransformRule(`${where}.${direction}`, rule);
  }
}

function validateTransformRule(where: string, rule: unknown): void {
  if (rule === undefined || rule === false) return;
  if (!isPlainObject(rule))
    throw new ConfigError(`${where} must be { keys, exclude?, preserve?, maxDepth? } or false.`);
  assertKnownKeys(where, rule, TRANSFORM_RULE_KEYS);
  if (!isKeyCase(rule.keys)) {
    throw new ConfigError(
      `${where}.keys must be one of ${KEY_CASES.join(", ")} (got ${JSON.stringify(rule.keys)}).`,
    );
  }
  validatePatternList(`${where}.exclude`, rule.exclude);
  validatePatternList(`${where}.preserve`, rule.preserve);
  if (
    rule.maxDepth !== undefined &&
    (typeof rule.maxDepth !== "number" || !Number.isSafeInteger(rule.maxDepth) || rule.maxDepth < 0)
  ) {
    throw new ConfigError(
      `${where}.maxDepth must be a non-negative integer (got ${String(rule.maxDepth)}).`,
    );
  }
}

/** `..` and the percent-encoded forms a URL parser also resolves as a dot segment. */
const DOT_DOT_SEGMENT = /^(?:\.|%2e){2}$/i;

/**
 * A definition path is developer-written, but a `..` segment in it lets the URL parser resolve the
 * request out of the `baseURL` prefix (F-060). Path parameter values are a separate rule (#172).
 */
function assertNoDotDotSegments(label: string, path: string): void {
  const pathname = path.split(/[?#]/, 1)[0] ?? "";
  if (pathname.split(/[\\/]/).some((segment) => DOT_DOT_SEGMENT.test(segment))) {
    throw new ConfigError(
      `${label} must not contain ".." segments (got ${JSON.stringify(path)}); a definition path cannot leave its baseURL.`,
    );
  }
}

/**
 * Names Core refuses wherever a configuration key becomes an object property: as option keys, and
 * as resource, operation and `defineApis()` names (G-5, PRE-1). A `__proto__` resource read from
 * JSON would otherwise replace the client's prototype.
 */
export const UNSAFE_NAMES: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

export function assertSafeName(where: string, name: string): void {
  if (UNSAFE_NAMES.has(name)) {
    throw new ConfigError(
      `${where}: the name ${JSON.stringify(name)} is not allowed (${[...UNSAFE_NAMES].join(", ")} are reserved by JavaScript objects); rename it.`,
    );
  }
}

export function validateResource(
  name: string,
  value: unknown,
  capabilities: Capabilities,
  next = false,
): asserts value is Record<string, unknown> & { path: string } {
  const where = `resources.${name}`;
  assertSafeName(where, name);
  if (!isPlainObject(value))
    throw new ConfigError(`${where} must be a resource object like { path: "/${name}" }.`);
  if (Object.hasOwn(value, "pagination")) {
    throw new ConfigError(
      `${where}.pagination was renamed to \`paginationConfig\` (shared configuration). Operation-level \`pagination\` stays the on/off switch.`,
    );
  }
  assertKnownKeys(where, value, RESOURCE_KEYS);
  if (typeof value.path !== "string" || !value.path.startsWith("/")) {
    throw new ConfigError(`${where}.path must be a string starting with "/" (e.g. "/${name}").`);
  }
  assertNoDotDotSegments(`${where}.path`, value.path);
  if (value.idKey !== undefined && (typeof value.idKey !== "string" || value.idKey === "")) {
    throw new ConfigError(`${where}.idKey must be a non-empty string.`);
  }
  if (value.idKey !== undefined) assertSafeName(`${where}.idKey`, value.idKey);
  checkPagination(where, value.paginationConfig, "paginationConfig", capabilities.presets);
  if (value.slice !== undefined) {
    const getAllOverride = isPlainObject(value.operations)
      ? isPlainObject(value.operations.getAll)
        ? value.operations.getAll.pagination
        : undefined
      : undefined;
    // `getAll` paginates from the shared configuration unless its own `pagination` says otherwise.
    const sharedActive =
      value.paginationConfig !== undefined &&
      value.paginationConfig !== false &&
      getAllOverride === undefined;
    if (sharedActive || (getAllOverride !== undefined && getAllOverride !== false)) {
      throw new ConfigError(`${where}: slice cannot be combined with pagination.`);
    }
    try {
      assertResourceSlice(value.slice, `${where}.slice`);
    } catch (cause) {
      throw new ConfigError((cause as Error).message, { cause });
    }
  }
  validateAuth(where, value.auth, false);
  validateFileFields(where, value.fileFields, capabilities);
  validateFileLimits(where, value.fileLimits, capabilities);
  validateMultipart(where, value.multipart);
  if (value.schema !== undefined) validateResourceSchema(`${where}.schema`, value.schema);
  if (value.list !== undefined) {
    if (!isPlainObject(value.list))
      throw new ConfigError(`${where}.list must be an object { unwrap?, parse? }.`);
    assertKnownKeys(`${where}.list`, value.list, new Set(["unwrap", "parse"]));
    validateResponseOptions(`${where}.list`, value.list);
  }
  validateLayer(where, value);
  if (value.operations !== undefined) {
    const operations = value.operations;
    const validateSelection = (selection: unknown) => {
      if (typeof selection === "string" && ["crud", "read", "all"].includes(selection)) return;
      if (
        Array.isArray(selection) &&
        selection.every((name) => typeof name === "string" && isBuiltinName(name))
      )
        return;
      throw new ConfigError(
        `${where}.operations: expected "crud", "read", "all", or a list of builtin operation names.`,
      );
    };
    if (typeof operations === "string" || Array.isArray(operations)) {
      validateSelection(operations);
    } else if (isPlainObject(operations)) {
      if (Object.hasOwn(operations, "preset")) validateSelection(operations.preset);
      for (const [op, definition] of Object.entries(operations)) {
        if (op === "preset") continue;
        assertSafeName(`${where}.operations.${op}`, op);
        validateOperation(`${where}.operations.${op}`, op, definition, capabilities, next);
      }
    } else {
      throw new ConfigError(`${where}.operations must be a preset, builtin list, or object.`);
    }
  }
}

const IDENTITY_BUILTINS: ReadonlySet<string> = new Set(["getById", "update", "patch", "delete"]);

/**
 * Is `name` a builtin here? `signature: "declared"` makes it a custom operation (F-007, F-022). So
 * does, with `edition: "next"`, a path without a parameter on a builtin that takes an id: the id
 * would have nowhere to go (F-004).
 */
export function isBuiltinOperation(
  name: string,
  value: unknown,
  next = false,
): name is BuiltinConventionName {
  if (!isBuiltinName(name)) return false;
  if (!isPlainObject(value)) return true;
  if (value.signature === "declared") return false;
  return !(
    next &&
    IDENTITY_BUILTINS.has(name) &&
    typeof value.path === "string" &&
    extractPathParamNames(value.path).length === 0
  );
}

/** The method an operation sends: its own, else that of the builtin it is named after. */
export function operationMethod(name: string, value: Record<string, unknown>): HttpMethod {
  if (value.method !== undefined) return value.method as HttpMethod;
  return isBuiltinName(name) && value.signature !== "declared"
    ? BUILTIN_CONVENTIONS[name].method
    : "GET";
}

/** Options that only one kind of operation understands. */
function validateWireOptions(
  where: string,
  name: string,
  value: Record<string, unknown>,
  builtin: boolean,
  kind: "read" | "write",
): void {
  const { signature, join, falseOn, notModified, bulk, verify } = value;
  if (signature !== undefined && signature !== "declared")
    throw new ConfigError(`${where}.signature must be "declared".`);
  if (verify !== undefined && (verify !== false || (name !== "getBy" && name !== "findFirst")))
    throw new ConfigError(`${where}.verify can only be false, on getBy or findFirst.`);
  if (join !== undefined && (join !== "append" || typeof value.path !== "string"))
    throw new ConfigError(`${where}.join must be "append", together with a path.`);
  if (falseOn !== undefined) {
    if (!builtin || name !== "exists")
      throw new ConfigError(`${where}.falseOn: only exists() maps statuses to false.`);
    if (
      !Array.isArray(falseOn) ||
      falseOn.length === 0 ||
      falseOn.some((status) => !Number.isInteger(status) || status < 400 || status > 599)
    )
      throw new ConfigError(`${where}.falseOn must list error statuses, such as [404, 410].`);
  }
  if (notModified !== undefined && (notModified !== "result" || kind !== "read"))
    throw new ConfigError(`${where}.notModified must be "result", on a read.`);
  if (bulk === undefined) return;
  if ((builtin && name !== "createMany" && name !== "deleteMany") || value.pagination)
    throw new ConfigError(
      `${where}.bulk is for createMany, deleteMany and custom operations without pagination.`,
    );
  if (!isPlainObject(bulk))
    throw new ConfigError(`${where}.bulk must be { itemsPath?, statusPath?, okStatuses? }.`);
  assertKnownKeys(`${where}.bulk`, bulk, new Set(["itemsPath", "statusPath", "okStatuses"]));
  for (const key of ["itemsPath", "statusPath"] as const) {
    const path = bulk[key];
    if (path !== undefined && (typeof path !== "string" || !parseUnwrapPath(path)))
      throw new ConfigError(`${where}.bulk.${key} must be a non-empty dot-path.`);
  }
  if (bulk.okStatuses !== undefined && !Array.isArray(bulk.okStatuses))
    throw new ConfigError(`${where}.bulk.okStatuses must be an array of statuses.`);
}

function validateOperation(
  where: string,
  name: string,
  value: unknown,
  capabilities: Capabilities,
  next: boolean,
): void {
  const builtin = isBuiltinOperation(name, value, next);
  if (value === undefined || value === false) return;
  if (typeof value === "function") {
    if (!builtin)
      throw new ConfigError(
        `${where}: custom function operation requires { kind: "read" | "write", run }.`,
      );
    return;
  }
  if (value === true) {
    if (!builtin) {
      throw new ConfigError(
        `${where}: true cannot create custom operation "${name}"; give it { method, path } or a function.`,
      );
    }
    return;
  }
  if (!isPlainObject(value)) {
    throw new ConfigError(
      `${where} must be true, false, a config object, or a function (got ${typeName(value)}).`,
    );
  }
  if (builtin && "kind" in value) {
    throw new ConfigError(
      `${where}.kind: builtin "${name}" is always "${BUILTIN_CONVENTIONS[name].access}"; kind is for custom operations.`,
    );
  }
  if (!builtin && ("run" in value || value.kind !== undefined)) {
    if (value.kind !== "read" && value.kind !== "write")
      throw new ConfigError(
        `${where}.kind must be explicitly set to "read" or "write" (got ${JSON.stringify(value.kind)}).`,
      );
  }
  for (const key of ["readOnly", "safeToRetry", "safeToReplay"] as const) {
    if (value[key] !== undefined && typeof value[key] !== "boolean") {
      throw new ConfigError(`${where}.${key} must be a boolean (got ${typeName(value[key])}).`);
    }
  }
  if ("run" in value) {
    if (value.readOnly === true && value.kind === "write") {
      throw new ConfigError(`${where}: readOnly: true makes a read, so kind cannot be "write".`);
    }
    if (Object.hasOwn(value, "schema")) {
      throw new ConfigError(
        `${where}.schema: a { kind, run } operation executes your function. Validate inside run, or use a declarative operation.`,
      );
    }
    assertKnownKeys(where, value, RUN_KEYS);
    if (value.presigned !== undefined) validatePresignedPolicy(value.presigned as PresignedPolicy);
    if (typeof value.run !== "function")
      throw new ConfigError(`${where}.run must be a function (got ${typeName(value.run)}).`);
    return;
  }
  assertKnownKeys(where, value, OPERATION_KEYS);
  if (value.method !== undefined && !METHODS.has(value.method as HttpMethod)) {
    throw new ConfigError(
      `${where}.method must be one of ${[...METHODS].join(", ")} (got ${JSON.stringify(value.method)}).`,
    );
  }
  const method = operationMethod(name, value);
  const readOnly = value.readOnly as boolean | undefined;
  const kind = builtin
    ? operationKind(method, readOnly)
    : ((value.kind as "read" | "write" | undefined) ?? operationKind(method, readOnly));
  if (value.transfer !== undefined) {
    if (value.safeToRetry !== undefined || value.safeToReplay !== undefined)
      throw new ConfigError(
        `${where}: safeToRetry and safeToReplay do not apply to an advanced transfer; its protocol declares which parts are safe to repeat.`,
      );
    requireCapability(capabilities, "transfers", `${where}.transfer`).validateAdvanced(
      value.transfer as AdvancedTransferConfig,
    );
    if (kind !== "write" || value.dataFormat !== undefined)
      throw new ConfigError(
        "Advanced transfers require a write operation without outer dataFormat.",
      );
  }
  if (value.presigned !== undefined) validatePresignedPolicy(value.presigned as PresignedPolicy);
  if (value.schema !== undefined) {
    validateSchemaOption(`${where}.schema`, value.schema);
  }
  validateWireOptions(where, name, value, builtin, kind);
  if (value.mock !== undefined) {
    if (builtin) {
      throw new ConfigError(
        `${where}.mock: builtin "${name}" is simulated by Core; \`mock\` is for custom operations.`,
      );
    }
    if (typeof value.mock !== "function") {
      throw new ConfigError(
        `${where}.mock must be a function ({ records, store, params, query, body, signal }) => result (got ${typeName(value.mock)}).`,
      );
    }
  }
  validateMethodKind(where, kind, method, readOnly);
  validateAuth(where, value.auth, false);
  if (value.path !== undefined && typeof value.path !== "string")
    throw new ConfigError(`${where}.path must be a string.`);
  if (typeof value.path === "string") assertNoDotDotSegments(`${where}.path`, value.path);
  if (value.hasBody !== undefined && typeof value.hasBody !== "boolean")
    throw new ConfigError(`${where}.hasBody must be a boolean.`);
  validateIdempotency(where, value.idempotency, kind);
  assertFunction(`${where}.onTransfer`, value.onTransfer);
  if (value.responseType !== undefined && !isResponseType(value.responseType)) {
    throw new ConfigError(
      `${where}.responseType must be one of ${RESPONSE_TYPES.map((t) => JSON.stringify(t)).join(", ")} (got ${
        typeof value.responseType === "string"
          ? JSON.stringify(value.responseType)
          : typeName(value.responseType)
      }).`,
    );
  }
  if (value.dataFormat !== undefined) {
    assertDataFormat(`${where}.dataFormat`, value.dataFormat);
    if (requiredKind(method) !== "write") {
      throw new ConfigError(`${where}.dataFormat: only write operations have a body to encode.`);
    }
  }
  validateMultipart(where, value.multipart);
  if (value.pagination !== undefined) {
    if (builtin && name !== "getAll" && name !== "getMany") {
      throw new ConfigError(
        `${where}.pagination: pagination is only supported on list operations (getAll, getMany, or custom declarative operations).`,
      );
    }
    checkPagination(where, value.pagination, undefined, capabilities.presets);
  }
  validateOperationFileConfig(where, value, capabilities);
  validateLayer(where, value);
}

const SCHEMA_KEYS = new Set(["body", "query", "item", "response", "error", "entity"]);
const RESOURCE_SCHEMA_KEYS = new Set(["input", "entity", "response", "error"]);

function validateResourceSchema(where: string, value: unknown): void {
  if (!isPlainObject(value)) {
    throw new ConfigError(
      `${where}: Expected an object { entity?, input?, error? } (got ${typeName(value)}). A resource schema does not accept body or query.`,
    );
  }
  assertKnownKeys(where, value, RESOURCE_SCHEMA_KEYS);
  let declared = 0;
  if (value.entity !== undefined && value.response !== undefined)
    throw new ConfigError(
      `${where}: entity and response are the same option on a resource; keep entity.`,
    );
  for (const key of ["input", "entity", "response", "error"] as const) {
    if (value[key] === undefined) continue;
    declared++;
    if (key === "error") {
      validateErrorSchemaOption(`${where}.error`, value.error, true);
      continue;
    }
    if (!isStandardSchema(value[key])) {
      throw new ConfigError(`${where}.${key}: Expected a Standard Schema V1-compatible validator.`);
    }
  }
  if (declared === 0) {
    throw new ConfigError(`${where}: Declare entity, input or error.`);
  }
}

/**
 * Static shape of an operation's `schema`. A validator is recognized by its Standard Schema V1
 * interface (`~standard`), never by a `.parse()` method, and is never executed here.
 */
function validateSchemaOption(where: string, value: unknown): void {
  if (!isPlainObject(value)) {
    throw new ConfigError(
      `${where}: Expected an object { body?, query?, item?, response?, error?, entity? } (got ${typeName(value)}). A bare schema is not accepted.`,
    );
  }
  assertKnownKeys(where, value, SCHEMA_KEYS);
  let declared = 0;
  for (const key of SCHEMA_KEYS) {
    if (value[key] === undefined) continue;
    declared++;
    if (key === "entity") {
      if (value.entity !== false) {
        throw new ConfigError(
          `${where}.entity must be false. It only opts this operation out of the resource entity schema.`,
        );
      }
      continue;
    }
    if (key === "error") {
      validateErrorSchemaOption(`${where}.error`, value.error, true);
      continue;
    }
    if (key === "query" && value.query === "infer") continue;
    if (!isStandardSchema(value[key])) {
      throw new ConfigError(`${where}.${key}: Expected a Standard Schema V1-compatible validator.`);
    }
  }
  if (declared === 0) {
    throw new ConfigError(
      `${where}: Declare at least one of body, query, item, response, error or entity.`,
    );
  }
}

const FILE_RULE_KEYS = [
  "minSize",
  "maxSize",
  "min",
  "max",
  "accept",
  "reject",
  "unknownType",
  "noExtension",
  "filename",
];
const FILE_FIELD_KEYS = new Set(["name", ...FILE_RULE_KEYS]);
const FILE_LIMIT_KEYS = new Set(["maxTotalSize", "maxFiles", "maxBodySize"]);

function validateFileLimits(where: string, value: unknown, capabilities: Capabilities): void {
  if (value === undefined) return;
  const at = `${where}.fileLimits`;
  if (!isPlainObject(value)) {
    throw new ConfigError(
      `${at} must be { maxTotalSize?, maxFiles?, maxBodySize? } (got ${typeName(value)}).`,
    );
  }
  assertKnownKeys(at, value, FILE_LIMIT_KEYS);
  requireCapability(capabilities, "transfers", at).assertLimits(at, value);
}

/** Operation-level `fileFields` (rule overrides), `fileLimits` and `redirectOrigins`. */
function validateOperationFileConfig(
  where: string,
  value: Record<string, unknown>,
  capabilities: Capabilities,
): void {
  validateFileLimits(where, value.fileLimits, capabilities);
  if (value.redirectOrigins !== undefined) assertRedirectOrigins(where, value.redirectOrigins);
  if (value.fileFields === undefined) return;
  const at = `${where}.fileFields`;
  if (!isPlainObject(value.fileFields)) {
    throw new ConfigError(
      `${at} must be an object of file rule overrides like { photo: { maxSize } } (got ${typeName(value.fileFields)}).`,
    );
  }
  for (const [field, rules] of Object.entries(value.fileFields)) {
    if (!isPlainObject(rules)) throw new ConfigError(`${at}.${field} must be a rules object.`);
    assertKnownKeys(`${at}.${field}`, rules, new Set(FILE_RULE_KEYS));
    requireCapability(capabilities, "transfers", `${at}.${field}`).assertRules(
      `${at}.${field}`,
      rules,
    );
  }
}
const MULTIPART_KEYS = new Set(["jsonFields", "nulls", "arrays"]);

function validateFileFields(where: string, value: unknown, capabilities: Capabilities): void {
  if (value === undefined) return;
  const at = `${where}.fileFields`;
  const names: string[] = [];
  if (Array.isArray(value)) {
    names.push(...(value as unknown[]).map((n) => (typeof n === "string" ? n : "")));
    if (names.some((n) => n === "")) {
      throw new ConfigError(`${at} must list non-empty field names (strings).`);
    }
  } else if (isPlainObject(value)) {
    for (const [field, options] of Object.entries(value)) {
      names.push(field);
      if (options === undefined) continue;
      if (!isPlainObject(options)) {
        throw new ConfigError(`${at}.${field} must be an options object like { name: "..." }.`);
      }
      assertKnownKeys(`${at}.${field}`, options, FILE_FIELD_KEYS);
      if (options.name !== undefined && (typeof options.name !== "string" || options.name === "")) {
        throw new ConfigError(`${at}.${field}.name must be a non-empty string.`);
      }
      // The wire name of a field is part of every upload; only its rules need the capability.
      if (Object.keys(options).some((key) => key !== "name"))
        requireCapability(capabilities, "transfers", `${at}.${field}`).assertRules(
          `${at}.${field}`,
          options,
        );
    }
  } else {
    throw new ConfigError(
      `${at} must be an array of field names or an object like { avatar: { name } } (got ${typeName(value)}).`,
    );
  }
  if (names.length === 0) throw new ConfigError(`${at} must declare at least one field.`);
  if (new Set(names).size !== names.length) {
    throw new ConfigError(`${at} lists a field more than once.`);
  }
  const unsafe = names.find((n) => UNSAFE_NAMES.has(n));
  if (unsafe !== undefined) throw new ConfigError(`${at} must not contain "${unsafe}".`);
}

function validateMultipart(where: string, value: unknown): void {
  if (value === undefined) return;
  const at = `${where}.multipart`;
  if (!isPlainObject(value)) {
    throw new ConfigError(
      `${at} must be { jsonFields?, nulls?, arrays? } (got ${typeName(value)}).`,
    );
  }
  assertKnownKeys(at, value, MULTIPART_KEYS);
  if (
    value.jsonFields !== undefined &&
    (!Array.isArray(value.jsonFields) ||
      value.jsonFields.some((f) => typeof f !== "string" || f === ""))
  ) {
    throw new ConfigError(`${at}.jsonFields must be an array of non-empty field names.`);
  }
  assertChoice(`${at}.nulls`, value.nulls, ["empty", "omit"]);
  assertChoice(`${at}.arrays`, value.arrays, ["brackets", "indices", "repeat"]);
}

const IDEMPOTENCY_KEYS = new Set(["header", "generate"]);

function validateIdempotency(where: string, value: unknown, kind: "read" | "write"): void {
  if (value === undefined || value === false) return;
  if (kind !== "write") {
    throw new ConfigError(
      `${where}.idempotency: only write operations send an idempotency key (this operation is a "${kind}").`,
    );
  }
  if (value === true) return;
  if (!isPlainObject(value)) {
    throw new ConfigError(
      `${where}.idempotency must be true, false, or { header?, generate? } (got ${typeName(value)}).`,
    );
  }
  assertKnownKeys(`${where}.idempotency`, value, IDEMPOTENCY_KEYS);
  if (
    value.header !== undefined &&
    (typeof value.header !== "string" || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(value.header))
  ) {
    throw new ConfigError(`${where}.idempotency.header must be a valid HTTP header name.`);
  }
  assertFunction(`${where}.idempotency.generate`, value.generate);
}

/** Pagination and `settings.response.order` both read a decoded JSON body, and not together. */
export function assertJsonStages(
  where: string,
  responseType: ResponseType,
  paginated: boolean,
  ordered: boolean,
): void {
  const json = responseType === "json" || responseType === "auto";
  if (paginated && !json)
    throw new ConfigError(
      `${where}: pagination needs a JSON response; responseType "${responseType}" cannot be normalized.`,
    );
  if (ordered && (paginated || !json))
    throw new ConfigError(
      paginated
        ? `${where}: settings.response.order cannot change a paginated operation, because pagination reads the raw envelope first.`
        : `${where}: settings.response.order applies to JSON responses only (responseType "${responseType}").`,
    );
}
