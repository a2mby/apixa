/** @vitest-environment jsdom */
import { AbortError, MockError, ValidationError, defineApi, mockFiles } from "@apixa/core";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useResourceMutation } from "../../packages/react/src/use-resource-mutation.js";
import { useResourceQuery } from "../../packages/react/src/use-resource-query.js";
import { newClient, wrap } from "../helpers/query.js";

/**
 * Cross-system workflows: Core operations, inline Mocking with its virtual file store, Files
 * (`fileFields`, rules) and TanStack (queries, mutations, optimistic layers, invalidation) on one
 * definition. Component suites already cover each piece; these tests check that they agree with each
 * other at every step: what the cache shows, what the mock store holds, and which virtual files exist.
 */

afterEach(cleanup);

type User = { id: number; name: string; avatar?: string | null };
type Doc = { id: number; title: string; files?: string[] };

function makeApi() {
  return defineApi<{ users: User; docs: Doc }>()({
    baseURL: "https://api.example.test",
    resources: {
      users: {
        path: "/users",
        fileFields: { avatar: { maxSize: 64, accept: ["image/*"] } },
        mock: [{ id: 1, name: "Ada", avatar: null }],
      },
      docs: {
        path: "/docs",
        fileFields: { files: { max: 3 } },
        mock: [{ id: 100, title: "Index" }],
      },
    },
  });
}

const image = (bytes: number, name = "photo.png") =>
  new File([new Uint8Array(bytes)], name, { type: "image/png" });
const pdf = (text: string, name = "doc.pdf") => new File([text], name, { type: "application/pdf" });

/**
 * The parts of an error that loggers, toasts and error boundaries print: message, stack, cause chain
 * and `violations`. Documented promise: none of them names a file or contains its bytes. (The error's
 * `request.body` is the caller's own body, the same object TanStack keeps as `mutation.variables`.)
 */
function errorText(error: unknown): string {
  const parts: string[] = [];
  for (
    let e = error as { message?: unknown; stack?: unknown; cause?: unknown } | undefined, i = 0;
    e && i < 8;
    e = e.cause as typeof e, i++
  ) {
    parts.push(String(e.message), String(e.stack));
  }
  parts.push(
    String(error),
    JSON.stringify((error as { violations?: unknown } | null)?.violations ?? null),
  );
  return parts.join("\n");
}

/** Every `mock-file://` reference held by `rows`, for comparing with the virtual store. */
const refsOf = (rows: ReadonlyArray<Record<string, unknown>>, field: string) =>
  rows.flatMap((row) => {
    const value = row[field];
    return (Array.isArray(value) ? value : [value]).filter(
      (ref): ref is string => typeof ref === "string" && ref.startsWith("mock-file://"),
    );
  });

/** The virtual store holds exactly the files the records reference: no orphan, no missing file. */
function expectNoOrphans(api: ReturnType<typeof makeApi>, refs: string[]) {
  const stored = mockFiles(api)
    .list()
    .map((meta) => meta.ref)
    .sort();
  expect(stored).toEqual([...new Set(refs)].sort());
}

