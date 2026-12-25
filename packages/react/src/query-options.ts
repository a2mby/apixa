import {
  infiniteQueryOptions,
  queryOptions,
  type DataTag,
  type GetNextPageParamFunction,
  type GetPreviousPageParamFunction,
  type InfiniteData,
  type QueryClient,
  type QueryFunction,
  type QueryFunctionContext,
  type QueryKey,
  type UndefinedInitialDataInfiniteOptions,
  type UseInfiniteQueryOptions,
  type UseQueryOptions,
} from "@tanstack/react-query";
import { prepareOperationQuery, SchemaValidationError } from "@apixa/core";
import {
  assertNoFullResponse,
  checkQueryKeyOwner,
  createResourceKeys,
  describeOperations,
  isPlainObject,
  resourceIdentity,
  type OperationInfo,
} from "@apixa/internal-shared";
import type {
  AsyncFn,
  InferListQuery,
  OperationParameters,
  ReadReturn,
  QueryOperationName,
} from "./types.js";

type QueryArguments<R, N extends keyof R> = OperationParameters<R, N>;

export type ResourceQueryNativeOptions<TRaw, TSelected = TRaw> = Omit<
  UseQueryOptions<TRaw, Error, TSelected>,
  "queryKey" | "queryFn" | "queryKeyHashFn"
> & {
  /** Resource root. Apixa appends list/detail/operation identity to this key. */
  queryKey: QueryKey;
  /** Optional environment or tenant prefix. */
  scope?: QueryKey;
  /**
   * For personal data. The key holds an opaque value instead of the arguments, so ids and filters do not
   * show in devtools, and `dehydrate()` leaves the entry out of the page. The entry is fetched again in the
   * browser. `queryKey` and `scope` are used as given.
   */
  sensitive?: boolean;
};

type Arguments<R, N extends keyof R> =
  QueryArguments<R, N> | ((context: QueryFunctionContext) => QueryArguments<R, N>);

type ArgumentSelection<R, N extends keyof R> =
  | {
      /** Exact Core argument tuple. All data-defining arguments become part of the cache key. */
      args: QueryArguments<R, N>;
      keyParts?: QueryKey;
    }
  | {
      /** Bind exact Core arguments, including a signal at the correct position. */
      args: (context: QueryFunctionContext) => QueryArguments<R, N>;
      /** Required because a function cannot be safely hashed as query identity. */
      keyParts: QueryKey;
    };

type OptionalArguments<R, N extends keyof R> =
  [] extends OperationParameters<R, N>
    ? { args?: QueryArguments<R, N>; keyParts?: QueryKey } | ArgumentSelection<R, N>
    : ArgumentSelection<R, N>;

/** `params` and `query` of `getAll`'s options, required when the operation requires them. */
type ListShorthand<R extends { getAll: AsyncFn }> =
  NonNullable<OperationParameters<R, "getAll">[0]> extends infer O
    ? O extends { params: unknown }
      ? { args?: undefined; keyParts?: QueryKey } & Pick<O, Extract<keyof O, "params" | "query">>
      : never
    : never;

export type DefaultResourceQueryOptions<
  R extends { getAll: AsyncFn },
  TSelected = ReadReturn<R, "getAll">,
> = ResourceQueryNativeOptions<ReadReturn<R, "getAll">, TSelected> &
  (
    | (OptionalArguments<R, "getAll"> & {
        operation?: undefined;
        /** Compatibility shorthand for the ordinary `getAll({ query })` call. */
        query?: InferListQuery<R>;
        params?: undefined;
      })
    /** A nested resource: `params` and `query` are the options of `getAll({ params, query })`. */
    | (ListShorthand<R> & { operation?: undefined })
  );

export type ExplicitResourceQueryOptions<
  R,
  N extends QueryOperationName<R>,
  TSelected = ReadReturn<R, N>,
> = ResourceQueryNativeOptions<ReadReturn<R, N>, TSelected> &
  OptionalArguments<R, N> & {
    operation: N;
    query?: N extends "getAll" ? InferListQuery<R & { getAll: AsyncFn }> : never;
  };

