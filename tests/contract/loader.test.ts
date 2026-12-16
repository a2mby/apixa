import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  canonicalBytes,
  canonicalize,
  contractDigest,
  decodeUtf8,
  formatOf,
  loadContractBytes,
  loadContractText,
  toPointer,
} from "@apixa/contract";

const yaml = (text: string) => loadContractText(text, "yaml");
const json = (text: string) => loadContractText(text, "json");
const codes = async (text: string, format: "yaml" | "json" = "yaml") =>
  (await loadContractText(text, format)).diagnostics.map((d) => d.code);

describe("loader: the conformance vectors LV-1 to LV-20 (file-format.md)", () => {
  it("LV-1 rejects a duplicate key, with its pointer and position", async () => {
    const result = await yaml("a: 1\na: 2\n");
    expect(result.data).toBeUndefined();
    expect(result.diagnostics).toEqual([
      expect.objectContaining({ code: "APX102", pointer: "/a", line: 2, column: 1 }),
    ]);
  });

  it("LV-1 rejects a duplicate key at any depth, after conversion to a string", async () => {
    const result = await yaml("paths:\n  /x:\n    get: 1\n    get: 2\n");
    expect(result.diagnostics[0]).toMatchObject({ code: "APX102", pointer: "/paths/~1x/get" });
  });

  it("LV-2 rejects an anchor and an alias", async () => {
    const found = await codes("a: &x 1\nb: *x\n");
    expect(found).toContain("APX103");
    expect(await codes("a: &x 1\n")).toContain("APX103");
  });

  it("LV-3 rejects the merge key even without an anchor", async () => {
    const result = await yaml("c:\n  <<:\n    x: 1\n");
    expect(result.diagnostics.map((d) => d.code)).toContain("APX104");
    expect(result.diagnostics[0]).toMatchObject({ pointer: "/c/<<" });
  });

  it.each([
    ["LV-4", "a: !foo bar\n"],
    ["LV-5", "a: !!binary aGVsbG8=\n"],
    ["LV-6", "a: !!set {x, y}\n"],
  ])("%s rejects an explicit tag", async (_id, text) => {
    expect(await codes(text)).toContain("APX105");
  });

  it("LV-7 and LV-8 reject keys that are not strings", async () => {
    expect(await codes('200: x\n"200": y\n')).toContain("APX106");
    expect(await codes("~: x\n")).toContain("APX106");
    expect(await codes("true: x\n")).toContain("APX106");
    expect(await codes("? [a]\n: x\n")).toContain("APX106");
  });

  it.each([
    ["LV-9", "a: 014\n"],
    ["LV-10", "a: 0x1F\n"],
    ["LV-10", "a: 0o14\n"],
    ["LV-11", "a: .inf\n"],
    ["LV-11", "a: .nan\n"],
    ["LV-11", "a: 1e400\n"],
    ["LV-12", "a: 9007199254740993\n"],
    ["FMT-12", "a: +1\n"],
    ["FMT-12", "a: .5\n"],
    ["FMT-12", "a: 1_000\n"],
    ["FMT-12", "a: 1_0.5\n"],
  ])("%s rejects a number that is not strict JSON (%s)", async (_id, text) => {
    expect(await codes(text)).toContain("APX107");
  });

  it("keeps a string that merely contains an underscore, and a quoted one", async () => {
    const result = await yaml('a: a_1\nb: "1_000"\nc: v1_2\n');
    expect(result.diagnostics).toEqual([]);
    expect(result.data).toEqual({ a: "a_1", b: "1_000", c: "v1_2" });
  });

  it("accepts the JSON numbers it must", async () => {
    const result = await yaml("a: 0\nb: -1\nc: 1.5\nd: 1e3\ne: 9007199254740991\nf: -0\n");
    expect(result.diagnostics).toEqual([]);
    expect(result.data).toMatchObject({ a: 0, b: -1, c: 1.5, d: 1000, e: 9007199254740991 });
  });

  it("LV-13 rejects a lone surrogate", async () => {
    expect(await codes('a: "\\ud800"\n')).toContain("APX108");
    expect(await codes('a: "\\ud83d\\ude00"\n')).toEqual([]);
  });

  it("LV-14 and LV-15 keep yes and dates as strings (FMT-4)", async () => {
    const result = await yaml("a: yes\nb: 2020-01-01\nc: on\nd: 2020-01-01T00:00:00Z\n");
    expect(result.data).toEqual({
      a: "yes",
      b: "2020-01-01",
      c: "on",
      d: "2020-01-01T00:00:00Z",
    });
  });

  it("LV-16 rejects more than one document", async () => {
    expect(await codes("a: 1\n---\nb: 2\n")).toContain("APX110");
  });

  it("LV-17 rejects an empty file and a root that is not a mapping", async () => {
    expect(await codes("")).toEqual(["APX109"]);
    expect(await codes("# only a comment\n")).toEqual(["APX109"]);
    expect(await codes("just a string")).toEqual(["APX109"]);
    expect(await codes("- a\n- b\n")).toEqual(["APX109"]);
  });

  it("LV-18 rejects a tab used as indentation, with a position", async () => {
    const result = await yaml("a:\n\tb: 1\n");
    expect(result.diagnostics[0]).toMatchObject({ code: "APX101", line: 2 });
  });

  it("LV-19 discards a leading byte-order mark", async () => {
    const bytes = new TextEncoder().encode("\ufeffa: 1\n");
    expect((await loadContractBytes(bytes, "yaml")).data).toEqual({ a: 1 });
    expect(
      (await loadContractBytes(new TextEncoder().encode('\ufeff{"a":1}'), "json")).data,
    ).toEqual({ a: 1 });
  });

  it("LV-20 rejects bytes that are not UTF-8", async () => {
    const bytes = Uint8Array.from([0x61, 0x3a, 0x20, 0x22, 0xff, 0x22, 0x0a]);
    expect(decodeUtf8(bytes).diagnostic?.code).toBe("APX100");
    expect((await loadContractBytes(bytes, "yaml")).diagnostics[0]!.code).toBe("APX100");
  });

  it("reports a syntax error with a line and a column, and returns no data", async () => {
    const result = await yaml("a: [1, 2\nb: 3\n");
    expect(result.data).toBeUndefined();
    expect(result.diagnostics[0]).toMatchObject({ code: "APX101" });
    expect(result.diagnostics[0]!.line).toBeGreaterThan(0);
  });
});