describe("Scenario A: profile management", () => {
  it("create, upload, update, read, replace and delete keep cache, records and files in step", async () => {
    const api = makeApi();
    const client = newClient();
    const { result } = renderHook(
      () => ({
        list: useResourceQuery(api.users, { queryKey: ["users"] }),
        detail: useResourceQuery(api.users, {
          queryKey: ["users"],
          operation: "getById",
          args: [1],
        }),
        users: useResourceMutation(api.users, { queryKey: ["users"] }),
      }),
      { wrapper: wrap(client) },
    );
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    await waitFor(() => expect(result.current.detail.isSuccess).toBe(true));

    // 1-2. Create a user with a profile image: the list refetches and shows the stored reference.
    let created!: User;
    await act(async () => {
      created = await result.current.users.create({ name: "Grace", avatar: image(8) });
    });
    expect(created.avatar).toMatch(/^mock-file:\/\//);
    await waitFor(() => expect(result.current.list.data).toHaveLength(2));
    expect(mockFiles(api).get(created.avatar!)!.meta.type).toBe("image/png");

    // 3-5. Update the seeded user's record: the detail entry is invalidated and refetched.
    await act(async () => {
      await result.current.users.patch(1, { name: "Ada Lovelace" });
    });
    await waitFor(() => expect(result.current.detail.data?.name).toBe("Ada Lovelace"));

    // 6. Replace the image: the old file has no owner any more and is collected.
    const first = created.avatar!;
    let replaced!: User;
    await act(async () => {
      replaced = await result.current.users.patch(created.id, { avatar: image(4, "new.png") });
    });
    expect(replaced.avatar).not.toBe(first);
    expect(mockFiles(api).has(first)).toBe(false);
    await waitFor(() =>
      expect(result.current.list.data?.find((u) => u.id === created.id)?.avatar).toBe(
        replaced.avatar,
      ),
    );

    // 7-8. Delete the user: its file goes with it, and the cached list follows.
    await act(async () => {
      await result.current.users.delete(created.id);
    });
    await waitFor(() => expect(result.current.list.data).toHaveLength(1));
    expect(mockFiles(api).size).toBe(0);
    expectNoOrphans(api, refsOf(await api.users.getAll(), "avatar"));
  });
});

describe("Scenario B: document management", () => {
  it("createMany, multi-file updates, deletes and optimistic lists end with no orphaned file", async () => {
    const api = makeApi();
    const client = newClient();
    const { result } = renderHook(
      () => ({
        list: useResourceQuery(api.docs, { queryKey: ["docs"] }),
        docs: useResourceMutation(api.docs, {
          queryKey: ["docs"],
          mutations: {
            update: {
              optimistic: {
                list: (current, [id, body]) =>
                  current.map((doc) =>
                    doc.id === id ? { ...doc, title: body.title ?? doc.title } : doc,
                  ),
              },
            },
          },
        }),
      }),
      { wrapper: wrap(client) },
    );
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));

    // 1-2. Several documents with several files each, in one bulk call.
    let docs!: Doc[];
    await act(async () => {
      docs = await result.current.docs.createMany([
        { title: "Spec", files: [pdf("a"), pdf("b")] },
        { title: "Notes", files: [pdf("c")] },
        { title: "Draft", files: [] },
      ]);
    });
    expect(docs.map((d) => d.files?.length)).toEqual([2, 1, 0]);
    expect(mockFiles(api).size).toBe(3);

    // 3. The list shows them (createMany invalidated it).
    await waitFor(() => expect(result.current.list.data).toHaveLength(4));

    // 4. Update one: keep one existing file, add a new one, drop the other. The optimistic title is
    // visible before the write commits.
    const [spec, notes] = docs as [Doc, Doc];
    const kept = spec.files![0]!;
    const dropped = spec.files![1]!;
    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.docs.update(spec.id, {
        title: "Spec v2",
        files: [kept, pdf("d")] as never,
      });
    });
    await waitFor(() =>
      expect(result.current.list.data?.find((d) => d.id === spec.id)?.title).toBe("Spec v2"),
    );
    await act(async () => {
      await pending;
    });
    expect(mockFiles(api).has(kept)).toBe(true);
    expect(mockFiles(api).has(dropped)).toBe(false);

    // 5. Delete another: its file goes; the list follows.
    await act(async () => {
      await result.current.docs.delete(notes.id);
    });
    await waitFor(() => expect(result.current.list.data).toHaveLength(3));
    const rows = await api.docs.getAll();
    expect(result.current.list.data).toEqual(rows);
    expectNoOrphans(api, refsOf(rows, "files"));
  });

  it("a createMany whose later record breaks a file rule writes nothing at all", async () => {
    const api = makeApi();
    await expect(
      api.docs.createMany([
        { title: "ok", files: [pdf("a")] },
        { title: "too many", files: [pdf("1"), pdf("2"), pdf("3"), pdf("4")] },
      ]),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await api.docs.getAll()).toEqual([{ id: 100, title: "Index" }]);
    expect(mockFiles(api).size).toBe(0);
    // The failed call consumed no id: the next record gets the first free one.
    const next = await api.docs.create({ title: "after", files: [] });
    expect(next.id).toBe(101);
  });
});