type DefinedData<T> = { initialData: T | (() => T) };
export type GeneratedQueryOptions<TRaw, TSelected = TRaw> = ReturnType<
  typeof queryOptions<TRaw, Error, TSelected>
> & { queryFn: QueryFunction<TRaw> };
export type GeneratedDefinedQueryOptions<TRaw, TSelected = TRaw> = GeneratedQueryOptions<
  TRaw,
  TSelected
> &
  DefinedData<TRaw>;

export function createResourceQueryOptions<
  R,
  const N extends QueryOperationName<R>,
  TSelected = ReadReturn<R, N>,
>(
  resource: R,
  options: { operation: N } & ExplicitResourceQueryOptions<R, NoInfer<N>, TSelected> &
    DefinedData<ReadReturn<R, N>>,
): GeneratedDefinedQueryOptions<ReadReturn<R, N>, TSelected>;
export function createResourceQueryOptions<
  R,
  const N extends QueryOperationName<R>,
  TSelected = ReadReturn<R, N>,
>(
  resource: R,
  options: { operation: N } & ExplicitResourceQueryOptions<R, NoInfer<N>, TSelected>,
): GeneratedQueryOptions<ReadReturn<R, N>, TSelected>;
export function createResourceQueryOptions<
  R extends { getAll: AsyncFn },
  TSelected = ReadReturn<R, "getAll">,
>(
  resource: R,
  options: DefaultResourceQueryOptions<R, TSelected> & DefinedData<ReadReturn<R, "getAll">>,
): GeneratedDefinedQueryOptions<ReadReturn<R, "getAll">, TSelected>;
export function createResourceQueryOptions<
  R extends { getAll: AsyncFn },
  TSelected = ReadReturn<R, "getAll">,
>(
  resource: R,
  options: DefaultResourceQueryOptions<R, TSelected>,
): GeneratedQueryOptions<ReadReturn<R, "getAll">, TSelected>;
export function createResourceQueryOptions(
  resource: object,
  options: RuntimeQueryOptions,
): GeneratedQueryOptions<unknown> {
  return buildResourceQueryOptions(resource, options);
}

/** Shared runtime engine; public callers use the typed createResourceQueryOptions overloads. */
export function buildResourceQueryOptions(
  resource: object,
  options: RuntimeQueryOptions,
): GeneratedQueryOptions<unknown> {
  if (Object.prototype.hasOwnProperty.call(options, "readOperations")) {
    throw new Error("readOperations was removed; declare readOnly: true on the Core operation.");
  }
  const {
    queryKey,
    scope,
    operation = "getAll",
    args,
    keyParts,
    query,
    params,
    sensitive,
    ...nativeOptions
  } = options;
  if (!Array.isArray(queryKey) || queryKey.length === 0) {
    throw new Error("Resource query requires a non-empty queryKey.");
  }
  const run = (resource as Record<string, unknown>)[operation];
  if (typeof run !== "function") {
    throw new Error(`Resource has no ${operation} operation.`);
  }
  const info = describeOperations(resource).get(operation)!;
  if (info.kind !== "read") {
    throw new Error(`Operation ${operation} is not a read; declare readOnly: true in Core.`);
  }
  // `signature: "declared"` keeps the name only: such a `getById` has no identifier argument.
  const isDetail = operation === "getById" && info.builtin;
  if (typeof args === "function" && keyParts === undefined) {
    throw new Error("Argument-builder queries require keyParts.");
  }
  if (query !== undefined && args !== undefined) {
    throw new Error("Use either query or args for getAll; combining them is ambiguous.");
  }
  if (params !== undefined && (args !== undefined || operation !== "getAll")) {
    throw new Error("params is the shorthand of getAll; put it in args for another call.");
  }
  const shorthand = {
    ...(params === undefined ? {} : { params }),
    ...(query === undefined ? {} : { query }),
  };
  const declaredArgs = Array.isArray(args)
    ? args
    : query === undefined && params === undefined
      ? undefined
      : info.optionsIndex === null
        ? [shorthand]
        : withOptions([], info, shorthand);
  if (declaredArgs) assertNoFullResponse(declaredArgs, info);
  // An operation with a `schema.query` sends the parsed query, so the cache key and the call use it too.
  const staticArgs = declaredArgs
    ? withPreparedQuery(resource, operation, info, declaredArgs)
    : undefined;
  const preparedQuery =
    query === undefined ? undefined : listQueryOf(normalizeIdentity(staticArgs ?? [], info), info);
  if (keyParts !== undefined) guardKeyParts(keyParts, presignedUrlIn(staticArgs, info));

  checkQueryKeyOwner(resource, queryKey, scope);
  const keys = createResourceKeys({ queryKey, scope, sensitive, resource });
  const identity = keyParts ?? normalizeIdentity(staticArgs ?? [], info);
  let generatedKey: QueryKey;
  if (operation === "getAll") {
    const listQuery =
      query !== undefined && params === undefined
        ? (preparedQuery ?? query)
        : listQueryOf(identity, info);
    generatedKey =
      keyParts !== undefined
        ? keys.list(keyParts)
        : identity.length === 0
          ? keys.list()
          : listQuery !== undefined
            ? keys.list(listQuery)
            : keys.list(identity);
  } else if (isDetail) {
    generatedKey = keys.detail(identity[0], identity.slice(1));
  } else {
    generatedKey = keys.operation(operation, identity);
  }

  const missingDetailId =
    isDetail && typeof args !== "function" && missingIdentifier(staticArgs?.[0]);
  const enabled = missingDetailId ? false : nativeOptions.enabled;

  return queryOptions({
    ...nativeOptions,
    enabled,
    queryKey: generatedKey,
    queryFn: (context) => {
      const callArgs = typeof args === "function" ? args(context) : (staticArgs ?? []);
      if (isDetail && missingIdentifier(callArgs[0])) {
        throw new Error("getById requires a valid identifier.");
      }
      assertNoFullResponse(callArgs, info);
      const bound =
        typeof args === "function"
          ? callArgs
          : withOptions(callArgs, info, { signal: bindSignal(callArgs, info, context.signal) });
      return callRead(run, resource, info, bound, context);
    },
  }) as GeneratedQueryOptions<unknown>;
}