describe("loader: JSON", () => {
  it("rejects a duplicate member name (FMT-19), where JSON.parse keeps the last", async () => {
    const result = await json('{"a":1,"a":2}');
    expect(result.diagnostics).toEqual([
      expect.objectContaining({ code: "APX102", pointer: "/a", line: 1 }),
    ]);
    expect(JSON.parse('{"a":1,"a":2}')).toEqual({ a: 2 });
  });

  it("rejects a duplicate in a nested object, an array item, a lone surrogate and an unsafe number", async () => {
    expect(await codes('{"a":[{"b":1,"b":2}]}', "json")).toEqual(["APX102"]);
    expect((await json('{"a":[{"b":1,"b":2}]}')).diagnostics[0]!.pointer).toBe("/a/0/b");
    expect(await codes('{"a":"\\ud800"}', "json")).toEqual(["APX108"]);
    expect(await codes('{"a":9007199254740993}', "json")).toEqual(["APX107"]);
    expect(await codes('{"a":1e400}', "json")).toEqual(["APX107"]);
  });

  it("reports syntax errors with a position and returns no data", async () => {
    for (const text of ['{"a":1,}', "{a:1}", '{"a":01}', '{"a":1} x', '{"a":"x', "[1,2]x"]) {
      const result = await json(text);
      expect(result.data, text).toBeUndefined();
      expect(result.diagnostics.length, text).toBeGreaterThan(0);
    }
    expect((await json('{\n  "a": 1,\n}')).diagnostics[0]).toMatchObject({
      code: "APX101",
      line: 3,
    });
  });

  it("rejects a root that is not an object", async () => {
    expect(await codes("[1]", "json")).toEqual(["APX109"]);
    expect(await codes('"x"', "json")).toEqual(["APX109"]);
  });

  it("gives JSON and YAML the same data, and keeps __proto__ as an ordinary member", async () => {
    const text = '{"a":{"b":[1,2,{"c":null}]},"d":"x"}';
    expect((await json(text)).data).toEqual((await yaml(text)).data);
    const unsafe = await json('{"__proto__":{"polluted":true}}');
    expect(Object.keys(unsafe.data!)).toEqual(["__proto__"]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("loader: file names", () => {
  it("selects the parser from the extension only (FMT-2)", () => {
    expect(formatOf("store.yaml")).toBe("yaml");
    expect(formatOf("store.yml")).toBe("yaml");
    expect(formatOf("store.json")).toBe("json");
    expect(formatOf("store.apixa.yaml")).toBe("yaml");
    expect(formatOf("store.txt")).toBeUndefined();
    expect(formatOf("store")).toBeUndefined();
  });
});

describe("pointers (RFC 6901)", () => {
  it("escapes ~ and / and leaves the root empty", () => {
    expect(toPointer([])).toBe("");
    expect(toPointer(["paths", "/users/{id}", "get", "parameters", 0])).toBe(
      "/paths/~1users~1{id}/get/parameters/0",
    );
    expect(toPointer(["a~b"])).toBe("/a~0b");
  });
});

describe("canonical form (RFC 8785)", () => {
  it("sorts members by UTF-16 code units from the entries, not by object key order", () => {
    // JavaScript enumerates integer-like keys first; JCS sorts by code units: "2XX" < "404" < "default"
    const responses = { "404": 1, "2XX": 2, default: 3, "200": 4 };
    expect(canonicalize({ responses })).toBe('{"responses":{"200":4,"2XX":2,"404":1,"default":3}}');
    expect(canonicalize({ b: [1, { d: 4, c: 3 }], a: null })).toBe(
      '{"a":null,"b":[1,{"c":3,"d":4}]}',
    );
  });

  it("serializes numbers as ECMAScript does", () => {
    expect(canonicalize([0, -0, 1.0, 1e21, 1e-7, 0.1 + 0.2, 2 ** 53, 4.5])).toBe(
      "[0,0,1,1e+21,1e-7,0.30000000000000004,9007199254740992,4.5]",
    );
    expect(() => canonicalize(Number.NaN)).toThrow(TypeError);
    expect(() => canonicalize({ a: Number.POSITIVE_INFINITY })).toThrow(TypeError);
  });

  it("escapes strings as JCS requires", () => {
    expect(canonicalize('\u0001\u001f\b\t\n\f\r"\\é\u{1F600}\u007f\u2028')).toBe(
      '"\\u0001\\u001f\\b\\t\\n\\f\\r\\"\\\\é\u{1F600}\u007f\u2028"',
    );
  });

  it("does not depend on how the contract was authored (CAN-6)", async () => {
    const a = await yaml("b: 1\na:\n  y: [1, 2]\n  x: true # comment\n");
    const b = await json('{ "a": {"x": true, "y": [1,2]}, "b": 1 }');
    expect(canonicalize(a.data)).toBe(canonicalize(b.data));
    expect(await contractDigest(a.data)).toBe(await contractDigest(b.data));
  });

  it("digests the canonical bytes: 64 lower-case hex characters", async () => {
    expect(await contractDigest({})).toBe(
      "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a",
    );
    expect(await contractDigest({ a: 1 })).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("the specification examples load and hash as file-format.md says", () => {
  const DIGESTS = {
    minimal: [1375, "2c9729ea27357547d6c8ec8cdef66283ef002fba816f95abc9e528d5224a6f3b"],
    store: [10492, "630c56cddfe7f22971b915ec3d2d286172cda4432f9312cfb2b2be4ea0f8accc"],
    advanced: [16745, "0d8719f81e067e39becb991d38c873f5f2029dd1608bce2c507e4b5515e9af99"],
  } as const;
  const read = (name: string, extension: "yaml" | "json") =>
    new Uint8Array(
      readFileSync(
        new URL(`../../docs/contracts/examples/${name}.apixa.${extension}`, import.meta.url),
      ),
    );

  it.each(Object.keys(DIGESTS) as (keyof typeof DIGESTS)[])(
    "%s: the YAML file and its JSON twin load to the same data and the recorded digest",
    async (name) => {
      const fromYaml = await loadContractBytes(read(name, "yaml"), "yaml");
      const fromJson = await loadContractBytes(read(name, "json"), "json");
      expect(fromYaml.diagnostics).toEqual([]);
      expect(fromJson.diagnostics).toEqual([]);
      const [bytes, digest] = DIGESTS[name];
      expect(canonicalBytes(fromYaml.data).length).toBe(bytes);
      expect(await contractDigest(fromYaml.data)).toBe(digest);
      expect(await contractDigest(fromJson.data)).toBe(digest);
    },
  );
});
