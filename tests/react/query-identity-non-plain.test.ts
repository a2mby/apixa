import { defineApi } from "@apixa/core";
import { QueryClient, hashKey } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { createFetchTransport } from "../../packages/core/src/transport/fetch.js";
import {
  createResourceInfiniteQueryOptions,
  createResourceQueryOptions,
  prefetchResourceQuery,
} from "../../packages/react/src/advanced.js";

/**
 * INT-002: TanStack hashes query keys with `JSON.stringify`. Every value below serializes to `{}`,
 * so two different instances used to produce the same cache key and silently return each other's
 * data. A generated identity (`args`, the `query` shorthand) and an explicit `keyParts` must refuse
 * them alike, at any depth, before a key is built.
 */

const fetchImpl = (async () =>
  new Response("[]", { headers: { "content-type": "application/json" } })) as typeof fetch;
const api = defineApi<{ docs: { id: string } }>()({
  baseURL: "https://x.dev/v1",
  transport: createFetchTransport(fetchImpl),
  resources: {
    docs: {
      path: "/docs",
      operations: {
        lookup: {
          kind: "read",
          run: async (ctx: { request: (init: object) => Promise<unknown> }, probe: unknown) => {
            void probe;
            return ctx.request({ path: "/lookup" });
          },
        },
      },
    },
  },
});

/** Two different instances of each type that `JSON.stringify` turns into the same `{}`. */
const collapsing: Array<[string, () => unknown, () => unknown]> = [
  ["DataView", () => new DataView(new ArrayBuffer(4)), () => new DataView(new ArrayBuffer(8))],
  ["SharedArrayBuffer", () => new SharedArrayBuffer(4), () => new SharedArrayBuffer(8)],
  ["URLSearchParams", () => new URLSearchParams("a=1"), () => new URLSearchParams("b=2")],
  ["Map", () => new Map([["a", 1]]), () => new Map([["b", 2]])],
  ["Set", () => new Set([1]), () => new Set([2])],
  ["WeakMap", () => new WeakMap([[{}, 1]]), () => new WeakMap()],
  ["WeakSet", () => new WeakSet([{}]), () => new WeakSet()],
  ["Headers", () => new Headers({ a: "1" }), () => new Headers({ b: "2" })],
  ["Request", () => new Request("https://a.dev/1"), () => new Request("https://a.dev/2")],
  ["Response", () => new Response("one"), () => new Response("two")],
];

const viaArgs = (value: unknown) =>
  createResourceQueryOptions(api.docs, {
    queryKey: ["d"],
    operation: "lookup",
    args: [value],
  } as never);
const viaKeyParts = (value: unknown) =>
  createResourceQueryOptions(api.docs, {
    queryKey: ["d"],
    operation: "lookup",
    args: () => [undefined],
    keyParts: [value],
  } as never);
const viaInfiniteKeyParts = (value: unknown) =>
  createResourceInfiniteQueryOptions(api.docs, {
    queryKey: ["d"],
    keyParts: [value],
    infinite: { initialPageParam: 0, getNextPageParam: () => undefined },
  } as never);
const viaListQuery = (value: unknown) =>
  createResourceQueryOptions(api.docs, { queryKey: ["d"], query: { filter: value } } as never);

const placements: Array<[string, (value: unknown) => unknown]> = [
  ["top level", (value) => value],
  ["inside an object", (value) => ({ filter: { by: value } })],
  ["inside an array", (value) => [1, [value]]],
];

const locations: Array<[string, (value: unknown) => unknown]> = [
  ["args", viaArgs],
  ["keyParts", viaKeyParts],
  ["infinite keyParts", viaInfiniteKeyParts],
];