export type RuntimeQueryOptions = ResourceQueryNativeOptions<unknown> & {
  operation?: string;
  args?: readonly unknown[] | ((context: QueryFunctionContext) => readonly unknown[]);
  keyParts?: QueryKey;
  query?: unknown;
  params?: unknown;
};

/** Per client with an `ApixaProvider identity`: aborted when that identity ends. */
export const sessionEnd = new WeakMap<object, AbortController>();

/**
 * Tie a write to the identity that started it. Otherwise Core could repeat it after a `401` or `503`
 * with the token of the next user.
 */
export function runInSession(
  run: AsyncFn,
  values: readonly unknown[],
  info: OperationInfo | undefined,
  client: object | undefined,
): Promise<unknown> {
  const signal = client && sessionEnd.get(client)?.signal;
  if (!signal || !info) return run(...values);
  if (info.optionsIndex !== null)
    return run(...withOptions(values, info, { signal: bindSignal(values, info, signal) }));
  const bind = Reflect.get(run, Symbol.for("apixa.bind")) as
    ((signal: AbortSignal) => AsyncFn) | undefined;
  return (bind?.(signal) ?? run)(...values);
}

/** Does this TanStack `retry` setting send a failed request again? */
export function retries(retry: unknown): boolean {
  return retry !== undefined && retry !== false && retry !== 0;
}

/**
 * Edition "next": one owner of retries (F-055). When TanStack repeats the call, Core sends it once,
 * so the attempts do not multiply. A `retry` in the call's own options is explicit and stays.
 */
export function withoutCoreRetry(
  resource: object,
  info: OperationInfo,
  values: readonly unknown[],
): readonly unknown[] {
  const index = info.optionsIndex;
  if (index === null || resourceIdentity(resource)?.key === undefined) return values;
  const current = values[index];
  if (isPlainObject(current) && current.retry !== undefined) return values;
  return withOptions(values, info, { retry: false });
}

