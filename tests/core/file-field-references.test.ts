import { defineApi, mockFiles, type TransportRequest } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";

/**
 * FILE-012: a declared file field takes uploaded content (`File | Blob`) in its type. A string is a
 * persisted reference, not content: the types do not offer it, the runtime never validates, uploads
 * or fetches it and passes it through unchanged, and a mocked resource keeps the file behind one of
 * its own `mock-file://` references alive. This is the existing, tested behavior; it is pinned here
 * so it stays one contract: typed as upload, tolerated as reference (with a cast).
 */

type User = {
  id: number;
  name: string;
  avatar: string;
  docs: string[];
  banner?: string | null;
  cover: string | null;
};

const file = (name = "a.png", content = "x") => new File([content], name, { type: "image/png" });
const resource = { path: "/users", fileFields: ["avatar", "docs", "banner", "cover"] };

describe("a stored reference in a declared file field (live)", () => {
  function live() {
    const seen: TransportRequest[] = [];
    const transport = createFakeTransport((request) => {
      seen.push(request);
      return { body: request.url.endsWith("/bulk") ? [] : { id: 1 } };
    });
    const api = defineApi<{ users: User }>()({
      baseURL: "https://api.example.com",
      transport,
      resources: {
        users: {
          ...resource,
          operations: { importOne: { kind: "write", method: "POST", path: "/import" } },
        },
      },
    } as never) as never as { users: Record<string, (...args: unknown[]) => Promise<unknown>> };
    return { api, seen };
  }
  const parts = (body: unknown) =>
    [...(body as FormData).entries()].map(([k, v]) => `${k}=${typeof v === "string" ? v : "File"}`);

  it("is sent as an ordinary value, and nothing is uploaded or fetched for it", async () => {
    const { api, seen } = live();
    for (const op of ["create", "update", "patch"] as const) {
      seen.length = 0;
      const args =
        op === "create"
          ? [{ avatar: "https://cdn.example.com/a.png" }]
          : [1, { avatar: "https://cdn.example.com/a.png" }];
      await api.users[op]!(...args);
      expect(seen).toHaveLength(1); // one API request: the URL itself is never requested
      expect(seen[0]!.url).toContain("https://api.example.com/users");
      expect(seen[0]!.body).toBe('{"avatar":"https://cdn.example.com/a.png"}');
    }
  });

  it("is one text part next to an uploaded file", async () => {
    const { api, seen } = live();
    await api.users.patch!(1, { avatar: "stored:abc", docs: [file()] });
    expect(parts(seen[0]!.body)).toEqual(["avatar=stored:abc", "docs=File"]);
    seen.length = 0;
    await api.users.create!({ docs: ["stored:1", file(), "stored:2"] });
    expect(parts(seen[0]!.body)).toEqual(["docs[]=stored:1", "docs[]=File", "docs[]=stored:2"]);
  });

  it("works in bulk records and in a custom operation (whose body is not typed)", async () => {
    const { api, seen } = live();
    await api.users.createMany!([{ avatar: "stored:1" }, { avatar: file() }]);
    expect(parts(seen[0]!.body)).toEqual(["items[0][avatar]=stored:1", "items[1][avatar]=File"]);
    await api.users.importOne!({ avatar: "stored:x" });
    expect(seen[1]!.body).toBe('{"avatar":"stored:x"}');
  });

  it("omitted and undefined keys are not sent; null is sent as null (or an empty part)", async () => {
    const { api, seen } = live();
    await api.users.patch!(1, { name: "n", banner: undefined });
    expect(seen[0]!.body).toBe('{"name":"n"}');
    await api.users.patch!(1, { cover: null });
    expect(seen[1]!.body).toBe('{"cover":null}');
    await api.users.patch!(1, { cover: null, docs: [file()] });
    expect(parts(seen[2]!.body)).toEqual(["cover=", "docs=File"]);
  });
});

