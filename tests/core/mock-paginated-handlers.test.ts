import { defineApi, ParseError } from "@apixa/core";
import { describe, expect, it } from "vitest";

/**
 * Paginated declarative handlers. An array is an unpaginated collection: the engine slices
 * it into the standard envelope (`paginateList` / `slicePage`). Any other object is a
 * finished page: it is returned as the same reference and is not sliced again. The
 * pagination contract is checked with the rest of the client-side response work, after
 * the handler's writes have committed.
 */
type Row = { id: number; name: string; role: string };
const seed = (): Row[] => [
  { id: 1, name: "Ada", role: "admin" },
  { id: 2, name: "Bob", role: "editor" },
  { id: 3, name: "Cy", role: "viewer" },
  { id: 4, name: "Di", role: "admin" },
  { id: 5, name: "Eve", role: "editor" },
];

type Call = (...args: any[]) => Promise<any>;
type UsersApi = {
  users: Record<string, any> & {
    getById(id: number): Promise<Row>;
    count(): Promise<number>;
    exists(id: number): Promise<boolean>;
  };
};

function client(operations: Record<string, unknown>): UsersApi {
  return defineApi({
    baseURL: "https://x.dev",
    resources: {
      users: {
        path: "/users",
        mock: seed(),
        operations: operations as never,
      },
    },
  }) as never;
}