/** Run a read for the cache. TanStack refuses `undefined` as data, so "no content" is cached as `null`. */
async function callRead(
  run: unknown,
  resource: object,
  info: OperationInfo,
  values: readonly unknown[],
  context: Pick<QueryFunctionContext, "client" | "queryKey">,
): Promise<unknown> {
  const query = context.client?.getQueryCache().find({ queryKey: context.queryKey, exact: true });
  // TanStack's own default: 3 in a browser, none on a server.
  const retry = query && (query.options.retry ?? typeof window !== "undefined");
  const args = retries(retry) ? withoutCoreRetry(resource, info, values) : values;
  const data = await (run as (...values: unknown[]) => Promise<unknown>)(...args);
  return data === undefined ? null : data;
}

/** A signal that aborts when any of the given signals does (`AbortSignal.any` where available). */
function anySignal(signals: readonly AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === "function") return AbortSignal.any([...signals]);
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      break;
    }
    signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

/**
 * TanStack's query signal, combined with a signal the caller put in the call options: aborting
 * either one cancels the request (a caller's signal must never be silently replaced).
 */
function bindSignal(
  values: readonly unknown[],
  info: OperationInfo,
  tanstack: AbortSignal,
): AbortSignal {
  const index = info.optionsIndex;
  const current = index === null ? undefined : values[index];
  const own = isPlainObject(current) ? current.signal : undefined;
  return own instanceof AbortSignal ? anySignal([own, tanstack]) : tanstack;
}

/**
 * `args` with the options `query` replaced by the operation's parsed query (`schema.query`), so keys
 * describe the request that is really sent. A query that fails its schema keeps its raw form: the call
 * itself then rejects with the `SchemaValidationError` like any other failed query.
 */
function withPreparedQuery(
  resource: object,
  operation: string,
  info: OperationInfo,
  args: readonly unknown[],
): readonly unknown[] {
  const index = info.optionsIndex;
  if (index === null) return args;
  const options = args[index];
  if (!isPlainObject(options) || options.query === undefined) return args;
  try {
    const prepared = prepareOperationQuery(resource, operation, options.query);
    if (prepared === options.query) return args;
    const result = [...args];
    result[index] = { ...options, query: prepared };
    return result;
  } catch (error) {
    if (error instanceof SchemaValidationError) return args;
    throw error;
  }
}

/**
 * Merge `extra` into Core's `RequestOptions` slot at its known position. Never touches functions
 * whose signature Core doesn't own (`optionsIndex: null`), nor a slot holding a non-object.
 */
export function withOptions(
  values: readonly unknown[],
  info: OperationInfo,
  extra: Record<string, unknown>,
): unknown[] {
  const index = info.optionsIndex;
  if (index === null) return [...values];
  const current = values[index];
  if (current !== undefined && !isPlainObject(current)) return [...values];
  const result = [...values];
  while (result.length < index) result.push(undefined);
  result[index] = { ...(current ?? {}), ...extra };
  return result;
}

/** Same bound for the binary walk and the presigned-URL walk. */
const IDENTITY_WALK_DEPTH = 16;

/** Bytes, forms and streams: their content is never a cache key. */
const BINARY_KINDS = [
  "Blob",
  "ArrayBuffer",
  "SharedArrayBuffer",
  "DataView",
  "FormData",
  "ReadableStream",
];

/** Built-ins whose state lives in internal slots: `JSON.stringify` writes `{}` for every instance. */
const OPAQUE_KINDS = [
  "URLSearchParams",
  "Map",
  "Set",
  "WeakMap",
  "WeakSet",
  "Headers",
  "Request",
  "Response",
];

/** The first of `names` (globals this runtime has) that `value` is an instance of. */
const kindOf = (value: object, names: readonly string[]) =>
  names.find((name) => {
    const type = (globalThis as Record<string, unknown>)[name];
    return typeof type === "function" && value instanceof type;
  });

/** A typed array holds only numbers: nothing to find inside, so the walk does not visit each one. */
const isTypedArray = (value: object) => ArrayBuffer.isView(value) && !(value instanceof DataView);

