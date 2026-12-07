import {
  ValidationError,
  defineApi,
  mockFiles,
  type FileViolation,
  type TransportRequest,
} from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";
import { file, rejection } from "../helpers/validation.js";

/**
 * FILE-006: per-field `min` / `max` apply to each record of a `createMany`; `fileLimits` apply to the
 * whole request. Live and mocked resources share one checkpoint, so both are exercised here.
 */

type Mode = "live" | "mock";
type Doc = { id: number; title: string };

function setup(
  mode: Mode,
  resource: Record<string, unknown> = {},
  root: Record<string, unknown> = {},
) {
  const seen: TransportRequest[] = [];
  const transport = createFakeTransport((request) => {
    seen.push(request);
    return { body: request.url.endsWith("/bulk") ? [] : { id: "1" } };
  });
  const api = defineApi<{ documents: Doc }>()({
    baseURL: "https://api.example.com",
    ...(mode === "live" ? { transport } : {}),
    ...root,
    resources: {
      documents: {
        path: "/documents",
        fileFields: { docs: { max: 1 }, photo: {} },
        ...(mode === "mock" ? { mock: [{ id: 1, title: "Seed" }] } : {}),
        ...resource,
      },
    },
  } as never) as never as {
    documents: Record<string, (...args: unknown[]) => Promise<unknown>>;
  };
  return { api, seen };
}

const violations = (error: unknown): readonly FileViolation[] => {
  expect(error).toBeInstanceOf(ValidationError);
  return (error as ValidationError).violations;
};
const brief = (error: unknown) =>
  violations(error).map(
    (v) => `${v.code}@${v.path}${v.limit !== undefined ? ` ${v.actual}/${v.limit}` : ""}`,
  );

