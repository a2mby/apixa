import { SerializationError } from "@apixa/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertEncodable,
  serializeBody,
  type BodyEncoding,
  type MultipartRuntime,
} from "../../packages/core/src/http/index.js";

/**
 * `assertEncodable` is how a mocked request is judged; `serializeBody` is how a live request is
 * encoded. They must accept and reject exactly the same bodies, with the same error, because they
 * share one format resolution and one walker per format. This file proves it body by body, and
 * that judging a body builds and reads nothing.
 */

const file = (name = "a.png", content = "x") => new File([content], name, { type: "image/png" });
const multipart = (partial: Partial<MultipartRuntime> = {}): MultipartRuntime => ({
  options: { nulls: "empty", arrays: "brackets" },
  aliases: new Map(),
  jsonFields: new Set(),
  ...partial,
});
class Custom {
  a = 1;
}
const circular = () => {
  const value: Record<string, unknown> = { a: 1 };
  value.self = value;
  return value;
};
const chain = (length: number) => {
  let node: Record<string, unknown> = { leaf: 1 };
  for (let i = 0; i < length; i++) node = { next: node };
  return node;
};

type Case = [label: string, body: () => unknown, encoding?: BodyEncoding];

const corpus: Case[] = [
  ["undefined", () => undefined],
  ["null", () => null],
  ["plain object", () => ({ a: 1, b: "x", c: [true, null], d: { e: new Date(0) } })],
  ["scalar", () => 42],
  ["array of records", () => [{ a: 1 }, { a: 2 }]],
  ["string (text)", () => "hello"],
  ["string as json", () => "hello", { dataFormat: "json" }],
  ["string as multipart", () => "hello", { dataFormat: "multipart" }],
  ["FormData", () => new FormData()],
  ["Blob", () => new Blob(["x"])],
  ["Uint8Array (raw body)", () => new Uint8Array(3)],
  ["ArrayBuffer (raw body)", () => new ArrayBuffer(3)],
  ["URLSearchParams", () => new URLSearchParams("a=1")],
  ["BigInt", () => ({ n: 1n })],
  ["BigInt under multipart", () => ({ n: 1n }), { dataFormat: "multipart" }],
  ["NaN", () => ({ n: Number.NaN })],
  ["Infinity", () => [Number.POSITIVE_INFINITY]],
  ["invalid Date", () => ({ d: new Date(Number.NaN) })],
  ["Map", () => ({ m: new Map() })],
  ["Set", () => ({ s: new Set() })],
  ["class instance", () => ({ c: new Custom() })],
  ["function", () => ({ f: () => 1 })],
  ["symbol", () => ({ s: Symbol("x") })],
  ["circular", circular],
  ["circular under multipart", circular, { dataFormat: "multipart" }],
  ["too deep", () => chain(40)],
  ["deep but allowed", () => chain(30)],
  ["a File", () => ({ avatar: file() })],
  ["files in arrays and objects", () => ({ a: [file(), file()], b: { c: file() } })],
  ["a File under json", () => ({ avatar: file() }), { dataFormat: "json" }],
  ["no files under multipart", () => ({ a: 1, b: [1, { c: 2 }] }), { dataFormat: "multipart" }],
  ["bulk with files", () => [{ avatar: file() }, { avatar: file() }]],
  ["bulk with a function", () => [{ a: 1 }, { f: () => 1 }]],
  [
    "a File in a jsonFields entry",
    () => ({ meta: { f: file() } }),
    { multipart: multipart({ jsonFields: new Set(["meta"]) }) },
  ],
  [
    "a bigint in a jsonFields entry",
    () => ({ meta: { n: 1n } }),
    { multipart: multipart({ jsonFields: new Set(["meta"]) }), dataFormat: "multipart" },
  ],
  [
    "a valid jsonFields entry",
    () => ({ meta: { a: [1] }, f: file() }),
    { multipart: multipart({ jsonFields: new Set(["meta"]) }) },
  ],
  [
    "an aliased file",
    () => ({ avatar: file() }),
    { multipart: multipart({ aliases: new Map([["avatar", "profile_image"]]) }) },
  ],
  ["Uint8Array in a field", () => ({ avatar: new Uint8Array(1) })],
  ["ArrayBuffer in a field", () => ({ avatar: new ArrayBuffer(1) })],
  ["DataView in an array", () => ({ docs: [new DataView(new ArrayBuffer(1))] })],
  ["Int16Array next to a File", () => ({ a: new Int16Array(1), f: file() })],
  ["Buffer in a field", () => ({ avatar: Buffer.from("x") })],
  ["SharedArrayBuffer in a field", () => ({ avatar: new SharedArrayBuffer(1) })],
  ["Uint8Array in a bulk record", () => [{ avatar: new Uint8Array(1) }]],
];

function thrown(run: () => unknown): { name: string; message: string; path?: string } | undefined {
  try {
    run();
  } catch (error) {
    const e = error as { name: string; message: string; path?: string };
    return { name: e.name, message: e.message, path: e.path };
  }
  return undefined;
}

