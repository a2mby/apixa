import { ConfigError } from "../errors/index.js";
import type { QueryArrayFormat, QueryOptions } from "../types/definition.js";
import { RESPONSE_STAGES, type LayerOptions, type ResponseStage } from "../types/definition.js";
import type { QueryParams } from "../types/http.js";
import type { RetryOption, TimeoutOption } from "../types/retry.js";
import { resolveRetryConfig, resolveTimeout } from "../request/retry.js";
import type { AuthHooks } from "./auth.js";
import {
  assertKnownKeys,
  typeName,
  validateHooks,
  validateResponseOptions,
  validateSerialization,
} from "./validate.js";
import { isPlainObject, UNSAFE_NAMES } from "../utils/object.js";

/**
 * One scope of advanced settings, already checked and folded into the legacy layer fields.
 * Callers' objects are never written. Resolution happens at client construction.
 */
export interface LayerInput extends LayerOptions {
  responseOrder?: readonly ResponseStage[];
  strict?: boolean;
  /** `false` on a resource or operation: no token and no refresh. */
  auth?: unknown;
  /** The API's `auth`, compiled once per client. */
  authHooks?: AuthHooks;
}

export interface ResolvedSerialization {
  queryArrayFormat?: QueryArrayFormat;
  query?: QueryOptions;
  querySerializer?: (query: QueryParams) => string;
}

export interface ResolvedScope {
  layer: LayerInput;
  serialization?: ResolvedSerialization;
}

export type SettingsScope = "collection" | "api" | "resource";

/**
 * The key sets below are the validator's single source; `docs/guides/features/options-by-scope.md`
 * is rendered from them and a test fails when the two differ.
 */
export const APIS_OPTION_KEYS = new Set(["settings"]);
export const SETTINGS_KEYS = new Set([
  "request",
  "retry",
  "response",
  "validation",
  "serialization",
  "middleware",
]);
export const REQUEST_KEYS = new Set(["timeout"]);
export const RESPONSE_KEYS = new Set(["order", "unwrap", "parse", "validate"]);
export const VALIDATION_KEYS = new Set(["strict"]);
export const SERIALIZATION_KEYS = new Set(["queryArrayFormat", "query", "querySerializer"]);
/** Settings categories that apply to a whole client, so a resource cannot set them. */
export const CLIENT_WIDE_SETTINGS = new Set(["serialization"]);

const DEFAULT_ORDER: readonly ResponseStage[] = RESPONSE_STAGES;

export interface SettingsInspection {
  request: { timeout?: { total?: number; perAttempt?: number } };
  retry?: {
    count: number;
    methods: readonly string[];
    statusCodes?: readonly number[];
    backoff: string;
    delay: number;
    maxDelay: number;
    jitter: string | false;
    respectRetryAfter: boolean;
    delayFrom?: true;
    shouldRetry?: true;
    onRetry?: true;
  };
  response: {
    /** A string unwrap path is kept. A function is `true`. Absent or `false` is `false`. */
    unwrap: string | boolean;
    parse: boolean;
    validate: boolean;
    order: readonly ResponseStage[];
  };
  validation: { strict: boolean };
  serialization: {
    queryArrayFormat: QueryArrayFormat;
    query?: QueryOptions;
    querySerializer: boolean;
  };
  middleware: {
    onRequest: number;
    onAttempt: number;
    onAttemptResponse: number;
    onResponse: number;
    onError: number;
  };
}

const SNAPSHOTS = new WeakMap<object, SettingsInspection>();

function assertSafeKeys(where: string, value: Record<string, unknown>): void {
  for (const key of Object.keys(value)) {
    if (UNSAFE_NAMES.has(key)) {
      throw new ConfigError(`${where} has unsafe option "${key}".`);
    }
  }
}

function conflict(where: string, legacy: string, modern: string): never {
  throw new ConfigError(
    `${where}: \`${legacy}\` and \`${modern}\` both set the same option. Keep one at this scope. A deeper scope may override it.`,
  );
}

/** A listed order is stored only when it differs from the historical pipeline. */
export function canonicalResponseOrder(
  order: readonly ResponseStage[] | undefined,
): readonly ResponseStage[] | undefined {
  if (!order) return undefined;
  if (
    order.length === DEFAULT_ORDER.length &&
    order.every((stage, i) => stage === DEFAULT_ORDER[i])
  ) {
    return undefined;
  }
  return [...order];
}

