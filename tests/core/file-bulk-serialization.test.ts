import { defineApi, type TransportRequest } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";

/**
 * FILE-001: a `createMany` body is multipart `items[i][field]`, and every record gets the same field
 * rules as a single `create`: `fileFields` aliases, `multipart.jsonFields`, `nulls` and `arrays`,
 * request key transforms, resource- and operation-level settings. These tests read the real parts
 * (names, values, filenames, types and bytes) from the request the transport receives.
 */

type Part = string | { filename: string; type: string; content: string };

const file = (name: string, content: string, type = "text/plain") =>
  new File([content], name, { type });

async function parts(request: TransportRequest): Promise<Array<[string, Part]>> {
  const form = request.body as FormData;
  expect(form).toBeInstanceOf(FormData);
  const out: Array<[string, Part]> = [];
  for (const [name, value] of form.entries()) {
    out.push([
      name,
      typeof value === "string"
        ? value
        : { filename: value.name, type: value.type, content: await value.text() },
    ]);
  }
  return out;
}

function setup(resource: Record<string, unknown> = {}, root: Record<string, unknown> = {}) {
  const seen: TransportRequest[] = [];
  const transport = createFakeTransport((request) => {
    seen.push(request);
    return { body: request.url.endsWith("/bulk") ? [] : { id: "1" } };
  });
  const api = defineApi<{ users: { id: string } }>()({
    baseURL: "https://api.example.com",
    transport,
    ...root,
    resources: { users: { path: "/users", ...resource } },
  } as never) as never as {
    users: Record<string, (...args: unknown[]) => Promise<unknown>>;
  };
  return { api, seen };
}

const png = (name: string, content = name) => file(name, content, "image/png");