/**
 * TanStack hashes a query key with `JSON.stringify`, which turns every value above into `{}`: two
 * different files, maps or requests would share one cache entry and silently return each other's
 * data. Refuse them in a generated identity and in `keyParts` instead (bounded, cycle-safe walk).
 * Plain values, arrays, `Date`s, class instances with fields, values with `toJSON`, and typed arrays
 * (hashed by content) are unchanged.
 */
function assertNoBinaryIdentity(identity: readonly unknown[]): void {
  const seen = new Set<object>();
  const walk = (value: unknown, depth: number): [string, boolean] | undefined => {
    if (value === null || typeof value !== "object") return undefined;
    const binary = kindOf(value, BINARY_KINDS);
    if (binary) return [binary === "Blob" ? "Blob/File" : binary, true];
    const opaque = kindOf(value, OPAQUE_KINDS);
    if (opaque) return [opaque, false];
    if (isTypedArray(value) || depth > IDENTITY_WALK_DEPTH || seen.has(value)) return undefined;
    seen.add(value);
    for (const child of Array.isArray(value) ? value : Object.values(value)) {
      const found = walk(child, depth + 1);
      if (found) return found;
    }
    return undefined;
  };
  const found = walk(identity, 0);
  if (!found) return;
  const [name, binary] = found;
  throw new Error(
    `A ${name} cannot be part of a query's identity: it would hash like {} and share one cache entry with every other value. ` +
      (binary
        ? "Send files with a mutation, or give the query an explicit identity with `keyParts`."
        : "Pass a plain value instead (`[...set]`, `params.toString()`), or give the query an explicit identity with `keyParts`."),
  );
}

/**
 * Data-defining identity: exact arguments minus transport-only request controls (`signal`,
 * `timeout`, `retry`, `idempotencyKey`, `onTransfer`, `transfer`, `maxResponseSize`, `headers`,
 * and `meta`), with an empty options object and trailing `undefined`s dropped so equivalent calls
 * share one cache entry. Per-call headers and meta still go out on the request; they are not
 * identity, so a credential cannot become a cache key or a dehydrated payload. Put a non-secret
 * variant (locale, tenant, flag) in `scope` or `keyParts`. `params` and `query` stay.
 */
export function normalizeIdentity(values: readonly unknown[], info: OperationInfo): unknown[] {
  const result = [...values];
  const index = info.optionsIndex;
  if (index !== null && isPlainObject(result[index])) {
    if ((result[index] as Record<string, unknown>).presigned !== undefined)
      throw new Error("Presigned queries require explicit keyParts without signed URLs.");
    const {
      signal: _signal,
      timeout: _timeout,
      retry: _retry,
      idempotencyKey: _idempotencyKey,
      onTransfer: _onTransfer,
      transfer: _transfer,
      maxResponseSize: _maxResponseSize,
      headers: _headers,
      meta: _meta,
      ...rest
    } = result[index] as Record<string, unknown>;
    result[index] = Object.keys(rest).length === 0 ? undefined : rest;
  }
  while (result.length > 0 && result[result.length - 1] === undefined) result.pop();
  assertNoBinaryIdentity(result);
  return result;
}

/**
 * `keyParts` replaces generated identity, so it must pass the same binary check. A presigned URL
 * copied into those parts would also become the cache key. Only the URL on this call is refused.
 */
function guardKeyParts(keyParts: QueryKey, signedUrl?: string): void {
  assertNoBinaryIdentity(keyParts);
  if (signedUrl !== undefined && containsExactString(keyParts, signedUrl)) {
    throw new Error("Presigned queries require explicit keyParts without signed URLs.");
  }
}

function presignedUrlIn(
  values: readonly unknown[] | undefined,
  info: OperationInfo,
): string | undefined {
  if (values === undefined || info.optionsIndex === null) return undefined;
  const options = values[info.optionsIndex];
  if (!isPlainObject(options)) return undefined;
  const presigned = options.presigned;
  if (!isPlainObject(presigned) || typeof presigned.url !== "string") return undefined;
  return presigned.url;
}

function containsExactString(value: unknown, target: string): boolean {
  const seen = new Set<object>();
  const walk = (current: unknown, depth: number): boolean => {
    if (typeof current === "string") return current === target;
    if (current === null || typeof current !== "object") return false;
    if (depth > IDENTITY_WALK_DEPTH || seen.has(current)) return false;
    seen.add(current);
    for (const child of Array.isArray(current) ? current : Object.values(current)) {
      if (walk(child, depth + 1)) return true;
    }
    return false;
  };
  return walk(value, 0);
}

