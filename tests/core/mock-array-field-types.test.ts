import { createResource, defineApi } from "@apixa/core";
import { describe, expect, expectTypeOf, it } from "vitest";

/**
 * Inline mock records are inferred deeply `readonly` (`["a"]` becomes `readonly ["a"]`). A readonly
 * array is not assignable to a mutable `T[]`, so checking them against the declared entity used to
 * reject every array-valued field: list file fields (`docs?: string[]`), tags, ids. The check now
 * compares the records without `readonly` and nothing else: literal types are kept, so wrong values
 * are still compile errors. Tuples stay tuples (positions, length, optional and rest elements), and
 * non-plain values (Map, Set, binary data, class instances, including ones with private members)
 * keep their own type.
 */

type Doc = { id: number; title: string; files?: string[]; tags: string[] };
type Role = "admin" | "member";
type Member = { id: number; role: Role; roles: Role[]; matrix: number[][] };

describe("typed inline mock data with array fields", () => {
  it("accepts empty and non-empty arrays, file list fields and nested arrays", async () => {
    const api = defineApi<{ docs: Doc; members: Member }>()({
      baseURL: "https://api.example.test",
      resources: {
        docs: {
          path: "/docs",
          fileFields: ["files"],
          mock: [
            { id: 1, title: "Empty", files: [], tags: [] },
            { id: 2, title: "Stored", files: ["mock-file://stored"], tags: ["a", "b"] },
          ],
        },
        members: {
          path: "/members",
          mock: [{ id: 1, role: "admin", roles: ["admin", "member"], matrix: [[1], []] }],
        },
      },
    });
    expect(await api.docs.count()).toBe(2);
    expect((await api.members.getById(1)).roles).toEqual(["admin", "member"]);
  });

  it("accepts the object form, a provider, and createResource<T>()", () => {
    defineApi<{ docs: Doc }>()({
      baseURL: "https://api.example.test",
      resources: {
        docs: { path: "/docs", mock: { data: [{ id: 1, title: "x", tags: ["t"] }], idKey: "id" } },
      },
    });
    defineApi<{ docs: Doc }>()({
      baseURL: "https://api.example.test",
      resources: {
        docs: { path: "/docs", mock: async () => [{ id: 1, title: "x", tags: [] as string[] }] },
      },
    });
    defineApi({
      baseURL: "https://api.example.test",
      resources: {
        docs: createResource<Doc>()({ path: "/docs", mock: [{ id: 1, title: "x", tags: ["t"] }] }),
      },
    });
  });

  it("still rejects records that do not match the entity", () => {
    defineApi<{ docs: Doc; members: Member }>()({
      baseURL: "https://api.example.test",
      resources: {
        docs: {
          path: "/docs",
          // @ts-expect-error an array of numbers is not string[]
          mock: [{ id: 1, title: "x", tags: [1] }],
        },
        members: {
          path: "/members",
          // @ts-expect-error "owner" is not a Role, inside an array too
          mock: [{ id: 1, role: "admin", roles: ["owner"], matrix: [] }],
        },
      },
    });
    defineApi<{ docs: Doc }>()({
      baseURL: "https://api.example.test",
      resources: {
        docs: {
          path: "/docs",
          // @ts-expect-error a string is not an array
          mock: [{ id: 1, title: "x", tags: "t" }],
        },
      },
    });
    defineApi<{ members: Member }>()({
      baseURL: "https://api.example.test",
      resources: {
        members: {
          path: "/members",
          // @ts-expect-error a literal outside the union is still refused outside arrays
          mock: [{ id: 1, role: "owner", roles: [], matrix: [] }],
        },
      },
    });
  });
});

const B = "https://api.example.test";
type Field<T> = { id: number; v: T };
/** The record type `getById` resolves to, read from the public client type. */
type RowOf<C> = C extends { getById: (...args: never[]) => Promise<infer T> } ? T : never;

class Point {
  constructor(public x: number) {}
}
class FrozenPoint {
  constructor(readonly x: number) {}
}
class Secret {
  #hidden = 1;
  constructor(public x: number) {}
  get hidden(): number {
    return this.#hidden;
  }
}
class Branded {
  private brand!: void;
  constructor(public x: number) {}
}
class Box<T> {
  constructor(public value: T) {}
}