describe("createMany applies the field rules of create to every record", () => {
  it("renames aliased file fields in each record and keeps file bytes, names and types", async () => {
    const { api, seen } = setup({ fileFields: { avatar: { name: "profile_image" } } });
    await api.users.createMany!([
      { name: "a", avatar: png("a.png", "AAA") },
      { name: "b", avatar: png("b.png", "BBBB") },
    ]);
    expect(await parts(seen[0]!)).toEqual([
      ["items[0][name]", "a"],
      ["items[0][profile_image]", { filename: "a.png", type: "image/png", content: "AAA" }],
      ["items[1][name]", "b"],
      ["items[1][profile_image]", { filename: "b.png", type: "image/png", content: "BBBB" }],
    ]);
  });

  it("sends each record's jsonFields entry as one JSON part", async () => {
    const { api, seen } = setup({
      fileFields: ["avatar"],
      multipart: { jsonFields: ["meta"] },
    });
    await api.users.createMany!([
      { name: "a", meta: { tags: ["x", "y"], n: 1 } },
      { name: "b", meta: { tags: [], n: null }, avatar: png("b.png") },
    ]);
    const entries = await parts(seen[0]!);
    expect(entries.map(([name]) => name)).toEqual([
      "items[0][name]",
      "items[0][meta]",
      "items[1][name]",
      "items[1][meta]",
      "items[1][avatar]",
    ]);
    expect(JSON.parse(entries[1]![1] as string)).toEqual({ tags: ["x", "y"], n: 1 });
    expect(JSON.parse(entries[3]![1] as string)).toEqual({ tags: [], n: null });
  });

  it("combines aliases, jsonFields, several file fields and several files per record", async () => {
    const { api, seen } = setup({
      fileFields: { avatar: { name: "profile_image" }, docs: { name: "documents[]" }, banner: {} },
      multipart: { jsonFields: ["meta"] },
    });
    await api.users.createMany!([
      {
        name: "a",
        avatar: png("a.png", "1"),
        docs: [file("d1.txt", "one"), file("d2.txt", "two")],
        meta: { k: 1 },
      },
      { name: "b", banner: png("banner.png", "9") },
      { name: "c" },
    ]);
    const entries = await parts(seen[0]!);
    expect(entries).toEqual([
      ["items[0][name]", "a"],
      ["items[0][profile_image]", { filename: "a.png", type: "image/png", content: "1" }],
      ["items[0][documents[]]", { filename: "d1.txt", type: "text/plain", content: "one" }],
      ["items[0][documents[]]", { filename: "d2.txt", type: "text/plain", content: "two" }],
      ["items[0][meta]", '{"k":1}'],
      ["items[1][name]", "b"],
      ["items[1][banner]", { filename: "banner.png", type: "image/png", content: "9" }],
      ["items[2][name]", "c"],
    ]);
  });

  it("sends exactly what create sends for the same record, under items[i][...]", async () => {
    const resource = {
      fileFields: { avatar: { name: "profile_image" }, docs: {} },
      multipart: { jsonFields: ["meta"], nulls: "omit", arrays: "indices" },
    };
    const records = [
      {
        name: "a",
        avatar: png("a.png"),
        docs: [file("d.txt", "d")],
        meta: { a: [1] },
        tags: ["t"],
      },
      { name: "b", avatar: png("b.png"), note: null, tags: ["u", "v"], meta: { b: 2 } },
    ];
    const bulk = setup(resource);
    await bulk.api.users.createMany!(records);
    const bulkEntries = await parts(bulk.seen[0]!);
    for (const [index, record] of records.entries()) {
      const single = setup(resource);
      await single.api.users.create!(record);
      const inEnvelope = (await parts(single.seen[0]!)).map(([name, value]) => [
        name.replace(/^([^[]+)/, `items[${index}][$1]`),
        value,
      ]);
      expect(bulkEntries.filter(([name]) => name.startsWith(`items[${index}][`))).toEqual(
        inEnvelope,
      );
    }
    expect(bulkEntries.map(([name]) => name)).toContain("items[0][profile_image]");
    expect(bulkEntries.map(([name]) => name)).toContain("items[1][meta]");
  });

  it("applies request key transforms to item keys and jsonFields content, not to aliases", async () => {
    const { api, seen } = setup(
      {
        fileFields: { profilePhoto: { name: "PhotoPart" }, extraDocs: {} },
        multipart: { jsonFields: ["metaInfo"] },
      },
      { transforms: { request: { keys: "snake_case" } } },
    );
    await api.users.createMany!([
      {
        firstName: "a",
        profilePhoto: png("p.png", "P"),
        extraDocs: [file("e.txt", "E")],
        metaInfo: { innerKey: 1 },
      },
      { firstName: "b", metaInfo: { innerKey: 2 } },
    ]);
    expect(await parts(seen[0]!)).toEqual([
      ["items[0][first_name]", "a"],
      ["items[0][PhotoPart]", { filename: "p.png", type: "image/png", content: "P" }],
      ["items[0][extra_docs]", { filename: "e.txt", type: "text/plain", content: "E" }],
      ["items[0][meta_info]", '{"inner_key":1}'],
      ["items[1][first_name]", "b"],
      ["items[1][meta_info]", '{"inner_key":2}'],
    ]);
  });

  it("follows snake_case for a non-aliased file field and a jsonFields entry", async () => {
    const { api, seen } = setup(
      { fileFields: ["profilePhoto"], multipart: { jsonFields: ["metaInfo"] } },
      { transforms: { request: { keys: "snake_case" } } },
    );
    await api.users.createMany!([{ profilePhoto: png("p.png"), metaInfo: { a: 1 } }]);
    expect((await parts(seen[0]!)).map(([name]) => name)).toEqual([
      "items[0][profile_photo]",
      "items[0][meta_info]",
    ]);
  });
});

describe("createMany honours resource-level and operation-level configuration", () => {
  it("uses resource multipart settings when the operation sets none", async () => {
    const { api, seen } = setup({
      fileFields: ["avatar"],
      multipart: { jsonFields: ["meta"], nulls: "omit", arrays: "repeat" },
    });
    await api.users.createMany!([
      { avatar: png("a.png"), meta: { x: 1 }, note: null, tags: ["a", "b"] },
    ]);
    expect((await parts(seen[0]!)).map(([name, value]) => [name, typeof value])).toEqual([
      ["items[0][avatar]", "object"],
      ["items[0][meta]", "string"],
      ["items[0][tags]", "string"],
      ["items[0][tags]", "string"],
    ]);
  });

  it("lets the createMany operation override resource multipart settings key by key", async () => {
    const { api, seen } = setup({
      fileFields: ["avatar"],
      multipart: { jsonFields: ["meta"], nulls: "omit", arrays: "repeat" },
      operations: { createMany: { multipart: { jsonFields: ["other"], nulls: "empty" } } },
    });
    await api.users.createMany!([
      { avatar: png("a.png"), meta: { x: 1 }, other: { y: 2 }, note: null, tags: ["a", "b"] },
    ]);
    // Operation: jsonFields replaced, nulls overridden; arrays still inherited from the resource.
    expect(await parts(seen[0]!)).toEqual([
      ["items[0][avatar]", { filename: "a.png", type: "image/png", content: "a.png" }],
      ["items[0][meta][x]", "1"],
      ["items[0][other]", '{"y":2}'],
      ["items[0][note]", ""],
      ["items[0][tags]", "a"],
      ["items[0][tags]", "b"],
    ]);
  });

  it("keeps resource-level aliases when an operation overrides only multipart options", async () => {
    const { api, seen } = setup({
      fileFields: { avatar: { name: "profile_image" } },
      operations: { createMany: { multipart: { jsonFields: ["meta"] } } },
    });
    await api.users.createMany!([{ avatar: png("a.png"), meta: { x: 1 } }]);
    expect((await parts(seen[0]!)).map(([name]) => name)).toEqual([
      "items[0][profile_image]",
      "items[0][meta]",
    ]);
  });

  it("keeps create and createMany independent: an operation setting on create does not leak", async () => {
    const { api, seen } = setup({
      fileFields: ["avatar"],
      operations: { create: { multipart: { jsonFields: ["meta"] } } },
    });
    await api.users.createMany!([{ avatar: png("a.png"), meta: { x: 1 } }]);
    expect((await parts(seen[0]!)).map(([name]) => name)).toEqual([
      "items[0][avatar]",
      "items[0][meta][x]",
    ]);
  });
});

describe("createMany keeps the existing multipart notation", () => {
  it.each([
    ["brackets", ["items[0][tags][]", "items[0][tags][]"]],
    ["indices", ["items[0][tags][0]", "items[0][tags][1]"]],
    ["repeat", ["items[0][tags]", "items[0][tags]"]],
  ] as const)("arrays: %s", async (arrays, expected) => {
    const { api, seen } = setup({ fileFields: ["avatar"], multipart: { arrays } });
    await api.users.createMany!([{ avatar: png("a.png"), tags: ["a", "b"] }]);
    const names = (await parts(seen[0]!)).map(([name]) => name);
    expect(names.filter((name) => name.includes("tags"))).toEqual(expected);
  });

  it.each([
    ["empty", ["items[0][note]", "items[1][note]"]],
    ["omit", []],
  ] as const)("nulls: %s", async (nulls, expected) => {
    const { api, seen } = setup({ fileFields: ["avatar"], multipart: { nulls } });
    await api.users.createMany!([{ avatar: png("a.png"), note: null }, { note: null }]);
    const entries = await parts(seen[0]!);
    expect(entries.filter(([name]) => name.endsWith("[note]")).map(([name]) => name)).toEqual(
      expected,
    );
    if (nulls === "empty") expect(entries.find(([name]) => name === "items[1][note]")![1]).toBe("");
  });

  it("encodes nested objects and nested files inside each record", async () => {
    const { api, seen } = setup({ fileFields: ["avatar"] });
    await api.users.createMany!([
      {
        name: "a",
        profile: { bio: "hi", cover: png("cover.png", "C") },
        gallery: [{ photo: png("g1.png", "G1"), caption: "one" }, { caption: "two" }],
      },
      { name: "b", profile: { bio: "yo" } },
    ]);
    expect(await parts(seen[0]!)).toEqual([
      ["items[0][name]", "a"],
      ["items[0][profile][bio]", "hi"],
      ["items[0][profile][cover]", { filename: "cover.png", type: "image/png", content: "C" }],
      ["items[0][gallery][0][photo]", { filename: "g1.png", type: "image/png", content: "G1" }],
      ["items[0][gallery][0][caption]", "one"],
      ["items[0][gallery][1][caption]", "two"],
      ["items[1][name]", "b"],
      ["items[1][profile][bio]", "yo"],
    ]);
  });

  it("only renames a record's own keys, never keys nested inside it", async () => {
    const { api, seen } = setup({ fileFields: { avatar: { name: "profile_image" } } });
    await api.users.createMany!([
      { avatar: png("a.png"), extra: { avatar: png("nested.png", "N") } },
    ]);
    expect((await parts(seen[0]!)).map(([name]) => name)).toEqual([
      "items[0][profile_image]",
      "items[0][extra][avatar]",
    ]);
  });

  it("mixes records with and without files in one multipart request", async () => {
    const { api, seen } = setup({ fileFields: { avatar: { name: "profile_image" } } });
    await api.users.createMany!([
      { name: "plain" },
      { name: "with", avatar: png("a.png", "A") },
      { name: "plain again" },
    ]);
    expect(await parts(seen[0]!)).toEqual([
      ["items[0][name]", "plain"],
      ["items[1][name]", "with"],
      ["items[1][profile_image]", { filename: "a.png", type: "image/png", content: "A" }],
      ["items[2][name]", "plain again"],
    ]);
  });

  it("leaves the envelope and field names alone without aliases or jsonFields", async () => {
    const { api, seen } = setup({ fileFields: ["avatar", "docs"] });
    await api.users.createMany!([
      { name: "a", avatar: png("a.png", "A"), docs: [file("d.txt", "D")], meta: { k: 1 } },
      { name: "b", avatar: png("b.png", "B") },
    ]);
    expect(await parts(seen[0]!)).toEqual([
      ["items[0][name]", "a"],
      ["items[0][avatar]", { filename: "a.png", type: "image/png", content: "A" }],
      ["items[0][docs]", { filename: "d.txt", type: "text/plain", content: "D" }],
      ["items[0][meta][k]", "1"],
      ["items[1][name]", "b"],
      ["items[1][avatar]", { filename: "b.png", type: "image/png", content: "B" }],
    ]);
    expect(seen[0]!.headers.has("content-type")).toBe(false); // the runtime writes the boundary
  });

  it("stays JSON, untouched by aliases, when no record holds a file", async () => {
    const { api, seen } = setup({ fileFields: { avatar: { name: "profile_image" } } });
    await api.users.createMany!([{ name: "a", avatar: "kept" }]);
    expect(seen[0]!.body).toBe('[{"name":"a","avatar":"kept"}]');
  });
});