/** `getAll({ query })` with nothing else keeps the compatible `[..., "list", query]` key. */
function listQueryOf(identity: readonly unknown[], info: OperationInfo): unknown {
  if (info.optionsIndex !== 0 || identity.length !== 1) return undefined;
  const options = identity[0];
  if (!isPlainObject(options)) return undefined;
  const keys = Object.keys(options);
  return keys.length === 1 && keys[0] === "query" ? options.query : undefined;
}

function missingIdentifier(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const parts = Object.values(value);
    return (
      parts.length === 0 || parts.some((part) => part === undefined || part === null || part === "")
    );
  }
  return false;
}

// ---------------------------------------------------------------------------------------------
// Infinite queries
// ---------------------------------------------------------------------------------------------

/** List query bag of an operation (`getAll`'s `query`); other reads take it through `args`. */
type QueryBagOf<R, N extends keyof R> =
  OperationParameters<R, N> extends readonly [(infer O)?, ...unknown[]]
    ? NonNullable<O> extends { query?: infer Q }
      ? Q
      : never
    : never;

type PageArguments<R, N extends keyof R, TPageParam> =
  | {
      /** Query parameters for one page (merged into Core's `RequestOptions.query`). */
      query: (pageParam: TPageParam) => QueryBagOf<R, N>;
      args?: never;
    }
  | {
      /** Exact Core arguments for one page. Bind `context.signal` yourself if you need it. */
      args: (pageParam: TPageParam, context: QueryFunctionContext) => OperationParameters<R, N>;
      query?: never;
    }
  | ([] extends OperationParameters<R, N> ? { query?: never; args?: never } : never);

/** Paging config of an infinite resource query (native TanStack semantics). */
export type ResourceInfiniteConfig<R, N extends keyof R, TPageParam> = {
  initialPageParam: TPageParam;
  getNextPageParam: GetNextPageParamFunction<TPageParam, ReadReturn<R, N>>;
  getPreviousPageParam?: GetPreviousPageParamFunction<TPageParam, ReadReturn<R, N>>;
  /** Native `maxPages`: older pages are dropped from the cache entry. */
  maxPages?: number;
} & PageArguments<R, N, TPageParam>;

/** Native infinite options except the ones Apixa derives (key, function, paging). */
export type ResourceInfiniteNativeOptions<TPage, TPageParam, TSelected> = Omit<
  UseInfiniteQueryOptions<TPage, Error, TSelected, QueryKey, TPageParam>,
  | "queryKey"
  | "queryFn"
  | "queryKeyHashFn"
  | "initialPageParam"
  | "getNextPageParam"
  | "getPreviousPageParam"
  | "maxPages"
>;

export type ResourceInfiniteQueryOptions<
  R,
  N extends QueryOperationName<R>,
  TPageParam,
  TSelected = InfiniteData<ReadReturn<R, N>, TPageParam>,
> = ResourceInfiniteNativeOptions<ReadReturn<R, N>, TPageParam, TSelected> & {
  /** Resource root, shared with the other hooks. */
  queryKey: QueryKey;
  scope?: QueryKey;
  /** For personal data: an opaque key, left out by `dehydrate()`. */
  sensitive?: boolean;
  /** The read that loads one page. Default `getAll`. */
  operation?: N;
  /**
   * Extra cache identity for this infinite list (filters that change the results). The page
   * parameter is never part of the key.
   */
  keyParts?: QueryKey;
  infinite: ResourceInfiniteConfig<R, N, TPageParam>;
};

/**
 * What `infiniteQueryOptions` returns for these types, written out. `ReturnType<typeof
 * infiniteQueryOptions<…>>` cannot be used: newer `@tanstack/react-query` releases add overloads whose
 * third type parameter is constrained to a `unique symbol`, so an instantiation expression with a
 * data type there no longer compiles in the published declarations.
 */
