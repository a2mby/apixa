export {
  createResource,
  defineApi,
  defineApis,
  describeApi,
  inspectSettings,
  resetMock,
  mockFiles,
  validatePagination,
  resolvePagination,
  nextPageInput,
  previousPageInput,
  paginationContextKey,
} from "./api/index.js";
export type {
  ResolvedPagination,
  PaginationNavigation,
  PaginationNavOptions,
  ApiDescription,
  DeclarativeOperationDescription,
  ErrorSchemaDescription,
  FunctionOperationDescription,
  OperationDescription,
  OperationSchemas,
  ResourceDescription,
  WireHazards,
} from "./api/index.js";
export {
  OPERATION_METADATA,
  getOperationMetadata,
  createIdempotencyKey,
  prepareOperationQuery,
} from "./api/metadata.js";
export type { OperationMetadata } from "./api/metadata.js";
export type { SettingsInspection } from "./api/settings.js";

export {
  ApiError,
  NetworkError,
  HttpError,
  ParseError,
  ResponseShapeError,
  ValidationError,
  SchemaValidationError,
  TimeoutError,
  AbortError,
  ConfigError,
  SecurityError,
  TransformError,
  SerializationError,
  MockError,
  isApiError,
  isHttpError,
  isTimeoutError,
  isMockError,
} from "./errors/index.js";
export type { ApiErrorCode, MockErrorCode, SchemaPhase } from "./errors/index.js";

/** Standard Schema V1 detection, shared with schema-library integrations such as `apixa/validation`. */
export { isStandardSchema, emptyResponse } from "./schema/index.js";

export { createFetchTransport } from "./transport/index.js";

/** Transfer events: capability probe for opt-in progress (feature detection only). */
export { detectTransferSupport } from "./transfer/index.js";
export type { TransferSupport } from "./transfer/index.js";

/** Download metadata: parses a `Content-Disposition` header (pure; never throws). */
export { parseContentDisposition } from "./http/index.js";
export type { ContentDisposition } from "./http/index.js";

/** Retry helpers (pure; exported for custom `shouldRetry` policies and tests). */
export { computeBackoffMs, parseRetryAfter, isRetryableStatus } from "./request/index.js";

/** Shared in-memory mock engine (used by Core mocked resources and `@apixa/mocking`). */
export {
  MockStore,
  runBuiltin,
  normalizeMockSource,
  MOCK_DATASETS,
  isMockDatasetId,
  listMockDatasetIds,
  registerMockDatasetLoader,
} from "./mock/index.js";
export { mockFileFixture, mockFixtureRef } from "./mock/fixtures.js";
export type { MockFileFixture, MockFileFixtures, MockFixtureRef } from "./mock/fixtures.js";
export type { MockStorageOptions, MockFileFilter } from "./mock/files.js";
export { MockFileStorage, isMockFileRef } from "./mock/index.js";
export type {
  MockFileMeta,
  MockStoredFile,
  MockSource,
  MockDatasetLoader,
  BuiltinIntent,
  MockResult,
  PaginationMode,
} from "./mock/index.js";
export { applyResourceSliceToListResult } from "./utils/slice.js";

/** Operation selection shared with `@apixa/mocking`. */
export { expandOperations, BUILTIN_CONVENTIONS } from "./operation/index.js";

export { convertKey, transformKeys, KEY_CASES } from "./transform/index.js";

export type * from "./types/index.js";

export { createTransferControl } from "./transfer/control.js";
export type {
  AdvancedTransferConfig,
  AdvancedTransferOptions,
  AdvancedTransferFailure,
  TransferProtocol,
  TransferStepContext,
  TransferCheckpoint,
  TransferPart,
  TransferPartAck,
  TransferSnapshot,
  TransferControl,
  TransferSessionState,
  PresignedPolicy,
  PresignedRequest,
} from "./types/advanced-transfer.js";
