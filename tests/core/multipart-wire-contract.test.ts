import { defineApi, type TransportRequest } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";

/**
 * The public multipart wire contract, read from the request the transport receives (never from a
 * FormData snapshot): part names, text values, file names, types and bytes, for every generated
 * write (`create`, `update`, `patch`, `createMany`). Several rows pin **current behavior that a
 * backend may find surprising** (a single `null` turns `docs` into `docs[]`, an `[F]` array is
 * indistinguishable from `F`, an alias such as `docs[]` is verbatim and only right for an all-file
 * array). They are documented in docs/architecture.md ("Multipart encoding") and
 * docs/guides/humans/features/production-file-handling.md; changing any of them is a breaking
 * change to what backends receive, so these rows must fail loudly when it happens.
 */

type Part = string | { file: string; type: string; text: string };
type Wire = Array<[name: string, part: Part]>;

const file = (name: string, text = name, type = "text/plain") => new File([text], name, { type });
const f = (name: string) => ({ file: name, type: "text/plain", text: name }) as const;

async function wire(request: TransportRequest): Promise<Wire> {
  const form = request.body as FormData;
  expect(form).toBeInstanceOf(FormData);
  const out: Wire = [];
  for (const [name, value] of form.entries()) {
    out.push([
      name,
      typeof value === "string"
        ? value
        : { file: value.name, type: value.type, text: await value.text() },
    ]);
  }
  return out;
}

type Client = Record<string, (...args: unknown[]) => Promise<unknown>>;

function setup(resource: Record<string, unknown> = {}, root: Record<string, unknown> = {}) {
  const seen: TransportRequest[] = [];
  const api = defineApi<{ users: { id: number } }>()({
    baseURL: "https://api.example.com",
    transport: createFakeTransport((request) => {
      seen.push(request);
      return { body: request.url.endsWith("/bulk") ? [] : { id: 1 } };
    }),
    ...root,
    resources: { users: { path: "/users", fileFields: ["photo", "docs"], ...resource } },
  } as never) as never as { users: Client };
  return { users: api.users, seen };
}

type Row = {
  label: string;
  body: Record<string, unknown>;
  resource?: Record<string, unknown>;
  root?: Record<string, unknown>;
  wire: Wire;
  /** createMany wire for the same record at index 0, when it is not the derived `items[0][name]` form. */
  many?: Wire;
};

