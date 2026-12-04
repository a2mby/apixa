import * as root from "apixa";
import * as coreFacade from "apixa/core";
import * as mockingFacade from "apixa/mocking";
import * as datasetsFacade from "apixa/mocking/datasets";
import * as nodeFacade from "apixa/mocking/node";
import * as core from "@apixa/core";
import * as mocking from "@apixa/mocking";
import { describe, expect, it } from "vitest";

/**
 * v3.0.0 removed the standalone mock-client API (ADR 003 amendment): `defineApi()` with an inline
 * `mock` is the only resource-definition path and `@apixa/mocking` is dataset infrastructure.
 * None of its runtime symbols may come back through any entry. (`pnpm check:api` repeats this on the
 * built declarations, where the removed types would show up too.)
 */
const RETIRED_VALUES = [
  "defineMockApi",
  "MockApiError",
  "MockingErrors",
  "InvalidSliceError",
] as const;

const entries: [string, object][] = [
  ["apixa", root],
  ["apixa/core", coreFacade],
  ["apixa/mocking", mockingFacade],
  ["apixa/mocking/datasets", datasetsFacade],
  ["apixa/mocking/node", nodeFacade],
  ["@apixa/core", core],
  ["@apixa/mocking", mocking],
];

describe("the standalone mock-client API stays removed", () => {
  it.each(entries)("%s does not export the retired runtime symbols", (_, module) => {
    for (const name of RETIRED_VALUES) {
      expect(module, name).not.toHaveProperty(name);
    }
  });

  it("keeps the dataset infrastructure that replaced it", () => {
    for (const name of ["listDatasetIds", "loadDataset"] as const) {
      expect(mockingFacade[name], name).toBeTypeOf("function");
    }
    expect(nodeFacade.listDatasets).toBeTypeOf("function");
    expect(datasetsFacade.users.length).toBeGreaterThan(0);
  });
});