export type GeneratedInfiniteQueryOptions<TPage, TPageParam, TSelected> =
  UndefinedInitialDataInfiniteOptions<TPage, Error, TSelected, QueryKey, TPageParam> & {
    queryKey: DataTag<QueryKey, InfiniteData<TPage>, Error>;
  };

/**
 * Hook-free native `infiniteQueryOptions` for a read: use with `useInfiniteQuery`,
 * `useSuspenseInfiniteQuery`, `queryClient.prefetchInfiniteQuery`, or `fetchInfiniteQuery`.
 */
export function createResourceInfiniteQueryOptions<
  R,
  const N extends QueryOperationName<R> = "getAll" & QueryOperationName<R>,
  TPageParam = unknown,
  TSelected = InfiniteData<ReadReturn<R, N>, TPageParam>,
>(
  resource: R,
  options: ResourceInfiniteQueryOptions<R, N, TPageParam, TSelected>,
): GeneratedInfiniteQueryOptions<ReadReturn<R, N>, TPageParam, TSelected> {
  return buildResourceInfiniteQueryOptions(
    resource as object,
    options as unknown as RuntimeInfiniteQueryOptions,
  ) as unknown as GeneratedInfiniteQueryOptions<ReadReturn<R, N>, TPageParam, TSelected>;
}

export type RuntimeInfiniteConfig = {
  initialPageParam: unknown;
  getNextPageParam: (...args: never[]) => unknown;
  getPreviousPageParam?: (...args: never[]) => unknown;
  maxPages?: number;
  query?: (pageParam: unknown) => unknown;
  args?: (pageParam: unknown, context: QueryFunctionContext) => readonly unknown[];
};

export type RuntimeInfiniteQueryOptions = Omit<ResourceQueryNativeOptions<unknown>, "enabled"> & {
  operation?: string;
  keyParts?: QueryKey;
  infinite: RuntimeInfiniteConfig;
  [native: string]: unknown;
};

/** Shared runtime engine for the infinite hook mode, prefetching, and the hook-free factory. */
export function buildResourceInfiniteQueryOptions(
  resource: object,
  options: RuntimeInfiniteQueryOptions,
): GeneratedInfiniteQueryOptions<unknown, unknown, unknown> {
  const {
    queryKey,
    scope,
    sensitive,
    operation = "getAll",
    keyParts,
    infinite,
    ...nativeOptions
  } = options;
  for (const removed of ["args", "query", "params"] as const) {
    if (Object.prototype.hasOwnProperty.call(options, removed)) {
      throw new Error(
        removed === "params"
          ? "Infinite queries take params inside infinite: { args: (pageParam) => [{ params, query }] }."
          : `Infinite queries take ${removed} inside infinite: { ${removed}: (pageParam) => … }.`,
      );
    }
  }
  if (!Array.isArray(queryKey) || queryKey.length === 0) {
    throw new Error("Resource query requires a non-empty queryKey.");
  }
  if (!infinite || typeof infinite !== "object") {
    throw new Error("Infinite resource query requires an infinite config.");
  }
  if (!Object.prototype.hasOwnProperty.call(infinite, "initialPageParam")) {
    throw new Error("infinite.initialPageParam is required (use null or 0 for the first page).");
  }
  if (typeof infinite.getNextPageParam !== "function") {
    throw new Error("infinite.getNextPageParam must be a function.");
  }
  if (infinite.query !== undefined && infinite.args !== undefined) {
    throw new Error("Use either infinite.query or infinite.args; combining them is ambiguous.");
  }
  const run = (resource as Record<string, unknown>)[operation];
  if (typeof run !== "function") throw new Error(`Resource has no ${operation} operation.`);
  const info = describeOperations(resource).get(operation)!;
  if (info.kind !== "read") {
    throw new Error(`Operation ${operation} is not a read; declare readOnly: true in Core.`);
  }
  if (infinite.query !== undefined && info.optionsIndex !== 0) {
    if (info.optionsIndex === null && operation !== "getAll") {
      throw new Error(
        `infinite.query needs Core's RequestOptions slot; ${operation} has a signature Core does not own — use infinite.args.`,
      );
    }
    if (info.optionsIndex !== null) {
      throw new Error(
        `infinite.query only applies when RequestOptions is the first argument of ${operation}; use infinite.args.`,
      );
    }
  }
  // Page arguments are a function. Do not call them just to look for a signed URL.
  if (keyParts !== undefined) guardKeyParts(keyParts);
  checkQueryKeyOwner(resource, queryKey, scope);
  const keys = createResourceKeys({ queryKey, scope, sensitive, resource });
  const { query: pageQuery, args: pageArgs, initialPageParam, maxPages } = infinite;

  return infiniteQueryOptions({
    ...nativeOptions,
    queryKey: keys.infinite(operation, keyParts ?? []),
    initialPageParam,
    getNextPageParam: infinite.getNextPageParam as GetNextPageParamFunction<unknown, unknown>,
    getPreviousPageParam: infinite.getPreviousPageParam as
      GetPreviousPageParamFunction<unknown, unknown> | undefined,
    ...(maxPages === undefined ? {} : { maxPages }),
    queryFn: (context: QueryFunctionContext<QueryKey, unknown>) => {
      const pageParam = context.pageParam;
      let callArgs: unknown[];
      if (pageArgs) {
        callArgs = [...pageArgs(pageParam, context)];
      } else {
        const query = pageQuery?.(pageParam);
        const extra: Record<string, unknown> = { signal: context.signal };
        if (query !== undefined) extra.query = query;
        callArgs =
          info.optionsIndex === null
            ? query === undefined
              ? []
              : [{ query }]
            : withOptions([], info, extra);
      }
      assertNoFullResponse(callArgs, info);
      return callRead(run, resource, info, callArgs, context);
    },
  } as never) as unknown as GeneratedInfiniteQueryOptions<unknown, unknown, unknown>;
}