export function parseResponseOrder(where: string, value: unknown): ResponseStage[] {
  if (!Array.isArray(value) || value.length !== RESPONSE_STAGES.length) {
    throw new ConfigError(
      `${where} must list each of ${RESPONSE_STAGES.join(", ")} exactly once. Omitting a stage is not allowed; disable a hook with false instead.`,
    );
  }
  const seen = new Set<string>();
  for (const stage of value) {
    if (typeof stage !== "string" || !RESPONSE_STAGES.includes(stage as ResponseStage)) {
      throw new ConfigError(
        `${where} has unknown stage ${JSON.stringify(stage)}. Supported: ${RESPONSE_STAGES.join(", ")}.`,
      );
    }
    if (seen.has(stage)) throw new ConfigError(`${where} lists "${stage}" more than once.`);
    seen.add(stage);
  }
  return [...(value as ResponseStage[])];
}

/** Not settings categories, but likely guesses. */
const ELSEWHERE: ReadonlySet<string> = new Set([
  "upload",
  "download",
  "pagination",
  "errors",
  "security",
  "limits",
  "cache",
  "diagnostics",
  "concurrency",
  "integrations",
  "mock",
]);

function assertSettingsShape(
  where: string,
  settings: unknown,
  scope: SettingsScope,
): Record<string, unknown> {
  const at = `${where}.settings`;
  if (!isPlainObject(settings)) {
    throw new ConfigError(`${at} must be an object (got ${typeName(settings)}).`);
  }
  assertSafeKeys(at, settings);
  for (const key of Object.keys(settings)) {
    if (ELSEWHERE.has(key)) {
      throw new ConfigError(
        `${at}.${key} is not a settings category. Existing upload, download, pagination, security and limit options stay on their own fields.`,
      );
    }
  }
  assertKnownKeys(at, settings, SETTINGS_KEYS);
  /** The named category, when given: an object with known keys only. */
  const category = (name: string, keys: Set<string>, shape: string) => {
    const value = settings[name];
    if (value === undefined) return undefined;
    if (!isPlainObject(value))
      throw new ConfigError(`${at}.${name} must be an object { ${shape} }.`);
    assertSafeKeys(`${at}.${name}`, value);
    if ("timeoutMs" in value) {
      throw new ConfigError(
        `${at}.${name}.timeoutMs is not used. Set \`timeout\` to a number (total deadline in ms) or { total, perAttempt }.`,
      );
    }
    assertKnownKeys(`${at}.${name}`, value, keys);
    return value;
  };
  category("request", REQUEST_KEYS, "timeout?");
  const response = category("response", RESPONSE_KEYS, "order?, unwrap?, parse?, validate?");
  if (response?.order !== undefined) parseResponseOrder(`${at}.response.order`, response.order);
  const strict = category("validation", VALIDATION_KEYS, "strict?")?.strict;
  if (strict !== undefined && typeof strict !== "boolean") {
    throw new ConfigError(`${at}.validation.strict must be a boolean (got ${typeof strict}).`);
  }
  if (settings.serialization !== undefined && scope === "resource") {
    throw new ConfigError(
      `${at}.serialization: query serialization is client-wide. Set it on defineApi() or defineApis(), not on a resource.`,
    );
  }
  category("serialization", SERIALIZATION_KEYS, "queryArrayFormat?, query?, querySerializer?");
  if (
    settings.retry !== undefined &&
    isPlainObject(settings.retry) &&
    "attempts" in settings.retry
  ) {
    throw new ConfigError(
      `${at}.retry.attempts is not a retry option. Use \`count\` (or a number). settings.retry accepts the existing RetryOption.`,
    );
  }
  if (settings.middleware !== undefined) validateHooks(`${at}.middleware`, settings.middleware);
  return settings;
}

function mergeResponse(
  legacy: Record<string, unknown> | undefined,
  modern: Record<string, unknown> | undefined,
): LayerOptions["response"] | undefined {
  if (!legacy && !modern) return undefined;
  const unwrap = modern && modern.unwrap !== undefined ? modern.unwrap : legacy?.unwrap;
  const parse = modern && modern.parse !== undefined ? modern.parse : legacy?.parse;
  const validate = modern && modern.validate !== undefined ? modern.validate : legacy?.validate;
  if (unwrap === undefined && parse === undefined && validate === undefined) return undefined;
  return { unwrap, parse, validate } as LayerOptions["response"];
}

/**
 * Fold one scope's legacy fields and `settings` into a single layer. Same-scope duplicates throw.
 * The input object is not modified.
 */