describe("typed inline mock data with tuple fields", () => {
  it("accepts readonly, mutable, optional, rest and nested tuples", () => {
    const api = defineApi<{
      ro: Field<readonly [string, number]>;
      mut: Field<[string, number]>;
      mixed: Field<[number, string, boolean]>;
      opt: Field<[string, number?]>;
      rest: Field<[string, ...number[]]>;
      nested: Field<[[string, number], readonly [boolean]]>;
      list: Field<[string, number][]>;
    }>()({
      baseURL: B,
      resources: {
        ro: { path: "/ro", mock: [{ id: 1, v: ["a", 1] }] },
        mut: { path: "/mut", mock: [{ id: 1, v: ["a", 1] }] },
        mixed: { path: "/mixed", mock: [{ id: 1, v: [1, "a", true] }] },
        opt: {
          path: "/opt",
          mock: [
            { id: 1, v: ["a"] },
            { id: 2, v: ["a", 1] },
          ],
        },
        rest: {
          path: "/rest",
          mock: [
            { id: 1, v: ["a"] },
            { id: 2, v: ["a", 1, 2, 3] },
          ],
        },
        nested: { path: "/nested", mock: [{ id: 1, v: [["a", 1], [true]] }] },
        list: {
          path: "/list",
          mock: [
            {
              id: 1,
              v: [
                ["a", 1],
                ["b", 2],
              ],
            },
          ],
        },
      },
    });
    expectTypeOf<RowOf<typeof api.ro>["v"]>().toEqualTypeOf<readonly [string, number]>();
    expectTypeOf<RowOf<typeof api.mut>["v"]>().toEqualTypeOf<[string, number]>();
    expectTypeOf<RowOf<typeof api.opt>["v"]>().toEqualTypeOf<[string, number?]>();
    expectTypeOf<RowOf<typeof api.rest>["v"]>().toEqualTypeOf<[string, ...number[]]>();
    expectTypeOf<RowOf<typeof api.nested>["v"]>().toEqualTypeOf<
      [[string, number], readonly [boolean]]
    >();
    expectTypeOf<RowOf<typeof api.mut>["v"]>().not.toEqualTypeOf<(string | number)[]>();
  });

  it("rejects wrong positions, lengths and element types", () => {
    defineApi<{ r: Field<[string, number]> }>()({
      baseURL: B,
      // @ts-expect-error positions are swapped
      resources: { r: { path: "/r", mock: [{ id: 1, v: [1, "a"] }] } },
    });
    defineApi<{ r: Field<[string, number]> }>()({
      baseURL: B,
      // @ts-expect-error too short for a fixed-length tuple
      resources: { r: { path: "/r", mock: [{ id: 1, v: ["a"] }] } },
    });
    defineApi<{ r: Field<[string, number]> }>()({
      baseURL: B,
      // @ts-expect-error too long for a fixed-length tuple
      resources: { r: { path: "/r", mock: [{ id: 1, v: ["a", 1, 2] }] } },
    });
    defineApi<{ r: Field<readonly [string, number]> }>()({
      baseURL: B,
      // @ts-expect-error a readonly tuple still checks its positions
      resources: { r: { path: "/r", mock: [{ id: 1, v: ["a", "b"] }] } },
    });
    defineApi<{ r: Field<[string, ...number[]]> }>()({
      baseURL: B,
      // @ts-expect-error the rest element is number
      resources: { r: { path: "/r", mock: [{ id: 1, v: ["a", 1, "b"] }] } },
    });
    defineApi<{ r: Field<[string, number?]> }>()({
      baseURL: B,
      // @ts-expect-error the optional position is still typed
      resources: { r: { path: "/r", mock: [{ id: 1, v: ["a", "b"] }] } },
    });
    defineApi<{ r: Field<[[string, number], boolean]> }>()({
      baseURL: B,
      // @ts-expect-error a nested tuple position is wrong
      resources: { r: { path: "/r", mock: [{ id: 1, v: [["a", "b"], true] }] } },
    });
    defineApi<{ r: Field<[string, number[]]> }>()({
      baseURL: B,
      // @ts-expect-error an array inside a tuple keeps its element type
      resources: { r: { path: "/r", mock: [{ id: 1, v: ["a", [1, "x"]] }] } },
    });
    defineApi<{ r: Field<number[][]> }>()({
      baseURL: B,
      // @ts-expect-error an invalid value inside a nested array
      resources: { r: { path: "/r", mock: [{ id: 1, v: [[1], ["x"]] }] } },
    });
  });
});

/*
 * Compile-time only: `defineApi()` refuses records that are not structured-cloneable at runtime
 * (WeakMap, functions, ...), so these configs are type-checked inside functions that never run.
 */