describe("INT-002: values that hash like {} never become query identity", () => {
  it.each(collapsing)("%s: two different instances really do hash alike", (_name, a, b) => {
    expect(hashKey([a()])).toBe(hashKey([b()]));
  });

  describe.each(locations)("in %s", (_location, build) => {
    describe.each(placements)("%s", (_placement, place) => {
      it.each(collapsing)("%s is refused, naming the type and the fix", (name, a, b) => {
        for (const make of [a, b]) {
          expect(() => build(place(make()))).toThrow(
            new RegExp(`A ${name} cannot be part of a query's identity`),
          );
          expect(() => build(place(make()))).toThrow(/keyParts/);
        }
      });
    });
  });

  it.each(collapsing)("%s in the getAll query shorthand is refused too", (name, a) => {
    expect(() => viaListQuery(a())).toThrow(new RegExp(`A ${name} cannot be part`));
  });

  it("prefetch uses the same guard (thrown while building its options, like a Blob)", () => {
    expect(() =>
      prefetchResourceQuery(new QueryClient(), api.docs, {
        queryKey: ["d"],
        operation: "lookup",
        args: [new Map([["a", 1]])],
      } as never),
    ).toThrow(/A Map cannot be part/);
  });

  it("a subclass is refused like its base", () => {
    class Tags extends Set<string> {}
    expect(() => viaArgs(new Tags(["a"]))).toThrow(/A Set cannot be part/);
  });
});

describe("INT-002: supported identity values keep their exact keys", () => {
  it.each<[string, unknown]>([
    ["string", "a"],
    ["number", 1],
    ["boolean", true],
    ["null", null],
    ["plain object", { a: 1, b: { c: [1, "x", null] } }],
    ["null-prototype object", Object.assign(Object.create(null), { a: 1 })],
    ["array", [1, 2, [3]]],
    ["Date", new Date(0)],
  ])("%s: is written into the key as it is (args)", (_name, value) => {
    expect(viaArgs(value).queryKey).toEqual(["d", "docs:/docs", "operation", "lookup", value]);
  });

  it("a class instance with fields still hashes by its fields", () => {
    class Point {
      constructor(
        readonly x: number,
        readonly y: number,
      ) {}
    }
    const a = viaArgs(new Point(1, 2));
    const b = viaArgs(new Point(3, 4));
    expect(hashKey(a.queryKey)).not.toBe(hashKey(b.queryKey));
  });

  it("a value with its own toJSON keeps it", () => {
    const money = (cents: number) => ({ __proto__: { toJSON: () => `${cents}c` } }) as object;
    expect(hashKey(viaArgs(money(1)).queryKey)).not.toBe(hashKey(viaArgs(money(2)).queryKey));
  });

  it("INT-004 compatibility: typed arrays and Buffer are still accepted and hashed by content", () => {
    const a = viaArgs(new Uint8Array([1, 2]));
    const b = viaArgs(new Uint8Array([3, 4]));
    expect(hashKey(a.queryKey)).toBe('["d","docs:/docs","operation","lookup",{"0":1,"1":2}]');
    expect(hashKey(a.queryKey)).not.toBe(hashKey(b.queryKey));
    expect(hashKey(viaArgs(new Float64Array([1.5])).queryKey)).toBe(
      '["d","docs:/docs","operation","lookup",{"0":1.5}]',
    );
    expect(hashKey(viaArgs(Buffer.from("a")).queryKey)).not.toBe(
      hashKey(viaArgs(Buffer.from("b")).queryKey),
    );
    expect(() => viaKeyParts(new Uint8Array([1]))).not.toThrow();
  });

  it("the existing binary refusals and their messages are unchanged", () => {
    expect(() => viaArgs(new Blob(["x"]))).toThrow(/A Blob\/File cannot be part/);
    expect(() => viaArgs(new ArrayBuffer(1))).toThrow(/An? ArrayBuffer cannot be part/);
    expect(() => viaArgs(new FormData())).toThrow(/A FormData cannot be part/);
    expect(() => viaArgs(new ReadableStream())).toThrow(/A ReadableStream cannot be part/);
  });

  it("transport-only options are still dropped before the guard (a Headers there is fine)", () => {
    const withHeaders = createResourceQueryOptions(api.docs, {
      queryKey: ["d"],
      operation: "getById",
      args: ["1", { headers: new Headers({ a: "1" }) }],
    } as never);
    expect(withHeaders.queryKey).toEqual(["d", "docs:/docs", "detail", "1"]);
  });

  it("a signal in the options is still dropped (not refused)", () => {
    const options = createResourceQueryOptions(api.docs, {
      queryKey: ["d"],
      operation: "getById",
      args: ["1", { signal: new AbortController().signal }],
    } as never);
    expect(options.queryKey).toEqual(["d", "docs:/docs", "detail", "1"]);
  });
});