describe("a handler array is paginated by the engine", () => {
  it("builds the page envelope from the array and the caller's page query", async () => {
    let seen: Record<string, unknown> | undefined;
    const api = client({
      everyone: {
        kind: "read",
        method: "GET",
        path: "/everyone",
        pagination: "page",
        mock: ({ records, query }: { records: readonly Row[]; query: Record<string, unknown> }) => {
          seen = query;
          return records;
        },
      },
    });
    await expect(api.users.everyone({ query: { page: 2, pageSize: 2 } })).resolves.toEqual({
      data: [seed()[2], seed()[3]],
      total: 5,
      page: 2,
      pageSize: 2,
    });
    expect(seen).toEqual({ page: 2, pageSize: 2 });
  });

  it("uses page 1 and pageSize 20 when the caller omits them", async () => {
    let seen: Record<string, unknown> | undefined;
    const api = client({
      everyone: {
        kind: "read",
        method: "GET",
        path: "/everyone",
        pagination: "page",
        mock: ({ records, query }: { records: readonly Row[]; query: Record<string, unknown> }) => {
          seen = query;
          return records;
        },
      },
    });
    const page = (await api.users.everyone()) as {
      data: Row[];
      total: number;
      page: number;
      pageSize: number;
    };
    expect(seen).toEqual({});
    expect(page.total).toBe(5);
    expect(page.page).toBe(1);
    expect(page.pageSize).toBe(20);
    expect(page.data.map((row) => row.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it("reports total from the handler array, after the handler has filtered it", async () => {
    const api = client({
      admins: {
        kind: "read",
        method: "GET",
        path: "/admins",
        pagination: "page",
        mock: ({ records, query }: { records: readonly Row[]; query: Record<string, unknown> }) =>
          records.filter((row) => row.role === query.role),
      },
    });
    await expect(
      api.users.admins({ query: { role: "admin", page: 2, pageSize: 1 } }),
    ).resolves.toEqual({
      data: [{ id: 4, name: "Di", role: "admin" }],
      total: 2,
      page: 2,
      pageSize: 1,
    });
  });

  it("builds the cursor envelope, including a null nextCursor on the last page", async () => {
    const api = client({
      window: {
        kind: "read",
        method: "GET",
        path: "/window",
        pagination: "cursor",
        mock: ({ records }: { records: readonly Row[] }) => records,
      },
    });
    const first = (await api.users.window({ query: { pageSize: 2 } })) as {
      data: Row[];
      nextCursor: string | null;
    };
    expect(first).toEqual({
      data: [seed()[0], seed()[1]],
      nextCursor: "2",
    });
    const last = (await api.users.window({ query: { cursor: "4", pageSize: 2 } })) as {
      data: Row[];
      nextCursor: string | null;
    };
    expect(last).toEqual({
      data: [seed()[4]],
      nextCursor: null,
    });
  });

  it("builds the offset envelope and a null nextOffset past the end", async () => {
    const api = client({
      slice: {
        kind: "read",
        method: "GET",
        path: "/slice",
        pagination: "offset",
        mock: ({ records }: { records: readonly Row[] }) => records,
      },
    });
    await expect(api.users.slice({ query: { offset: 1, pageSize: 2 } })).resolves.toEqual({
      data: [seed()[1], seed()[2]],
      total: 5,
      offset: 1,
      pageSize: 2,
      nextOffset: 3,
    });
    await expect(api.users.slice({ query: { offset: 4, pageSize: 2 } })).resolves.toEqual({
      data: [seed()[4]],
      total: 5,
      offset: 4,
      pageSize: 2,
      nextOffset: null,
    });
  });

  it("paginates an empty array into an empty window", async () => {
    const api = client({
      none: {
        kind: "read",
        method: "GET",
        path: "/none",
        pagination: "page",
        mock: () => [],
      },
    });
    await expect(api.users.none({ query: { page: 1, pageSize: 2 } })).resolves.toEqual({
      data: [],
      total: 0,
      page: 1,
      pageSize: 2,
    });
  });

  it("shares the window items with the array the handler returned", async () => {
    let handed: Row[] | undefined;
    const api = client({
      everyone: {
        kind: "read",
        method: "GET",
        path: "/everyone",
        pagination: "page",
        mock: ({ records }: { records: readonly Row[] }) => {
          handed = [...records];
          return handed;
        },
      },
    });
    const page = (await api.users.everyone({ query: { page: 1, pageSize: 1 } })) as {
      data: Row[];
    };
    expect(page.data).not.toBe(handed);
    expect(page.data[0]).toBe(handed![0]);
    page.data[0]!.name = "Edited";
    expect(handed![0]!.name).toBe("Edited");
    expect((await api.users.getById(1)).name).toBe("Ada");
  });
});

describe("a handler page object is preserved", () => {
  it("returns the same page object and does not slice it to the query", async () => {
    const built = {
      data: seed(),
      total: 99,
      page: 7,
      pageSize: 1,
      extra: "stay",
    };
    const api = client({
      custom: {
        kind: "read",
        method: "GET",
        path: "/custom",
        pagination: "page",
        mock: () => built,
      },
    });
    const page = await api.users.custom({ query: { page: 2, pageSize: 1 } });
    expect(page).toBe(built);
    expect(page).toEqual(built);
  });

  it("returns the same cursor page", async () => {
    const built = { data: [{ id: 9 }], nextCursor: "kept" };
    const api = client({
      custom: {
        kind: "read",
        method: "GET",
        path: "/custom",
        pagination: "cursor",
        mock: () => built,
      },
    });
    expect(await api.users.custom({ query: { cursor: "4", pageSize: 1 } })).toBe(built);
  });

  it("returns the same offset page", async () => {
    const built = {
      data: [{ id: 9 }],
      total: 3,
      offset: 8,
      pageSize: 1,
      nextOffset: 9,
      marker: "stay",
    };
    const api = client({
      custom: {
        kind: "read",
        method: "GET",
        path: "/custom",
        pagination: "offset",
        mock: () => built,
      },
    });
    expect(await api.users.custom({ query: { offset: 0, pageSize: 2 } })).toBe(built);
  });
});

describe("pagination contract check after commit", () => {
  it("rejects a finished page that misses required metadata and keeps the write", async () => {
    const api = client({
      broken: {
        kind: "write",
        method: "POST",
        path: "/broken",
        hasBody: false,
        pagination: "page",
        mock: ({ store }: { store: { patch(id: number, row: Partial<Row>): Row } }) => {
          store.patch(1, { name: "Kept" });
          return { data: [{ id: 1 }], page: 1 };
        },
      },
    });
    await expect(api.users.broken()).rejects.toBeInstanceOf(ParseError);
    await expect(api.users.broken()).rejects.toMatchObject({ code: "PARSE" });
    expect((await api.users.getById(1)).name).toBe("Kept");
  });
});