export function resolveScopeSettings(
  where: string,
  raw: Record<string, unknown>,
  scope: SettingsScope,
): ResolvedScope {
  assertSafeKeys(where, raw);
  const settings =
    raw.settings === undefined ? undefined : assertSettingsShape(where, raw.settings, scope);
  const request = settings && isPlainObject(settings.request) ? settings.request : undefined;
  const responseSettings =
    settings && isPlainObject(settings.response) ? settings.response : undefined;
  // `response: false` turns every hook off, the same as writing the three of them.
  const legacyResponse =
    raw.response === false
      ? { unwrap: false, parse: false, validate: false }
      : isPlainObject(raw.response)
        ? raw.response
        : undefined;
  const serial =
    settings && isPlainObject(settings.serialization) ? settings.serialization : undefined;

  if (raw.retry !== undefined && settings?.retry !== undefined)
    conflict(where, "retry", "settings.retry");
  if (raw.timeout !== undefined && request?.timeout !== undefined) {
    conflict(where, "timeout", "settings.request.timeout");
  }
  if (raw.middleware !== undefined && settings?.middleware !== undefined) {
    conflict(where, "middleware", "settings.middleware");
  }
  if (legacyResponse && responseSettings) {
    for (const key of ["unwrap", "parse", "validate"] as const) {
      if (legacyResponse[key] !== undefined && responseSettings[key] !== undefined) {
        conflict(where, `response.${key}`, `settings.response.${key}`);
      }
    }
  }
  if (scope === "api" && serial) {
    if (raw.queryArrayFormat !== undefined && serial.queryArrayFormat !== undefined) {
      conflict(where, "queryArrayFormat", "settings.serialization.queryArrayFormat");
    }
    if (raw.query !== undefined && serial.query !== undefined) {
      conflict(where, "query", "settings.serialization.query");
    }
    if (raw.querySerializer !== undefined && serial.querySerializer !== undefined) {
      conflict(where, "querySerializer", "settings.serialization.querySerializer");
    }
  }

  const retry = (settings && settings.retry !== undefined ? settings.retry : raw.retry) as
    RetryOption | undefined;
  const timeout = (request && request.timeout !== undefined ? request.timeout : raw.timeout) as
    TimeoutOption | undefined;
  const middleware =
    settings && settings.middleware !== undefined ? settings.middleware : raw.middleware;
  const retryLabel = settings?.retry !== undefined ? `${where}.settings.retry` : `${where}.retry`;
  const timeoutLabel =
    request?.timeout !== undefined ? `${where}.settings.request.timeout` : `${where}.timeout`;
  resolveRetryConfig(retry, retryLabel);
  resolveTimeout(timeout, timeoutLabel);

  const response = mergeResponse(legacyResponse, responseSettings);
  if (response && responseSettings) {
    const { unwrap, parse, validate } = responseSettings;
    validateResponseOptions(`${where}.settings.response`, { unwrap, parse, validate });
  }

  const layer: LayerInput = {
    headers: raw.headers as LayerOptions["headers"],
    timeout,
    retry,
    middleware: middleware as LayerOptions["middleware"],
    transforms: raw.transforms as LayerOptions["transforms"],
    request: raw.request as LayerOptions["request"],
    credentials: raw.credentials as LayerOptions["credentials"],
    response,
    maxResponseSize: raw.maxResponseSize as LayerOptions["maxResponseSize"],
    responseAccept: raw.responseAccept as LayerOptions["responseAccept"],
    ...(raw.auth === false ? { auth: false } : {}),
    ...(responseSettings?.order !== undefined
      ? {
          responseOrder: parseResponseOrder(
            `${where}.settings.response.order`,
            responseSettings.order,
          ),
        }
      : {}),
    ...(settings && isPlainObject(settings.validation) && settings.validation.strict !== undefined
      ? { strict: settings.validation.strict as boolean }
      : {}),
  };

  let serialization: ResolvedSerialization | undefined;
  if (scope !== "resource") {
    const queryArrayFormat = (serial?.queryArrayFormat ?? raw.queryArrayFormat) as
      QueryArrayFormat | undefined;
    const query = (serial?.query ?? raw.query) as QueryOptions | undefined;
    const querySerializer = (serial?.querySerializer ?? raw.querySerializer) as
      ResolvedSerialization["querySerializer"] | undefined;
    validateSerialization(
      `${where}.settings.serialization.`,
      { queryArrayFormat, query, querySerializer },
      serial?.query !== undefined ? `${where}.settings.serialization.query` : `${where}.query`,
    );
    if (queryArrayFormat !== undefined || query !== undefined || querySerializer !== undefined) {
      serialization = { queryArrayFormat, query, querySerializer };
    }
  }

  return { layer, serialization };
}