describe("a stored reference in a declared file field (mocked)", () => {
  function mocked() {
    const api = defineApi<{ users: User; teams: { id: number; logo: string } }>()({
      baseURL: "https://api.example.com",
      resources: {
        users: { ...resource, mock: [{ id: 1, name: "Ada", avatar: null }] },
        teams: { path: "/teams", fileFields: ["logo"], mock: [{ id: 1, logo: null }] },
      },
    } as never) as never as {
      users: Record<string, (...args: unknown[]) => Promise<Record<string, unknown>>>;
      teams: Record<string, (...args: unknown[]) => Promise<Record<string, unknown>>>;
    };
    return { api, files: mockFiles(api as never) };
  }
  const refs = (value: unknown) => (Array.isArray(value) ? value : [value]) as string[];

  it("keeps the file alive when the same stored reference is sent back (update and patch)", async () => {
    const { api, files } = mocked();
    const user = await api.users.create!({
      name: "n",
      avatar: file("1.png", "one"),
      docs: [file("d.png")],
    });
    const avatar = user.avatar as string;
    const docs = user.docs as string[];
    await api.users.update!(user.id, { name: "n2", avatar, docs, cover: null });
    expect(files.size).toBe(2);
    expect(files.get(avatar)?.text()).toBe("one");
    await api.users.patch!(user.id, { avatar });
    expect(files.has(avatar)).toBe(true);
    expect((await api.users.getById!(user.id)).avatar).toBe(avatar);
  });

  it("mixes an existing reference with a new file in one array", async () => {
    const { api, files } = mocked();
    const user = await api.users.create!({ docs: [file("1.png", "one")] });
    const kept = (user.docs as string[])[0]!;
    const next = await api.users.patch!(user.id, { docs: [kept, file("2.png", "two")] });
    expect(refs(next.docs)).toHaveLength(2);
    expect(refs(next.docs)[0]).toBe(kept);
    expect(files.size).toBe(2);
    expect(files.get(refs(next.docs)[1]!)?.text()).toBe("two");
  });

  it("a record that no longer references a file frees it; a shared one stays", async () => {
    const { api, files } = mocked();
    const a = await api.users.create!({ avatar: file("shared.png", "shared") });
    const ref = a.avatar as string;
    const b = await api.users.create!({ avatar: ref });
    await api.users.patch!(a.id, { avatar: null });
    expect(files.has(ref)).toBe(true); // `b` still owns it
    await api.users.patch!(b.id, { avatar: null });
    expect(files.has(ref)).toBe(false);
    expect(files.size).toBe(0);
  });

  it("an update (replace) that omits the field drops the file, a patch that omits it keeps it", async () => {
    const { api, files } = mocked();
    const user = await api.users.create!({ name: "n", avatar: file() });
    await api.users.patch!(user.id, { name: "renamed" });
    expect(files.size).toBe(1);
    await api.users.update!(user.id, { name: "replaced" });
    expect(files.size).toBe(0);
  });

  it("an arbitrary string is stored as given, and creates no virtual file", async () => {
    const { api, files } = mocked();
    const user = await api.users.create!({ avatar: "https://cdn.example.com/a.png" });
    expect(user.avatar).toBe("https://cdn.example.com/a.png");
    expect(files.size).toBe(0);
    const [bulk] = (await api.users.createMany!([{ avatar: "stored:bulk" }])) as unknown as Array<
      Record<string, unknown>
    >;
    expect(bulk!.avatar).toBe("stored:bulk");
    expect(files.size).toBe(0);
  });

  it("a reference the mock does not hold is not resolved or validated: it stays an opaque string", async () => {
    const { api, files } = mocked();
    const user = await api.users.create!({ avatar: "mock-file://not-in-this-store/x.png" });
    expect(user.avatar).toBe("mock-file://not-in-this-store/x.png");
    expect(files.size).toBe(0);
    expect(files.has("mock-file://not-in-this-store/x.png")).toBe(false);
  });
});

/**
 * Compile-time contract (checked by `tsc -p tests/tsconfig.json`; never called). A declared file
 * field accepts `File | Blob` (arrays for list fields), plus `null` / omission where the entity
 * allows them. A string is a type error; custom operations are not rewritten.
 */
const typed = () => {
  const api = defineApi<{ users: User }>()({
    baseURL: "https://api.example.com",
    resources: {
      users: {
        path: "/users",
        fileFields: ["avatar", "docs", "banner", "cover"],
        operations: { importOne: { kind: "write", method: "POST", path: "/import" } },
      },
    },
  });
  const upload = file();
  const blob = new Blob(["x"]);

  // Uploaded content, everywhere a write takes one.
  void api.users.create({ name: "n", avatar: upload, docs: [upload, blob], cover: null });
  void api.users.create({ name: "n", avatar: blob, docs: [], cover: blob, banner: null });
  void api.users.update(1, { name: "n", avatar: upload, docs: [blob], cover: null });
  void api.users.patch(1, { avatar: upload });
  void api.users.createMany([{ name: "n", avatar: upload, docs: [], cover: null }]);

  // Omission keeps the field out of the request (optional on update / patch).
  void api.users.update(1, { name: "n", docs: [], cover: null });
  void api.users.patch(1, { name: "n" });
  void api.users.patch(1, { banner: null });

  // A stored reference is not uploaded content.
  const stored = "https://cdn.example.com/a.png";
  // @ts-expect-error create: a string is not a File | Blob
  void api.users.create({ name: "n", avatar: stored, docs: [], cover: null });
  // @ts-expect-error update: a string is not a File | Blob
  void api.users.update(1, { name: "n", avatar: "stored:1", docs: [], cover: null });
  // @ts-expect-error patch: a string is not a File | Blob
  void api.users.patch(1, { avatar: "stored:1" });
  // @ts-expect-error patch: an array of strings is not an array of File | Blob
  void api.users.patch(1, { docs: ["stored:1"] });
  // @ts-expect-error createMany: a string is not a File | Blob
  void api.users.createMany([{ name: "n", avatar: "stored:1", docs: [], cover: null }]);
  // @ts-expect-error raw bytes are not a File | Blob either
  void api.users.patch(1, { avatar: new Uint8Array(1) });
  // @ts-expect-error a non-nullable field does not take null
  void api.users.patch(1, { avatar: null });

  // The documented escape hatch for a reference the application already holds.
  void api.users.patch(1, { avatar: "stored:1" as never });

  // A custom operation's body is not rewritten: it stays whatever the caller sends.
  void api.users.importOne({ avatar: "stored:1" });
};
void typed;

describe("the declared-field input types", () => {
  it("are enforced at compile time (this file typechecks with its @ts-expect-error lines)", () => {
    expect(typeof typed).toBe("function");
  });
});