describe("Scenario C: concurrent uploads with optimistic layers", () => {
  function setup() {
    const api = makeApi();
    const client = newClient();
    const { result } = renderHook(
      () => ({
        list: useResourceQuery(api.users, { queryKey: ["users"] }),
        users: useResourceMutation(api.users, {
          queryKey: ["users"],
          mutations: {
            patch: {
              optimistic: {
                list: (current, [id, body]) =>
                  current.map((user) =>
                    user.id === id ? { ...user, name: body.name ?? user.name } : user,
                  ),
              },
            },
          },
        }),
      }),
      { wrapper: wrap(client) },
    );
    return { api, client, result };
  }

  it("one upload fails and one succeeds on the same record: only the failed layer rolls back", async () => {
    const { api, client, result } = setup();
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    const secretName = "passport-scan-4471.png";

    let failure: unknown;
    let success!: User;
    await act(async () => {
      const failing = result.current.users
        .patch(1, { name: "Rejected", avatar: image(500, secretName) })
        .catch((error: unknown) => (failure = error));
      const passing = result.current.users
        .patch(1, { name: "Accepted", avatar: image(8) })
        .then((user) => (success = user));
      await Promise.all([failing, passing]);
    });
    await waitFor(() => expect(result.current.list.isFetching).toBe(false));

    // The successful upload stays committed: record, file and cache agree.
    const stored = await api.users.getById(1);
    expect(stored).toEqual(success);
    expect(stored.name).toBe("Accepted");
    expect(mockFiles(api).has(stored.avatar!)).toBe(true);
    expect(result.current.list.data?.find((u) => u.id === 1)).toEqual(stored);

    // The failed one changed nothing and its error says nothing about the file.
    expect(failure).toBeInstanceOf(ValidationError);
    expect((failure as ValidationError).violations.map((v) => v.code)).toEqual(["FILE_TOO_LARGE"]);
    expect(errorText(failure)).not.toContain(secretName);
    const mutations = client.getMutationCache().getAll();
    expect(mutations.map((m) => m.state.status).sort()).toEqual(["error", "success"]);
    for (const mutation of mutations)
      expect(errorText(mutation.state.error)).not.toContain(secretName);

    expectNoOrphans(api, refsOf(await api.users.getAll(), "avatar"));
  });

  it("the failure settling last cannot erase the success that settled first", async () => {
    const { api, result } = setup();
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    // A file of an accepted type, but over maxSize, fails before any write; the success commits.
    await act(async () => {
      await result.current.users.patch(1, { name: "First", avatar: image(8) });
    });
    await act(async () => {
      await result.current.users
        .patch(1, { name: "Second", avatar: image(500) })
        .catch(() => undefined);
    });
    await waitFor(() => expect(result.current.list.isFetching).toBe(false));
    expect(result.current.list.data?.[0]?.name).toBe("First");
    expect((await api.users.getById(1)).name).toBe("First");
    expect(mockFiles(api).size).toBe(1);
  });

  it("cancelling an upload with a caller signal rolls back its layer and stores no file", async () => {
    const { api, result } = setup();
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    const controller = new AbortController();
    let failure: unknown;
    await act(async () => {
      const call = result.current.users
        .patch(1, { name: "Cancelled", avatar: image(8) }, { signal: controller.signal })
        .catch((error: unknown) => (failure = error));
      controller.abort();
      await call;
    });
    await waitFor(() => expect(result.current.list.isFetching).toBe(false));
    expect(failure).toBeInstanceOf(AbortError);
    expect(result.current.list.data?.[0]?.name).toBe("Ada");
    expect(await api.users.getById(1)).toEqual({ id: 1, name: "Ada", avatar: null });
    expect(mockFiles(api).size).toBe(0);
  });

  it("a write the store refuses after staging its file (duplicate id) leaves no file behind", async () => {
    const { api, result } = setup();
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    let failure: unknown;
    await act(async () => {
      await result.current.users
        .create({ id: 1, name: "Duplicate", avatar: image(8) })
        .catch((error: unknown) => (failure = error));
    });
    expect(failure).toBeInstanceOf(MockError);
    expect((failure as MockError).code).toBe("MOCK_DUPLICATE_ID");
    expect(mockFiles(api).size).toBe(0);
    expect(await api.users.getAll()).toHaveLength(1);
  });
});

describe("virtual file ownership across resources and clients", () => {
  it("a file shared by two resources lives until its last owner is gone", async () => {
    const api = makeApi();
    const user = await api.users.create({ name: "Owner", avatar: image(8) });
    const ref = user.avatar!;
    const doc = await api.docs.create({ title: "Shares the avatar", files: [ref] as never });
    await api.users.delete(user.id);
    expect(mockFiles(api).has(ref)).toBe(true);
    await api.docs.delete(doc.id);
    expect(mockFiles(api).has(ref)).toBe(false);
    expect(mockFiles(api).size).toBe(0);
  });

  it("documented contract: a reference this store does not hold is kept verbatim and creates no file", async () => {
    const a = makeApi();
    const b = makeApi();
    const foreign = (await a.users.create({ name: "In A", avatar: image(8) })).avatar!;
    const copied = await b.users.create({ name: "In B", avatar: foreign as never });
    expect(copied.avatar).toBe(foreign);
    expect(mockFiles(b).has(foreign)).toBe(false);
    expect(mockFiles(b).size).toBe(0);
    // Deleting it in B never touches A's file.
    await b.users.delete(copied.id);
    expect(mockFiles(a).has(foreign)).toBe(true);
  });

  it("the nested-file refusal is preserved through the mutation hook", async () => {
    const api = makeApi();
    const { result } = renderHook(() => useResourceMutation(api.users, { queryKey: ["users"] }), {
      wrapper: wrap(newClient()),
    });
    let failure: unknown;
    await act(async () => {
      await result.current
        .create({ name: "Nested", avatar: { file: image(8) } as never })
        .catch((error: unknown) => (failure = error));
    });
    expect(failure).toBeInstanceOf(MockError);
    expect((failure as MockError).code).toBe("MOCK_INVALID_INPUT");
    expect(mockFiles(api).size).toBe(0);
  });
});
