/**
 * Browser-safe public surface.
 *
 * Core `defineApi` resources accept `mock: "<dataset-id>" | records | provider` directly; Core
 * uses `@apixa/mocking/register` to opt in to the lazy named-dataset loader.
 *
 * Node filesystem loaders live at `@apixa/mocking/node`; typed records at `@apixa/mocking/datasets`.
 */

/** The virtual file store of mocked Core resources (see `mockFiles(api)`). */
export { mockFiles, isMockFileRef, MockFileStorage } from "@apixa/core";
export type { MockFileMeta, MockStoredFile } from "@apixa/core";
export type { DatasetId } from "./catalog.js";
export { listDatasetIds } from "./catalog.js";
export { loadDataset } from "./loader.js";

export type {
  Dataset,
  DatasetFieldSchema,
  DatasetListItem,
  DatasetMeta,
  DatasetResourceHint,
  DatasetSchema,
} from "./types.js";

export { mockFileFixture, mockFixtureRef } from "@apixa/core";
export type {
  MockFileFixture,
  MockFileFixtures,
  MockFixtureRef,
  MockStorageOptions,
  MockFileFilter,
} from "@apixa/core";