export function resolveApisOptions(options: unknown): ResolvedScope | undefined {
  if (options === undefined) return undefined;
  if (!isPlainObject(options)) {
    throw new ConfigError(
      `defineApis() options must be an object { settings? } (got ${typeName(options)}).`,
    );
  }
  assertSafeKeys("defineApis() options", options);
  for (const key of Object.keys(options)) {
    if (!APIS_OPTION_KEYS.has(key)) {
      throw new ConfigError(
        `defineApis() options has unknown option "${key}". Supported: settings. An API named "${key}" belongs in the first argument.`,
      );
    }
  }
  if (options.settings === undefined) return undefined;
  return resolveScopeSettings("defineApis()", { settings: options.settings }, "collection");
}

function mergeQuery(
  base: QueryOptions | undefined,
  over: QueryOptions | undefined,
): QueryOptions | undefined {
  if (!base) return over;
  if (!over) return base;
  const merged = { ...base };
  for (const key of ["nulls", "emptyArrays", "booleans"] as const)
    if (over[key] !== undefined) merged[key] = over[key] as never;
  return merged;
}

/** Collection defaults, then the API's own serialization. Neither object is mutated. */
export function mergeSerialization(
  collection: ResolvedSerialization | undefined,
  api: ResolvedSerialization | undefined,
): ResolvedSerialization {
  return {
    queryArrayFormat: api?.queryArrayFormat ?? collection?.queryArrayFormat,
    query: mergeQuery(collection?.query, api?.query),
    querySerializer: api?.querySerializer ?? collection?.querySerializer,
  };
}

export function inspectLayer(
  prepared: {
    timeout?: { total?: number; perAttempt?: number };
    retry?: {
      count: number;
      methods: readonly string[];
      statusCodes?: readonly number[];
      backoff: string;
      delay: number;
      maxDelay: number;
      jitter: string | false;
      respectRetryAfter: boolean;
      delayFrom?: unknown;
      shouldRetry?: unknown;
      onRetry?: unknown;
    };
    responseUnwrap?: unknown;
    responseParse?: unknown;
    responseValidate?: unknown;
    responseOrder?: readonly ResponseStage[];
    strict?: boolean;
    onRequest: readonly unknown[];
    onAttempt: readonly unknown[];
    onAttemptResponse: readonly unknown[];
    onResponse: readonly unknown[];
    onError: readonly unknown[];
  },
  serialization: ResolvedSerialization & { queryArrayFormat?: QueryArrayFormat },
): SettingsInspection {
  const retry = prepared.retry
    ? {
        count: prepared.retry.count,
        methods: [...prepared.retry.methods],
        ...(prepared.retry.statusCodes ? { statusCodes: [...prepared.retry.statusCodes] } : {}),
        backoff: prepared.retry.backoff,
        delay: prepared.retry.delay,
        maxDelay: prepared.retry.maxDelay,
        jitter: prepared.retry.jitter,
        respectRetryAfter: prepared.retry.respectRetryAfter,
        ...(prepared.retry.delayFrom ? { delayFrom: true as const } : {}),
        ...(prepared.retry.shouldRetry ? { shouldRetry: true as const } : {}),
        ...(prepared.retry.onRetry ? { onRetry: true as const } : {}),
      }
    : undefined;
  const inspection: SettingsInspection = {
    request: { ...(prepared.timeout ? { timeout: { ...prepared.timeout } } : {}) },
    ...(retry ? { retry } : {}),
    response: {
      unwrap:
        typeof prepared.responseUnwrap === "string"
          ? prepared.responseUnwrap
          : prepared.responseUnwrap !== undefined,
      parse: prepared.responseParse !== undefined,
      validate: prepared.responseValidate !== undefined,
      order: [...(prepared.responseOrder ?? DEFAULT_ORDER)],
    },
    validation: { strict: prepared.strict === true },
    serialization: {
      queryArrayFormat: serialization.queryArrayFormat ?? "repeat",
      ...(serialization.query ? { query: { ...serialization.query } } : {}),
      querySerializer: serialization.querySerializer !== undefined,
    },
    middleware: {
      onRequest: prepared.onRequest.length,
      onAttempt: prepared.onAttempt.length,
      onAttemptResponse: prepared.onAttemptResponse.length,
      onResponse: prepared.onResponse.length,
      onError: prepared.onError.length,
    },
  };
  return Object.freeze(inspection);
}

export function rememberSettings(resource: object, inspection: SettingsInspection): void {
  SNAPSHOTS.set(resource, inspection);
}

/**
 * Effective resource settings (collection, API, then resource). Operation legacy overrides are
 * not included. Headers are omitted. Functions are reported as present, not serialized.
 */
export function inspectSettings(resource: object): SettingsInspection {
  const found = SNAPSHOTS.get(resource);
  if (!found) {
    throw new ConfigError(
      "inspectSettings() expects a resource client created by defineApi() or defineApis().",
    );
  }
  return found;
}