describe.each(["live", "mock"] as const)("per-record file rules in createMany (%s)", (mode) => {
  const make = (rules: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    setup(mode, { fileFields: { docs: rules, photo: {} }, ...extra });

  it("accepts several records that each satisfy max", async () => {
    const { api, seen } = make({ max: 1 });
    const created = (await api.documents.createMany!([
      { title: "a", docs: [file(1)] },
      { title: "b", docs: [file(1)] },
      { title: "c", docs: [file(1)] },
    ])) as unknown[];
    expect(created).toHaveLength(mode === "mock" ? 3 : 0); // the fake live endpoint answers []
    if (mode === "live") expect(seen).toHaveLength(1);
  });

  it("rejects only the record over max and names it in the path", async () => {
    const { api, seen } = make({ max: 1 });
    const error = await rejection(
      api.documents.createMany!([
        { title: "a", docs: [file(1)] },
        { title: "b", docs: [file(1), file(1)] },
        { title: "c", docs: [file(1)] },
      ]),
    );
    expect(brief(error)).toEqual(["TOO_MANY_FILES@$[1].docs 2/1"]);
    expect(seen).toHaveLength(0);
  });

  it("reports every offending record, in record order", async () => {
    const { api } = make({ max: 1 });
    const error = await rejection(
      api.documents.createMany!([
        { docs: [file(1), file(1)] },
        { docs: [file(1)] },
        { docs: [file(1), file(1), file(1)] },
      ]),
    );
    expect(brief(error)).toEqual(["TOO_MANY_FILES@$[0].docs 2/1", "TOO_MANY_FILES@$[2].docs 3/1"]);
  });

  it("applies min to each record whose field is present", async () => {
    const { api } = make({ min: 2 });
    await expect(
      api.documents.createMany!([
        { docs: [file(1), file(1)] },
        { docs: [file(1), file(1), file(1)] },
      ]),
    ).resolves.toBeDefined();
    const error = await rejection(
      api.documents.createMany!([{ docs: [file(1), file(1)] }, { docs: [file(1)] }]),
    );
    expect(brief(error)).toEqual(["TOO_FEW_FILES@$[1].docs 1/2"]);
  });

  it("does not apply min to records that omit the field, or send undefined or null", async () => {
    const { api } = make({ min: 2 });
    await expect(
      api.documents.createMany!([
        { title: "no docs" },
        { title: "undefined", docs: undefined },
        { title: "cleared", docs: null },
        { title: "enough", docs: [file(1), file(1)] },
      ]),
    ).resolves.toBeDefined();
  });

  it("treats an empty file array as present: min fails for that record only", async () => {
    const { api } = make({ min: 1 });
    const error = await rejection(
      api.documents.createMany!([{ docs: [file(1)] }, { docs: [] }, { title: "omitted" }]),
    );
    expect(brief(error)).toEqual(["TOO_FEW_FILES@$[1].docs 0/1"]);
    const { api: lenient } = make({ max: 1 });
    await expect(
      lenient.documents.createMany!([{ docs: [] }, { docs: [file(1)] }]),
    ).resolves.toBeDefined();
  });

  it("combines min and max per record, and several fields per record", async () => {
    const { api } = make(
      { min: 1, max: 2 },
      { fileFields: { docs: { min: 1, max: 2 }, photo: { max: 1 } } },
    );
    const error = await rejection(
      api.documents.createMany!([
        { docs: [file(1)], photo: file(1) },
        { docs: [], photo: [file(1), file(1)] },
        { docs: [file(1), file(1), file(1)] },
      ]),
    );
    expect(brief(error)).toEqual([
      "TOO_FEW_FILES@$[1].docs 0/1",
      "TOO_MANY_FILES@$[1].photo 2/1",
      "TOO_MANY_FILES@$[2].docs 3/2",
    ]);
  });

  it("counts a field per record even when records are not plain `docs` arrays", async () => {
    const { api } = make({ max: 1 });
    // A single File is one file; the same field in the next record starts from zero.
    await expect(
      api.documents.createMany!([{ docs: file(1) }, { docs: file(1) }, {}]),
    ).resolves.toBeDefined();
  });

  it("applies a wire alias to the right field: ownership does not depend on the part name", async () => {
    const { api } = make({}, { fileFields: { docs: { name: "doc_files", max: 1 }, photo: {} } });
    await expect(
      api.documents.createMany!([{ docs: [file(1)] }, { docs: [file(1)] }]),
    ).resolves.toBeDefined();
    const error = await rejection(
      api.documents.createMany!([{ docs: [file(1)] }, { docs: [file(1), file(1)] }]),
    );
    expect(brief(error)).toEqual(["TOO_MANY_FILES@$[1].docs 2/1"]);
  });

  it("keeps per-file rules on their own paths and combines them with count rules", async () => {
    const { api } = make({ max: 1, maxSize: 4 });
    const error = await rejection(
      api.documents.createMany!([{ docs: [file(2)] }, { docs: [file(9), file(1)] }]),
    );
    expect(brief(error)).toEqual([
      "FILE_TOO_LARGE@$[1].docs[0] 9/4",
      "TOO_MANY_FILES@$[1].docs 2/1",
    ]);
  });

  it("uses wire field names in record paths, like every other violation path", async () => {
    const { api } = setup(
      mode,
      { fileFields: { extraDocs: { max: 1 } } },
      { transforms: { request: { keys: "snake_case" } } },
    );
    const error = await rejection(
      api.documents.createMany!([{ extraDocs: [file(1)] }, { extraDocs: [file(1), file(1)] }]),
    );
    expect(brief(error)).toEqual(["TOO_MANY_FILES@$[1].extra_docs 2/1"]);
  });

  it("honours operation-level overrides of a field rule", async () => {
    const { api } = setup(mode, {
      fileFields: { docs: { max: 1 } },
      operations: { createMany: { fileFields: { docs: { max: 2 } } } },
    });
    await expect(
      api.documents.createMany!([{ docs: [file(1), file(1)] }, { docs: [file(1), file(1)] }]),
    ).resolves.toBeDefined();
    const error = await rejection(
      api.documents.createMany!([{ docs: [file(1), file(1), file(1)] }]),
    );
    expect(brief(error)).toEqual(["TOO_MANY_FILES@$[0].docs 3/2"]);
  });
});

describe.each(["live", "mock"] as const)("request-wide limits in createMany (%s)", (mode) => {
  it("maxFiles counts every file of every record, and reports the request path", async () => {
    const { api, seen } = setup(mode, { fileLimits: { maxFiles: 3 } });
    await expect(
      api.documents.createMany!([{ docs: [file(1)] }, { docs: [file(1)] }, { photo: file(1) }]),
    ).resolves.toBeDefined();
    const error = await rejection(
      api.documents.createMany!([
        { docs: [file(1)], photo: file(1) },
        { docs: [file(1)], photo: file(1) },
      ]),
    );
    expect(brief(error)).toEqual(["TOO_MANY_FILES@$ 4/3"]);
    expect(seen.filter((r) => r.method === "POST")).toHaveLength(mode === "live" ? 1 : 0);
  });

  it("maxTotalSize sums the files of the whole request", async () => {
    const { api } = setup(mode, { fileLimits: { maxTotalSize: 10 } });
    await expect(
      api.documents.createMany!([{ docs: [file(5)] }, { docs: [file(5)] }]),
    ).resolves.toBeDefined();
    const error = await rejection(
      api.documents.createMany!([{ docs: [file(5)] }, { docs: [file(6)] }]),
    );
    expect(brief(error)).toEqual(["TOTAL_TOO_LARGE@$ 11/10"]);
  });

  it("reports a per-record count violation and a request-wide one together", async () => {
    const { api } = setup(mode, { fileLimits: { maxFiles: 2 } });
    const error = await rejection(
      api.documents.createMany!([{ docs: [file(1), file(1)] }, { docs: [file(1)] }]),
    );
    expect(brief(error)).toEqual(["TOO_MANY_FILES@$[0].docs 2/1", "TOO_MANY_FILES@$ 3/2"]);
  });
});

describe("live and mocked createMany report identical violations", () => {
  const rules = { fileFields: { docs: { max: 1, min: 1, maxSize: 4 }, photo: { max: 1 } } };
  const bodies: Array<[string, () => unknown[]]> = [
    ["one record over max", () => [{ docs: [file(1)] }, { docs: [file(1), file(1)] }]],
    ["min and size", () => [{ docs: [] }, { docs: [file(9)] }]],
    ["several fields", () => [{ docs: [file(1)], photo: [file(1), file(1)] }, { docs: [file(1)] }]],
  ];
  it.each(bodies)("%s", async (_name, make) => {
    const live = await rejection(setup("live", rules).api.documents.createMany!(make()));
    const mocked = await rejection(setup("mock", rules).api.documents.createMany!(make()));
    expect(violations(mocked)).toEqual(violations(live));
    expect((mocked as ValidationError).message).toBe((live as ValidationError).message);
  });
});

describe("a rejected bulk write changes nothing in a mocked resource", () => {
  it("leaves records, ids and virtual file storage untouched", async () => {
    const { api } = setup("mock", { fileFields: { docs: { max: 1 } } });
    const files = mockFiles(api as never);
    const before = await api.documents.getAll!();
    const error = await rejection(
      api.documents.createMany!([
        { title: "ok", docs: [file(1)] },
        { title: "too many", docs: [file(1), file(1)] },
      ]),
    );
    expect(brief(error)).toEqual(["TOO_MANY_FILES@$[1].docs 2/1"]);
    expect(await api.documents.getAll!()).toEqual(before);
    expect(files.size).toBe(0);
    const created = (await api.documents.createMany!([
      { title: "a", docs: [file(1)] },
      { title: "b", docs: [file(1)] },
    ])) as Array<{ id: number }>;
    expect(created.map((row) => row.id)).toEqual([2, 3]); // the rejected call burned no id
    expect(files.size).toBe(2);
  });

  it("stores each valid record's own file", async () => {
    const { api } = setup("mock", { fileFields: { docs: { max: 1 } } });
    const files = mockFiles(api as never);
    const created = (await api.documents.createMany!([
      { title: "a", docs: [new File(["AAA"], "a.txt", { type: "text/plain" })] },
      { title: "b", docs: [new File(["BB"], "b.txt", { type: "text/plain" })] },
    ])) as Array<{ docs: string[] }>;
    expect(files.size).toBe(2);
    expect(files.get(created[0]!.docs[0]!)?.text()).toBe("AAA");
    expect(files.get(created[1]!.docs[0]!)?.text()).toBe("BB");
  });
});

describe("single-record writes and other array bodies keep their semantics", () => {
  it.each(["live", "mock"] as const)(
    "create, update and patch still count one record (%s)",
    async (mode) => {
      const { api } = setup(mode, { fileFields: { docs: { max: 1, min: 1 } } });
      expect(brief(await rejection(api.documents.create!({ docs: [file(1), file(1)] })))).toEqual([
        "TOO_MANY_FILES@$.docs 2/1",
      ]);
      expect(brief(await rejection(api.documents.create!({ docs: [] })))).toEqual([
        "TOO_FEW_FILES@$.docs 0/1",
      ]);
      expect(
        brief(await rejection(api.documents.update!(1, { docs: [file(1), file(1)] }))),
      ).toEqual(["TOO_MANY_FILES@$.docs 2/1"]);
      expect(brief(await rejection(api.documents.patch!(1, { docs: [file(1), file(1)] })))).toEqual(
        ["TOO_MANY_FILES@$.docs 2/1"],
      );
    },
  );

  const custom = (mode: Mode) =>
    setup(mode, {
      fileFields: { docs: { max: 1 } },
      operations: {
        bulkUpload: {
          kind: "write",
          method: "POST",
          path: "/bulk-upload",
          ...(mode === "mock" ? { mock: () => ({ ok: true }) } : {}),
        },
        viaCtx: {
          kind: "write",
          run: (ctx: { request: (init: object) => Promise<unknown> }, body: unknown) =>
            ctx.request({ method: "POST", path: "/ctx", body }),
        },
      },
    });

  it.each(["live", "mock"] as const)(
    "a custom operation with an array body keeps request-wide counting (%s)",
    async (mode) => {
      const { api } = custom(mode);
      const body = () => [{ docs: [file(1)] }, { docs: [file(1)] }];
      expect(brief(await rejection(api.documents.bulkUpload!(body())))).toEqual([
        "TOO_MANY_FILES@$.docs 2/1",
      ]);
      expect(brief(await rejection(api.documents.viaCtx!(body())))).toEqual([
        "TOO_MANY_FILES@$.docs 2/1",
      ]);
    },
  );
});