describe("typed inline mock data with non-plain values", () => {
  it("keeps collections, binary values and class instances as their own type", () => {
    const build = () =>
      defineApi<{
        r: {
          id: number;
          map: Map<string, number>;
          set: Set<string>;
          weakMap: WeakMap<object, number>;
          weakSet: WeakSet<object>;
          tags: string[];
        };
        bin: {
          id: number;
          u8: Uint8Array;
          i8: Int8Array;
          f64: Float64Array;
          big: BigInt64Array;
          ubig: BigUint64Array;
          view: DataView;
          buf: ArrayBuffer;
          shared: SharedArrayBuffer;
          node: Buffer;
        };
        cls: {
          id: number;
          point: Point;
          frozen: FrozenPoint;
          secret: Secret;
          branded: Branded;
          box: Box<string[]>;
          tags: string[];
        };
        opaque: { id: number; at: Date; re: RegExp; fn: () => number; blob: Blob };
      }>()({
        baseURL: B,
        resources: {
          r: {
            path: "/r",
            mock: [
              {
                id: 1,
                map: new Map<string, number>([["a", 1]]),
                set: new Set<string>(["a"]),
                weakMap: new WeakMap<object, number>(),
                weakSet: new WeakSet<object>(),
                tags: ["a"],
              },
            ],
          },
          bin: {
            path: "/bin",
            mock: [
              {
                id: 1,
                u8: new Uint8Array(2),
                i8: new Int8Array(2),
                f64: new Float64Array(2),
                big: new BigInt64Array(2),
                ubig: new BigUint64Array(2),
                view: new DataView(new ArrayBuffer(2)),
                buf: new ArrayBuffer(2),
                shared: new SharedArrayBuffer(2),
                node: Buffer.from("a"),
              },
            ],
          },
          cls: {
            path: "/cls",
            mock: [
              {
                id: 1,
                point: new Point(1),
                frozen: new FrozenPoint(1),
                secret: new Secret(1),
                branded: new Branded(1),
                box: new Box<string[]>([]),
                tags: ["a"],
              },
            ],
          },
          opaque: {
            path: "/opaque",
            mock: [{ id: 1, at: new Date(0), re: /a/, fn: () => 1, blob: new Blob([]) }],
          },
        },
      });
    type Api = ReturnType<typeof build>;
    expect(typeof build).toBe("function");
    expectTypeOf<RowOf<Api["r"]>["map"]>().toEqualTypeOf<Map<string, number>>();
    expectTypeOf<RowOf<Api["r"]>["set"]>().toEqualTypeOf<Set<string>>();
    expectTypeOf<RowOf<Api["r"]>["weakMap"]>().toEqualTypeOf<WeakMap<object, number>>();
    expectTypeOf<RowOf<Api["bin"]>["u8"]>().toEqualTypeOf<Uint8Array>();
    expectTypeOf<RowOf<Api["bin"]>["node"]>().toEqualTypeOf<Buffer>();
    expectTypeOf<RowOf<Api["cls"]>["secret"]>().toEqualTypeOf<Secret>();
    expectTypeOf<RowOf<Api["cls"]>["branded"]>().toEqualTypeOf<Branded>();
    expectTypeOf<RowOf<Api["cls"]>["box"]>().toEqualTypeOf<Box<string[]>>();
  });

  it("rejects wrong collection generics and structural look-alikes of nominal classes", () => {
    const rejected = () => {
      defineApi<{ r: Field<Map<string, number>> }>()({
        baseURL: B,
        // @ts-expect-error Map value type is number
        resources: { r: { path: "/r", mock: [{ id: 1, v: new Map<string, string>() }] } },
      });
      defineApi<{ r: Field<Set<string>> }>()({
        baseURL: B,
        // @ts-expect-error Set element type is string
        resources: { r: { path: "/r", mock: [{ id: 1, v: new Set<number>() }] } },
      });
      defineApi<{ r: Field<WeakMap<object, number>> }>()({
        baseURL: B,
        // @ts-expect-error WeakMap value type is number
        resources: { r: { path: "/r", mock: [{ id: 1, v: new WeakMap<object, string>() }] } },
      });
      defineApi<{ r: Field<Uint8Array> }>()({
        baseURL: B,
        // @ts-expect-error a plain number array is not a Uint8Array
        resources: { r: { path: "/r", mock: [{ id: 1, v: [1, 2] }] } },
      });
      defineApi<{ r: Field<Branded> }>()({
        baseURL: B,
        // @ts-expect-error a plain object is not a class with private members
        resources: { r: { path: "/r", mock: [{ id: 1, v: { x: 1 } }] } },
      });
      defineApi<{ r: Field<Secret> }>()({
        baseURL: B,
        // @ts-expect-error a plain object is not a class with #private members
        resources: { r: { path: "/r", mock: [{ id: 1, v: { x: 1, hidden: 1 } }] } },
      });
      defineApi<{ r: Field<Box<number>> }>()({
        baseURL: B,
        // @ts-expect-error the generic class argument is checked
        resources: { r: { path: "/r", mock: [{ id: 1, v: new Box("a") }] } },
      });
    };
    expect(typeof rejected).toBe("function");
  });
});