export type PrefetchResourceOptions = {
  /**
   * Reject when the read fails (`fetchQuery`), so a Server Component can call `notFound()`. By default the
   * failure is swallowed like in TanStack's `prefetchQuery`, and the browser fetches again.
   */
  throwOnError?: boolean;
};

/**
 * Server-safe prefetch (no React): `queryClient.prefetchQuery` with exactly the key and function
 * `useResourceQuery` uses for the same options. Use a request-scoped QueryClient on the server.
 */
export function prefetchResourceQuery<R, const N extends QueryOperationName<R>>(
  client: QueryClient,
  resource: R,
  options: { operation: N } & ExplicitResourceQueryOptions<R, NoInfer<N>>,
  prefetch?: PrefetchResourceOptions,
): Promise<void>;
export function prefetchResourceQuery<R extends { getAll: AsyncFn }>(
  client: QueryClient,
  resource: R,
  options: DefaultResourceQueryOptions<R>,
  prefetch?: PrefetchResourceOptions,
): Promise<void>;
export function prefetchResourceQuery(
  client: QueryClient,
  resource: object,
  options: RuntimeQueryOptions,
  prefetch?: PrefetchResourceOptions,
): Promise<void> {
  const built = buildResourceQueryOptions(resource, options);
  return prefetch?.throwOnError
    ? client.fetchQuery(built).then(() => undefined)
    : client.prefetchQuery(built);
}

/** Server-safe `prefetchInfiniteQuery` for the infinite mode of `useResourceQuery`. */
export function prefetchResourceInfiniteQuery<
  R,
  const N extends QueryOperationName<R> = "getAll" & QueryOperationName<R>,
  TPageParam = unknown,
>(
  client: QueryClient,
  resource: R,
  options: ResourceInfiniteQueryOptions<R, N, TPageParam> & {
    /** Pages to prefetch (native `pages`). Default 1. */
    pages?: number;
  },
  prefetch?: PrefetchResourceOptions,
): Promise<void> {
  const { pages, ...rest } = options as RuntimeInfiniteQueryOptions & { pages?: number };
  const built = {
    ...(buildResourceInfiniteQueryOptions(resource as object, rest) as object),
    ...(pages === undefined ? {} : { pages }),
  } as never;
  return prefetch?.throwOnError
    ? client.fetchInfiniteQuery(built).then(() => undefined)
    : client.prefetchInfiniteQuery(built);
}