/** `docs[]` → `items[0][docs][]`: the record's own field name goes inside the item envelope. */
const inItem = (name: string) => name.replace(/^([^[]+)/, "items[0][$1]");
const derived = (w: Wire): Wire => w.map(([name, part]) => [inItem(name), part]);

const rows: Row[] = [
  // ---- files ---------------------------------------------------------------------------------
  {
    label: "one file",
    body: { photo: file("a.png", "AAA", "image/png") },
    wire: [["photo", { file: "a.png", type: "image/png", text: "AAA" }]],
  },
  {
    label: "a file with no type",
    body: { photo: new File(["z"], "z.bin") },
    wire: [["photo", { file: "z.bin", type: "", text: "z" }]],
  },
  {
    label: "a bare Blob is named 'blob' and keeps its type",
    body: { photo: new Blob(["bb"], { type: "image/png" }) },
    wire: [["photo", { file: "blob", type: "image/png", text: "bb" }]],
  },
  {
    label: "several files repeat the bare name",
    body: { docs: [file("a"), file("b")] },
    wire: [
      ["docs", f("a")],
      ["docs", f("b")],
    ],
  },
  {
    label: "a one-file array is indistinguishable from a single file",
    body: { docs: [file("a")] },
    wire: [["docs", f("a")]],
  },
  {
    label: "the same File twice is two parts",
    body: { docs: [file("a"), file("a")] },
    wire: [
      ["docs", f("a")],
      ["docs", f("a")],
    ],
  },
  {
    label: "an empty file array sends no part (next to another file)",
    body: { photo: file("a"), docs: [] },
    wire: [["photo", f("a")]],
  },
  // ---- arrays that are not all files -----------------------------------------------------------
  {
    label: "files and a null: the name gains []",
    body: { docs: [file("a"), null] },
    wire: [
      ["docs[]", f("a")],
      ["docs[]", ""],
    ],
  },
  {
    label: "files and undefined: undefined is skipped, the name still gains []",
    body: { docs: [file("a"), undefined] },
    wire: [["docs[]", f("a")]],
  },
  {
    label: "files and a string",
    body: { docs: [file("a"), "stored:1"] },
    wire: [
      ["docs[]", f("a")],
      ["docs[]", "stored:1"],
    ],
  },
  {
    label: "[null] next to a file is one empty text part",
    body: { photo: file("a"), docs: [null] },
    wire: [
      ["photo", f("a")],
      ["docs[]", ""],
    ],
  },
  {
    label: "files and null, nulls omitted: [] stays",
    body: { docs: [file("a"), null] },
    resource: { multipart: { nulls: "omit" } },
    wire: [["docs[]", f("a")]],
  },
  {
    label: "files and null, arrays repeat",
    body: { docs: [file("a"), null] },
    resource: { multipart: { arrays: "repeat" } },
    wire: [
      ["docs", f("a")],
      ["docs", ""],
    ],
  },
  {
    label: "files and null, arrays indices",
    body: { docs: [file("a"), null] },
    resource: { multipart: { arrays: "indices" } },
    wire: [
      ["docs[0]", f("a")],
      ["docs[1]", ""],
    ],
  },
  {
    label: "arrays 'indices' never changes an all-file array",
    body: { docs: [file("a"), file("b")] },
    resource: { multipart: { arrays: "indices" } },
    wire: [
      ["docs", f("a")],
      ["docs", f("b")],
    ],
  },
  {
    label: "arrays 'repeat' never changes an all-file array",
    body: { docs: [file("a"), file("b")] },
    resource: { multipart: { arrays: "repeat" } },
    wire: [
      ["docs", f("a")],
      ["docs", f("b")],
    ],
  },
  {
    label: "scalar arrays: brackets by default",
    body: { photo: file("a"), tags: ["x", "y"] },
    wire: [
      ["photo", f("a")],
      ["tags[]", "x"],
      ["tags[]", "y"],
    ],
  },
  {
    label: "scalar arrays: repeat",
    body: { photo: file("a"), tags: ["x", "y"] },
    resource: { multipart: { arrays: "repeat" } },
    wire: [
      ["photo", f("a")],
      ["tags", "x"],
      ["tags", "y"],
    ],
  },
  {
    label: "scalar arrays: indices",
    body: { photo: file("a"), tags: ["x", "y"] },
    resource: { multipart: { arrays: "indices" } },
    wire: [
      ["photo", f("a")],
      ["tags[0]", "x"],
      ["tags[1]", "y"],
    ],
  },
  // ---- arrays of objects and nesting -----------------------------------------------------------
  {
    label: "an array of objects is always indexed",
    body: { docs: [{ file: file("a"), label: "L" }] },
    wire: [
      ["docs[0][file]", f("a")],
      ["docs[0][label]", "L"],
    ],
  },
  {
    label: "two objects: indices, whatever `arrays` says",
    body: { docs: [{ file: file("a") }, { file: file("b") }] },
    resource: { multipart: { arrays: "repeat" } },
    wire: [
      ["docs[0][file]", f("a")],
      ["docs[1][file]", f("b")],
    ],
  },
  {
    label: "a mixed array: a scalar uses [], an object uses its index",
    body: { docs: [1, { a: file("a") }] },
    wire: [
      ["docs[]", "1"],
      ["docs[1][a]", f("a")],
    ],
  },
  {
    label: "nested objects use brackets, nested scalar arrays use []",
    body: { a: { b: { c: file("a") } }, t: [1, 2] },
    wire: [
      ["a[b][c]", f("a")],
      ["t[]", "1"],
      ["t[]", "2"],
    ],
  },
  {
    label: "a file array inside an object repeats its bracketed name",
    body: { group: { files: [file("a"), file("b")] } },
    wire: [
      ["group[files]", f("a")],
      ["group[files]", f("b")],
    ],
  },
  // ---- scalars, null, undefined ----------------------------------------------------------------
  {
    label: "scalars are text; undefined is omitted",
    body: { photo: file("a"), n: 1.5, b: false, big: 10n, d: new Date(0), u: undefined },
    wire: [
      ["photo", f("a")],
      ["n", "1.5"],
      ["b", "false"],
      ["big", "10"],
      ["d", "1970-01-01T00:00:00.000Z"],
    ],
  },
  {
    label: "null is an empty text part",
    body: { photo: file("a"), note: null },
    wire: [
      ["photo", f("a")],
      ["note", ""],
    ],
  },
  {
    label: "null is dropped with nulls: omit",
    body: { photo: file("a"), note: null },
    resource: { multipart: { nulls: "omit" } },
    wire: [["photo", f("a")]],
  },
  // ---- aliases (verbatim part names) -----------------------------------------------------------
  {
    label: "an alias renames a single file part",
    body: { photo: file("a") },
    resource: { fileFields: { photo: { name: "avatar" } } },
    wire: [["avatar", f("a")]],
    many: [["items[0][avatar]", f("a")]],
  },
  {
    label: "an alias 'files[]' on an all-file array gives repeated files[]",
    body: { docs: [file("a"), file("b")] },
    resource: { fileFields: { docs: { name: "files[]" } } },
    wire: [
      ["files[]", f("a")],
      ["files[]", f("b")],
    ],
    many: [
      ["items[0][files[]]", f("a")],
      ["items[0][files[]]", f("b")],
    ],
  },
  {
    label: "an alias 'docs[]' is only right for an all-file array: with a null it becomes docs[][]",
    body: { docs: [file("a"), null] },
    resource: { fileFields: { docs: { name: "docs[]" } } },
    wire: [
      ["docs[][]", f("a")],
      ["docs[][]", ""],
    ],
    many: [
      ["items[0][docs[]][]", f("a")],
      ["items[0][docs[]][]", ""],
    ],
  },
  {
    label: "an alias on an array of objects keeps the index suffix",
    body: { docs: [{ file: file("a") }] },
    resource: { fileFields: { docs: { name: "docs[]" } } },
    wire: [["docs[][0][file]", f("a")]],
    many: [["items[0][docs[]][0][file]", f("a")]],
  },
  {
    label:
      "an alias applies to the declared top-level field only, not to a nested key of that name",
    body: { group: { docs: [file("a")] } },
    resource: { fileFields: { docs: { name: "X" } } },
    wire: [["group[docs]", f("a")]],
  },
  // ---- jsonFields ------------------------------------------------------------------------------
  {
    label: "a jsonFields entry is one JSON text part",
    body: { photo: file("a"), meta: { a: [1, null], b: "x" } },
    resource: { multipart: { jsonFields: ["meta"] } },
    wire: [
      ["photo", f("a")],
      ["meta", '{"a":[1,null],"b":"x"}'],
    ],
  },
  {
    label: "an undefined jsonFields entry sends no part",
    body: { photo: file("a"), meta: undefined },
    resource: { multipart: { jsonFields: ["meta"] } },
    wire: [["photo", f("a")]],
  },
  // ---- key transforms (names as sent) ----------------------------------------------------------
  {
    label: "snake_case request keys rename every part, nested keys and jsonFields content included",
    body: {
      profilePhoto: file("a"),
      extraDocs: [file("b"), file("c")],
      userName: "n",
      nested: { someKey: [1] },
      metaData: { innerKey: 1 },
    },
    resource: {
      fileFields: ["profilePhoto", "extraDocs"],
      multipart: { jsonFields: ["metaData"] },
    },
    root: { transforms: { request: { keys: "snake_case" } } },
    wire: [
      ["profile_photo", f("a")],
      ["extra_docs", f("b")],
      ["extra_docs", f("c")],
      ["user_name", "n"],
      ["nested[some_key][]", "1"],
      ["meta_data", '{"inner_key":1}'],
    ],
  },
  {
    label: "an alias is not transformed",
    body: { profilePhoto: file("a") },
    resource: { fileFields: { profilePhoto: { name: "ProfilePhoto" } } },
    root: { transforms: { request: { keys: "snake_case" } } },
    wire: [["ProfilePhoto", f("a")]],
    many: [["items[0][ProfilePhoto]", f("a")]],
  },
];

describe("create, update and patch send the same parts", () => {
  it.each(rows)("$label", async (row) => {
    for (const op of ["create", "update", "patch"] as const) {
      const { users, seen } = setup(row.resource, row.root);
      await (op === "create" ? users.create!(row.body) : users[op]!(1, row.body));
      expect(await wire(seen[0]!), op).toEqual(row.wire);
      expect(seen[0]!.headers.has("content-type"), `${op} sets no Content-Type`).toBe(false);
    }
  });
});

describe("createMany sends each record under items[i][...]", () => {
  it.each(rows)("$label", async (row) => {
    const { users, seen } = setup(row.resource, row.root);
    await users.createMany!([row.body]);
    expect(await wire(seen[0]!)).toEqual(row.many ?? derived(row.wire));
  });

  it("indexes every record and keeps each record's own parts together", async () => {
    const { users, seen } = setup();
    await users.createMany!([
      { photo: file("a"), docs: [file("b"), file("c")] },
      { docs: [file("d"), null], tags: ["x"] },
      { note: "no file here" },
    ]);
    expect(await wire(seen[0]!)).toEqual([
      ["items[0][photo]", f("a")],
      ["items[0][docs]", f("b")],
      ["items[0][docs]", f("c")],
      ["items[1][docs][]", f("d")],
      ["items[1][docs][]", ""],
      ["items[1][tags][]", "x"],
      ["items[2][note]", "no file here"],
    ]);
  });
});

describe("what is not multipart", () => {
  it("a body with no file anywhere stays JSON: an empty array is sent as []", async () => {
    const { users, seen } = setup();
    await users.update!(1, { name: "n", docs: [] });
    expect(seen[0]!.body).toBe('{"name":"n","docs":[]}');
    expect(seen[0]!.headers.get("content-type")).toBe("application/json");
    await users.patch!(1, { docs: [null] });
    expect(seen[1]!.body).toBe('{"docs":[null]}');
  });

  it("an empty array next to a file sends nothing for it: clearing a list needs the backend's own signal", async () => {
    const { users, seen } = setup();
    await users.patch!(1, { photo: file("a"), docs: [] });
    expect((await wire(seen[0]!)).map(([name]) => name)).toEqual(["photo"]);
  });

  it("dataFormat 'multipart' on an operation encodes a file-free body with the same rules", async () => {
    const { users, seen } = setup({
      operations: {
        form: { kind: "write", method: "POST", path: "/form", dataFormat: "multipart" },
      },
    });
    await users.form!({ name: "n", tags: ["x", "y"], docs: [] });
    expect(await wire(seen[0]!)).toEqual([
      ["name", "n"],
      ["tags[]", "x"],
      ["tags[]", "y"],
    ]);
  });

  it("a caller-built FormData is sent as is: the way to use any other backend convention", async () => {
    const { users, seen } = setup();
    const form = new FormData();
    form.append("files[0]", file("a"));
    form.append("files[1]", file("b"));
    form.append("meta", "m");
    await users.create!(form);
    expect(seen[0]!.body).toBe(form);
    expect(await wire(seen[0]!)).toEqual([
      ["files[0]", f("a")],
      ["files[1]", f("b")],
      ["meta", "m"],
    ]);
    expect(seen[0]!.headers.has("content-type")).toBe(false);
  });

  it("a configured JSON Content-Type never reaches a multipart request (the boundary is generated)", async () => {
    const { users, seen } = setup(
      {},
      { headers: { "Content-Type": "application/json", "X-Kept": "1" } },
    );
    await users.create!({ photo: file("a") });
    expect(seen[0]!.headers.has("content-type")).toBe(false);
    expect(seen[0]!.headers.get("x-kept")).toBe("1");
  });

  it("a file in a field that is not declared is still sent as a part (live); the file rules do not see it", async () => {
    const { users, seen } = setup({ fileFields: { photo: { maxSize: 1 } } });
    await users.create!({ photo: file("a", "x"), other: file("big", "x".repeat(50)) });
    expect(await wire(seen[0]!)).toEqual([
      ["photo", { file: "a", type: "text/plain", text: "x" }],
      ["other", { file: "big", type: "text/plain", text: "x".repeat(50) }],
    ]);
  });
});
