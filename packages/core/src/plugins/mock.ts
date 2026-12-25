import {
  finalizeMockResponse,
  MockFileStorage,
  MockStore,
  normalizeMockSource,
  paginateList,
  routeToIntent,
  runBuiltin,
  runMockHandler,
  runMockWithFiles,
} from "../mock/index.js";
import { attachMockFiles, runManagedMock } from "../mock/transaction.js";
import type { ApixaPlugin } from "./capabilities.js";

/** @internal */
export const mockEngine = {
  MockStore,
  MockFileStorage,
  normalizeMockSource,
  attachMockFiles,
  runManagedMock,
  runMockHandler,
  runMockWithFiles,
  runBuiltin,
  routeToIntent,
  paginateList,
  finalizeMockResponse,
};

/** Mocked resources: the `mock` option of a resource and of an operation. */
export const mock: ApixaPlugin = { name: "mock", capabilities: { mock: mockEngine } };

export { mockFiles, resetMock } from "../api/reset.js";
