import type { InfiniteData, QueryKey, UseInfiniteQueryOptions } from "@tanstack/react-query";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { GeneratedInfiniteQueryOptions } from "../../packages/react/src/query-options.js";

type Page = { id: number };

describe("GeneratedInfiniteQueryOptions", () => {
  it("is written out, not derived from an instantiation of infiniteQueryOptions (#213)", () => {
    type Options = GeneratedInfiniteQueryOptions<Page, number, InfiniteData<Page, number>>;
    // Accepted wherever TanStack takes infinite query options.
    expectTypeOf<Options>().toExtend<
      UseInfiniteQueryOptions<Page, Error, InfiniteData<Page, number>, QueryKey, number>
    >();
    expect(true).toBe(true);
  });
});