describe("assertEncodable accepts and rejects exactly what serializeBody does", () => {
  it.each(corpus)("%s", (_label, make, encoding = {}) => {
    const encoded = thrown(() => serializeBody(make(), new Headers(), encoding));
    const judged = thrown(() => assertEncodable(make(), encoding));
    expect(judged).toEqual(encoded);
    if (encoded) expect(encoded.name).toBe("SerializationError");
  });

  it("covers both outcomes (the corpus is not trivially all valid or all invalid)", () => {
    const outcomes = corpus.map(([, make, encoding = {}]) =>
      thrown(() => assertEncodable(make(), encoding)) ? "rejected" : "accepted",
    );
    expect(new Set(outcomes)).toEqual(new Set(["accepted", "rejected"]));
  });

  it("raises the typed error with the path and no value", () => {
    expect(() => assertEncodable({ a: { b: 123456789n } })).toThrow(SerializationError);
    expect(() => assertEncodable({ a: { b: 123456789n } })).toThrow(
      expect.objectContaining({ path: "$.a.b", message: expect.not.stringContaining("123456789") }),
    );
  });
});

describe("binary views nested in a body", () => {
  it("name the path and the type, point at Blob, and leak no bytes", () => {
    const error = thrown(() => assertEncodable({ avatar: new Uint8Array([9, 8, 7]) }));
    expect(error).toMatchObject({ name: "SerializationError", path: "$.avatar" });
    expect(error!.message).toContain("Unsupported binary value (Uint8Array) at $.avatar");
    expect(error!.message).toContain("new Blob([bytes])");
    expect(error!.message).not.toMatch(/9, ?8/);
  });

  it("read the same in JSON and in multipart", () => {
    const alone = thrown(() => assertEncodable({ a: new Uint8Array(1) }));
    const withFile = thrown(() => assertEncodable({ a: new Uint8Array(1), f: file() }));
    expect(alone).toEqual(withFile);
  });

  it("are fine as the whole body (a raw body), and as a File's content", () => {
    expect(() => assertEncodable(new Uint8Array(4))).not.toThrow();
    expect(() => assertEncodable(new ArrayBuffer(4))).not.toThrow();
    expect(() => assertEncodable({ f: new File([new Uint8Array(4)], "a.bin") })).not.toThrow();
  });
});

describe("judging a body builds and reads nothing", () => {
  afterEach(() => vi.restoreAllMocks());

  it("creates no multipart parts and never reads, slices or streams a file", () => {
    const append = vi.spyOn(FormData.prototype, "append");
    const read = [
      vi.spyOn(Blob.prototype, "arrayBuffer"),
      vi.spyOn(Blob.prototype, "text"),
      vi.spyOn(Blob.prototype, "stream"),
      vi.spyOn(Blob.prototype, "slice"),
    ];
    const big = new File([new Uint8Array(8 * 1024 * 1024)], "big.bin");
    assertEncodable(
      { avatar: big, docs: [big, big], meta: { a: 1 }, tags: ["x"] },
      { multipart: multipart({ jsonFields: new Set(["meta"]) }) },
    );
    expect(append).not.toHaveBeenCalled();
    for (const spy of read) expect(spy).not.toHaveBeenCalled();
  });

  it("does not touch a stream", () => {
    const stream = new ReadableStream({ start: (c) => c.close() });
    const getReader = vi.spyOn(stream, "getReader");
    assertEncodable(stream);
    expect(getReader).not.toHaveBeenCalled();
    expect(stream.locked).toBe(false);
  });

  it("does not mutate the body", () => {
    const body = { a: [1, { b: new Date(0) }], f: file() };
    const snapshot = structuredClone({ a: body.a });
    assertEncodable(body);
    expect(body.a).toEqual(snapshot.a);
    expect(Object.keys(body)).toEqual(["a", "f"]);
  });
});

describe("large and deep payloads stay bounded", () => {
  it("accepts a wide payload of ten thousand files in one pass", () => {
    const body = { docs: Array.from({ length: 10_000 }, (_, i) => file(`${i}.bin`, "")) };
    expect(() => assertEncodable(body)).not.toThrow();
  });

  it("accepts a payload of many shared (non-circular) references", () => {
    const shared = { a: [1, 2, 3] };
    expect(() =>
      assertEncodable({ list: Array.from({ length: 5000 }, () => shared) }),
    ).not.toThrow();
  });

  it("rejects a cycle and an over-deep payload without exhausting the stack", () => {
    expect(thrown(() => assertEncodable(circular()))).toMatchObject({ path: "$.self" });
    expect(thrown(() => assertEncodable(chain(10_000)))).toMatchObject({
      name: "SerializationError",
    });
    expect(thrown(() => assertEncodable(chain(10_000), { dataFormat: "multipart" }))).toMatchObject(
      {
        name: "SerializationError",
      },
    );
  });

  it("finds a late problem in a large body", () => {
    const rows = Array.from({ length: 20_000 }, (_, i) => ({ id: i, tag: "t" }));
    (rows[19_999] as Record<string, unknown>).bad = 1n;
    expect(thrown(() => assertEncodable(rows))).toMatchObject({ path: "$[19999].bad" });
  });
});
