import {
  AbortError,
  MockError,
  SerializationError,
  ValidationError,
  defineApi,
  mockFiles,
  type ApiRequest,
  type TransportRequest,
} from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";

/**
 * FILE-002 / FILE-003: a request body is encodable (or not) by one set of rules, whether the
 * resource is live or mocked. Every case runs against both, with the same definition, and the
 * outcomes must match: class, code, path and message. A rejected request reaches no transport and
 * changes nothing in a mocked resource (records, ids, virtual files).
 */

type Mode = "live" | "mock";
type Outcome =
  { ok: true } | { ok: false; name: string; code: string; path?: string; message: string };

const file = (name = "a.png", content = "x", type = "image/png") =>
  new File([content], name, { type });

interface Config {
  resource?: Record<string, unknown>;
  root?: Record<string, unknown>;
}

function build(mode: Mode, config: Config = {}) {
  const calls: TransportRequest[] = [];
  const transport = createFakeTransport((request) => {
    calls.push(request);
    return { body: request.url.endsWith("/bulk") ? [] : { id: 99 } };
  });
  const api = defineApi<{ items: { id: number } }>()({
    baseURL: "https://api.example.com",
    ...(mode === "live" ? { transport } : {}),
    ...config.root,
    resources: {
      items: {
        path: "/items",
        fileFields: { avatar: { name: "profile_image" }, docs: {} },
        ...(mode === "mock" ? { mock: [{ id: 1, name: "Seed" }] } : {}),
        operations: {
          // A custom declarative operation; on a mocked resource only its handler runs.
          importItems: {
            kind: "write",
            method: "POST",
            path: "/import",
            mock: () => ({ imported: true }),
          },
          viaCtx: {
            kind: "write",
            run: (
              ctx: { request: (init: object) => Promise<unknown> },
              body: unknown,
              options?: { dataFormat?: string },
            ) => ctx.request({ method: "POST", path: "", body, dataFormat: options?.dataFormat }),
          },
        },
        ...config.resource,
      },
    },
  } as never) as never as { items: Record<string, (...args: unknown[]) => Promise<unknown>> };
  return { api, calls, files: mode === "mock" ? mockFiles(api as never) : undefined };
}

async function outcome(run: () => Promise<unknown>): Promise<Outcome> {
  try {
    await run();
    return { ok: true };
  } catch (error) {
    const e = error as { name: string; code: string; path?: string; message: string };
    return { ok: false, name: e.name, code: e.code, path: e.path, message: e.message };
  }
}

type Op = "create" | "createMany" | "update" | "patch" | "importItems" | "viaCtx";
const invoke = (api: ReturnType<typeof build>["api"], op: Op, body: unknown, options?: object) => {
  switch (op) {
    case "update":
    case "patch":
      return api.items[op]!(1, body, options);
    default:
      return api.items[op]!(body, options);
  }
};

/** Run one body against both modes and return both outcomes plus the proof of no side effects. */
async function both(op: Op, body: () => unknown, config: Config = {}, options?: object) {
  const live = build("live", config);
  const mock = build("mock", config);
  const liveOutcome = await outcome(() => invoke(live.api, op, body(), options));
  const before = await mock.api.items.getAll!();
  const mockOutcome = await outcome(() => invoke(mock.api, op, body(), options));
  return { live, mock, liveOutcome, mockOutcome, before };
}

async function expectRejectedEqually(
  op: Op,
  body: () => unknown,
  expectation: { path?: string; message?: RegExp | string },
  config: Config = {},
) {
  const { live, mock, liveOutcome, mockOutcome, before } = await both(op, body, config);
  expect(liveOutcome).toMatchObject({
    ok: false,
    name: "SerializationError",
    code: "SERIALIZATION",
  });
  expect(mockOutcome).toEqual(liveOutcome);
  if (expectation.path !== undefined)
    expect((liveOutcome as { path: string }).path).toBe(expectation.path);
  if (expectation.message !== undefined)
    expect((liveOutcome as { message: string }).message).toMatch(expectation.message);
  // Nothing was sent, stored, or consumed.
  expect(live.calls).toHaveLength(0);
  expect(await mock.api.items.getAll!()).toEqual(before);
  expect(mock.files!.size).toBe(0);
  const probe = (await mock.api.items.create!({ name: "probe" })) as { id: number };
  expect(probe.id).toBe(2);
}

const circular = () => {
  const value: Record<string, unknown> = { name: "loop" };
  value.self = value;
  return value;
};
class Custom {
  a = 1;
}
const deep = () => {
  let node: Record<string, unknown> = { leaf: true };
  for (let i = 0; i < 40; i++) node = { next: node };
  return node;
};

describe("a body that cannot be encoded is rejected the same way live and mocked", () => {
  const invalid: Array<[string, Op, () => unknown, string | undefined]> = [
    ["BigInt", "create", () => ({ name: 1n }), "$.name"],
    ["circular reference", "create", circular, "$.self"],
    ["invalid Date", "create", () => ({ when: new Date(Number.NaN) }), "$.when"],
    ["NaN", "create", () => ({ n: Number.NaN }), "$.n"],
    ["Infinity", "create", () => ({ n: Number.POSITIVE_INFINITY }), "$.n"],
    ["Map", "create", () => ({ m: new Map() }), "$.m"],
    ["Set", "create", () => ({ s: new Set() }), "$.s"],
    ["class instance", "create", () => ({ c: new Custom() }), "$.c"],
    ["function", "create", () => ({ f: () => 1 }), "$.f"],
    ["symbol", "create", () => ({ s: Symbol("x") }), "$.s"],
    ["too deeply nested", "create", deep, undefined],
    ["BigInt inside an array", "create", () => ({ list: [1, { n: 1n }] }), "$.list[1].n"],
    ["BigInt in update", "update", () => ({ name: 1n }), "$.name"],
    ["BigInt in patch", "patch", () => ({ name: 1n }), "$.name"],
    ["BigInt in createMany", "createMany", () => [{ name: "ok" }, { name: 1n }], "$[1].name"],
    ["circular in createMany", "createMany", () => [circular()], "$[0].self"],
    ["BigInt in a custom operation", "importItems", () => ({ n: 1n }), "$.n"],
    ["BigInt through ctx.request", "viaCtx", () => ({ n: 1n }), "$.n"],
    [
      "function next to a file (multipart)",
      "create",
      () => ({ avatar: file(), f: () => 1 }),
      "$.f",
    ],
    ["Map next to a file (multipart)", "create", () => ({ docs: [file()], m: new Map() }), "$.m"],
  ];

  it.each(invalid)("%s", async (_name, op, body, path) => {
    await expectRejectedEqually(op, body, { path });
  });

  it("applies the request key transform before checking, so paths use wire names", async () => {
    await expectRejectedEqually(
      "create",
      () => ({ firstName: "a", extraNote: 1n }),
      { path: "$.extra_note" },
      { root: { transforms: { request: { keys: "snake_case" } } } },
    );
  });
});

describe("incompatible data format and file combinations are rejected the same way", () => {
  it("dataFormat json with a File (operation level)", async () => {
    await expectRejectedEqually(
      "create",
      () => ({ avatar: file() }),
      { path: "$", message: /cannot be sent as JSON/ },
      { resource: { operations: { create: { dataFormat: "json" } } } },
    );
  });

  it("dataFormat json with a File through ctx.request", async () => {
    const live = build("live");
    const mock = build("mock");
    const body = () => ({ avatar: file() });
    const a = await outcome(() => live.api.items.viaCtx!(body(), { dataFormat: "json" }));
    const b = await outcome(() => mock.api.items.viaCtx!(body(), { dataFormat: "json" }));
    expect(a).toMatchObject({ ok: false, name: "SerializationError" });
    expect(b).toEqual(a);
    expect(live.calls).toHaveLength(0);
    expect(mock.files!.size).toBe(0);
  });

  it("a File inside a jsonFields entry (resource level)", async () => {
    await expectRejectedEqually(
      "create",
      () => ({ meta: { inner: file() } }),
      { path: "$.meta", message: /JSON-encoded field/ },
      { resource: { multipart: { jsonFields: ["meta"] } } },
    );
  });

  it("a File inside a jsonFields entry of every record (bulk)", async () => {
    await expectRejectedEqually(
      "createMany",
      () => [{ name: "a" }, { meta: { inner: file() } }],
      { path: "$[1].meta" },
      { resource: { multipart: { jsonFields: ["meta"] } } },
    );
  });

  it("dataFormat multipart with a string body", async () => {
    await expectRejectedEqually(
      "importItems",
      () => "raw text",
      { path: "$", message: /not a plain object or array/ },
      {
        resource: {
          operations: {
            importItems: {
              kind: "write",
              method: "POST",
              path: "/import",
              dataFormat: "multipart",
              mock: () => ({}),
            },
          },
        },
      },
    );
  });
});

describe("raw binary views in file fields are rejected with an actionable message", () => {
  const views: Array<[string, () => unknown]> = [
    ["Uint8Array", () => new Uint8Array([1, 2, 3])],
    ["ArrayBuffer", () => new ArrayBuffer(3)],
    ["Int16Array", () => new Int16Array(2)],
    ["Float64Array", () => new Float64Array(1)],
    ["DataView", () => new DataView(new ArrayBuffer(2))],
    ["Buffer", () => Buffer.from("abc")],
    ["SharedArrayBuffer", () => new SharedArrayBuffer(2)],
  ];
  const named = (type: string) => new RegExp(`Unsupported binary value \\(${type}\\) at \\$\\.`);

  it.each(views)("%s in a declared file field", async (type, make) => {
    await expectRejectedEqually("create", () => ({ name: "n", avatar: make() }), {
      path: "$.avatar",
      message: named(type),
    });
  });

  it.each(views)("%s in a file array", async (type, make) => {
    await expectRejectedEqually("create", () => ({ docs: [make()] }), {
      path: "$.docs[0]",
      message: named(type),
    });
  });

  it.each(views)("%s next to a real File (multipart) reads the same", async (type, make) => {
    await expectRejectedEqually("create", () => ({ avatar: make(), docs: [file()] }), {
      path: "$.avatar",
      message: named(type),
    });
  });

  it("names the field in a bulk body and in an aliased field", async () => {
    await expectRejectedEqually("createMany", () => [{ avatar: new Uint8Array(1) }], {
      path: "$[0].avatar",
      message: /Blob/,
    });
  });

  it("tells the developer how to fix it, without leaking bytes", async () => {
    const { liveOutcome } = await both("create", () => ({ avatar: new Uint8Array([7, 7, 7]) }));
    expect(liveOutcome).toMatchObject({
      message: expect.stringContaining("new Blob([bytes])"),
    });
    expect((liveOutcome as { message: string }).message).not.toMatch(/7, ?7/);
  });

  it("still accepts the same bytes wrapped in a Blob or File", async () => {
    const { liveOutcome, mockOutcome } = await both("create", () => ({
      avatar: new Blob([new Uint8Array([1, 2, 3])]),
      docs: [new File([new ArrayBuffer(2)], "d.bin")],
    }));
    expect(liveOutcome).toEqual({ ok: true });
    expect(mockOutcome).toEqual({ ok: true });
  });
});

describe("a body that can be encoded is accepted live and mocked", () => {
  const valid: Array<[string, Op, () => unknown, Config?]> = [
    [
      "plain JSON",
      "create",
      () => ({ name: "a", n: 1, ok: true, tags: ["x"], nested: { a: null } }),
    ],
    ["valid Date", "create", () => ({ when: new Date(0) })],
    ["null and undefined fields", "create", () => ({ name: "a", avatar: null, docs: undefined })],
    ["a File", "create", () => ({ name: "a", avatar: file() })],
    ["a Blob", "create", () => ({ avatar: new Blob(["x"], { type: "image/png" }) })],
    ["several files", "create", () => ({ docs: [file("1.png"), file("2.png"), file("3.png")] })],
    ["a File and a file array", "create", () => ({ avatar: file(), docs: [file("d.png")] })],
    ["files on update", "update", () => ({ name: "a", avatar: file() })],
    ["files on patch", "patch", () => ({ avatar: file() })],
    [
      "bulk records with and without files",
      "createMany",
      () => [{ name: "a", avatar: file() }, { name: "b" }, { docs: [file(), file()] }],
    ],
    [
      "an aliased file field and a jsonFields entry",
      "create",
      () => ({ avatar: file(), meta: { a: [1, { b: 2 }], when: new Date(0) } }),
      { resource: { multipart: { jsonFields: ["meta"] } } },
    ],
    [
      "key transforms",
      "create",
      () => ({ firstName: "a", profilePhoto: file(), extraDocs: [file()] }),
      {
        root: { transforms: { request: { keys: "snake_case" } } },
        resource: { fileFields: { profilePhoto: {}, extraDocs: {} } },
      },
    ],
    [
      "multipart forced without files",
      "create",
      () => ({ name: "a", n: 1 }),
      { resource: { operations: { create: { dataFormat: "multipart" } } } },
    ],
    ["a custom operation", "importItems", () => ({ rows: [1, 2, 3] })],
    ["ctx.request", "viaCtx", () => ({ name: "via ctx" })],
    ["ctx.request with files", "viaCtx", () => ({ avatar: file() })],
  ];

  it.each(valid)("%s", async (_name, op, body, config) => {
    const { liveOutcome, mockOutcome } = await both(op, body, config);
    expect(liveOutcome).toEqual({ ok: true });
    expect(mockOutcome).toEqual({ ok: true });
  });

  it("stores each uploaded file once in the mock and sends one request live", async () => {
    const { live, mock } = await both("create", () => ({ avatar: file(), docs: [file(), file()] }));
    expect(live.calls).toHaveLength(1);
    expect(live.calls[0]!.body).toBeInstanceOf(FormData);
    expect(mock.files!.size).toBe(3);
  });

  describe("raw bodies of a custom operation are not restricted", () => {
    const raw: Array<[string, () => unknown]> = [
      ["Uint8Array", () => new Uint8Array([1, 2])],
      ["ArrayBuffer", () => new ArrayBuffer(2)],
      ["DataView", () => new DataView(new ArrayBuffer(2))],
      ["Blob", () => new Blob(["x"])],
      ["string", () => "plain text"],
      ["URLSearchParams", () => new URLSearchParams("a=1")],
      ["FormData", () => new FormData()],
    ];
    it.each(raw)("%s", async (_name, make) => {
      const { liveOutcome, mockOutcome } = await both("importItems", make);
      expect(liveOutcome).toEqual({ ok: true });
      expect(mockOutcome).toEqual({ ok: true });
    });

    it("a ReadableStream is neither consumed nor locked by the mock check", async () => {
      const stream = new ReadableStream({ start: (c) => c.close() });
      const mock = build("mock");
      await expect(mock.api.items.importItems!(stream)).resolves.toBeDefined();
      expect(stream.locked).toBe(false);
    });
  });
});

describe("the same rules apply at every configuration level and after middleware", () => {
  it("honours an operation-level dataFormat over the automatic choice", async () => {
    const config = { resource: { operations: { create: { dataFormat: "multipart" as const } } } };
    const { liveOutcome, mockOutcome } = await both("create", () => ({ s: "text" }), config);
    expect(liveOutcome).toEqual({ ok: true });
    expect(mockOutcome).toEqual({ ok: true });
    const text = await both("importItems", () => "x", {
      resource: {
        operations: {
          importItems: {
            kind: "write",
            method: "POST",
            path: "/import",
            dataFormat: "json",
            mock: () => ({}),
          },
        },
      },
    });
    expect(text.liveOutcome).toEqual({ ok: true }); // a string under json is a JSON string
    expect(text.mockOutcome).toEqual({ ok: true });
  });

  it("checks the body a request middleware produced, not the one the caller passed", async () => {
    const poison: Config = {
      root: {
        middleware: {
          onRequest: [
            (request: ApiRequest) => {
              if ((request.body as { name?: string } | undefined)?.name === "fine")
                request.body = { poisoned: 1n };
            },
          ],
        },
      },
    };
    await expectRejectedEqually("create", () => ({ name: "fine" }), { path: "$.poisoned" }, poison);

    const repair: Config = {
      root: {
        middleware: {
          onRequest: [
            (request: ApiRequest) => {
              const body = request.body as { n?: bigint } | undefined;
              if (typeof body?.n === "bigint") request.body = { n: String(body.n) };
            },
          ],
        },
      },
    };
    const { liveOutcome, mockOutcome } = await both("create", () => ({ n: 1n }), repair);
    expect(liveOutcome).toEqual({ ok: true });
    expect(mockOutcome).toEqual({ ok: true });
  });

  it("reports file-rule violations before encoding problems, live and mocked", async () => {
    const config: Config = {
      resource: { fileFields: { avatar: { maxSize: 1 }, docs: {} } },
    };
    const { liveOutcome, mockOutcome } = await both(
      "create",
      () => ({ avatar: file("a.png", "too big"), bad: 1n }),
      config,
    );
    expect(liveOutcome).toMatchObject({ ok: false, name: "ValidationError" });
    expect(mockOutcome).toEqual(liveOutcome);
  });

  it("a rejected request is not retried and reaches no transport", async () => {
    const live = build("live");
    const result = await outcome(() =>
      live.api.items.create!({ n: 1n }, { retry: { count: 3, methods: ["POST"], delay: 1 } }),
    );
    expect(result).toMatchObject({ ok: false, name: "SerializationError" });
    expect(live.calls).toHaveLength(0);
  });

  it("cancellation still wins over an encoding problem, live and mocked", async () => {
    const controller = new AbortController();
    controller.abort();
    for (const mode of ["live", "mock"] as const) {
      const { api } = build(mode);
      const result = await outcome(() =>
        api.items.create!({ n: 1n }, { signal: controller.signal }),
      );
      expect(result).toMatchObject({ ok: false, name: AbortError.name });
    }
  });
});

describe("a mocked write that cannot be stored is rejected before it changes anything", () => {
  const nested: Array<[string, () => unknown]> = [
    ["an array of objects that hold files", () => ({ docs: [{ file: file(), title: "t" }] })],
    ["a deeply nested file", () => ({ docs: { a: { b: file() } } })],
    ["a file inside an undeclared field", () => ({ other: { x: file() } })],
    ["a file array under an undeclared field", () => ({ other: [file()] })],
  ];

  it.each(nested)("%s: live encodes it, the mock refuses it explicitly", async (_name, make) => {
    const { live, mock, liveOutcome, mockOutcome, before } = await both("create", make);
    expect(liveOutcome).toEqual({ ok: true }); // nested files are valid multipart
    expect(live.calls).toHaveLength(1);
    expect(mockOutcome).toMatchObject({
      ok: false,
      name: MockError.name,
      code: "MOCK_INVALID_INPUT",
    });
    expect(await mock.api.items.getAll!()).toEqual(before);
    expect(mock.files!.size).toBe(0);
    expect(((await mock.api.items.create!({ name: "probe" })) as { id: number }).id).toBe(2);
  });

  it("an unstorable record in a bulk body rejects the whole batch", async () => {
    const mock = build("mock");
    const before = await mock.api.items.getAll!();
    const result = await outcome(() =>
      mock.api.items.createMany!([{ avatar: file() }, { docs: [{ file: file() }] }]),
    );
    expect(result).toMatchObject({ ok: false, name: MockError.name });
    expect(await mock.api.items.getAll!()).toEqual(before);
    expect(mock.files!.size).toBe(0);
  });

  it("concurrent valid and rejected writes leave consistent records and files", async () => {
    const { api, files } = build("mock");
    const results = await Promise.allSettled([
      api.items.create!({ avatar: file("1.png") }),
      api.items.create!({ avatar: new Uint8Array(1) }),
      api.items.create!({ docs: [{ file: file() }] }),
      api.items.create!({ avatar: file("2.png") }),
      api.items.create!({ n: 1n }),
    ]);
    expect(results.map((r) => r.status)).toEqual([
      "fulfilled",
      "rejected",
      "rejected",
      "fulfilled",
      "rejected",
    ]);
    const rows = (await api.items.getAll!()) as Array<{ id: number }>;
    expect(rows).toHaveLength(3); // the seed and the two accepted records
    expect(files!.size).toBe(2);
    expect(rows.map((r) => r.id)).toEqual([1, 2, 3]); // rejected calls burned no ids
  });

  it("a reset after rejected writes restores the seed with no stray files, per client", async () => {
    const a = build("mock");
    const b = build("mock");
    await outcome(() => a.api.items.create!({ avatar: new Uint8Array(1) }));
    await a.api.items.create!({ avatar: file() });
    await b.api.items.create!({ avatar: file() });
    expect(a.files!.size).toBe(1);
    expect(b.files!.size).toBe(1);
    const { resetMock } = await import("@apixa/core");
    resetMock(a.api.items as never);
    expect(a.files!.size).toBe(0);
    expect(b.files!.size).toBe(1);
    expect(await a.api.items.getAll!()).toEqual([{ id: 1, name: "Seed" }]);
  });
});

describe("a raw body is a valid request but never a mocked record", () => {
  const raw: Array<[string, () => unknown]> = [
    ["Uint8Array", () => new Uint8Array([1, 2])],
    ["ArrayBuffer", () => new ArrayBuffer(2)],
    ["DataView", () => new DataView(new ArrayBuffer(2))],
    ["Blob", () => new Blob(["x"])],
    ["URLSearchParams", () => new URLSearchParams("a=1")],
    ["FormData", () => new FormData()],
  ];

  it.each(raw)(
    "%s: live sends it, the mock refuses to build a record from it",
    async (type, make) => {
      for (const op of ["create", "update", "patch"] as const) {
        const { live, mock, liveOutcome, mockOutcome, before } = await both(op, make);
        expect(liveOutcome).toEqual({ ok: true });
        expect(live.calls).toHaveLength(1);
        expect(mockOutcome).toMatchObject({
          ok: false,
          name: "MockError",
          code: "MOCK_INVALID_INPUT",
          message: expect.stringContaining(`not a raw ${type}`),
        });
        expect(await mock.api.items.getAll!()).toEqual(before);
        expect(mock.files!.size).toBe(0);
        expect(((await mock.api.items.create!({ name: "probe" })) as { id: number }).id).toBe(2);
      }
    },
  );

  it("a stream is refused without being read", async () => {
    const stream = new ReadableStream({ start: (c) => c.close() });
    const { api } = build("mock");
    expect(await outcome(() => api.items.create!(stream))).toMatchObject({
      ok: false,
      name: "MockError",
    });
    expect(stream.locked).toBe(false);
  });

  it("plain objects, even with undeclared fields, still become records", async () => {
    const { api } = build("mock");
    const created = (await api.items.create!({ name: "plain", extra: { a: [1, 2] } })) as {
      id: number;
    };
    expect(created.id).toBe(2);
  });
});

describe("what the mock does not do: wire-only failures", () => {
  const withToJson = (toJSON: () => unknown) => {
    const date = new Date(0);
    (date as unknown as { toJSON: () => unknown }).toJSON = toJSON;
    return date;
  };

  it("a plain object with a toJSON method is refused the same way live and mocked", async () => {
    await expectRejectedEqually("create", () => ({ meta: { toJSON: () => 1 } }), {
      path: "$.meta.toJSON",
    });
  });

  it("a Date whose own toJSON throws fails only on the wire; the mock never calls it", async () => {
    let calls = 0;
    const make = () =>
      withToJson(() => {
        calls++;
        throw new Error("boom");
      });
    const live = build("live");
    const liveResult = await outcome(() => live.api.items.create!({ when: make() }));
    expect(liveResult).toMatchObject({ ok: false, name: "SerializationError", path: "$" });
    expect(calls).toBeGreaterThan(0); // JSON.stringify ran the hook live
    expect(live.calls).toHaveLength(0);

    calls = 0;
    const mock = build("mock");
    expect(await outcome(() => mock.api.items.create!({ when: make() }))).toEqual({ ok: true });
    expect(calls).toBe(0); // no serialization hook runs in the mock
  });

  it("a value the mock cannot clone (a Proxy) is a mock-only refusal, before anything changes", async () => {
    const { api, files } = build("mock");
    const result = await outcome(() => api.items.create!({ p: new Proxy({ a: 1 }, {}) }));
    expect(result).toMatchObject({ ok: false, name: "MockError", code: "MOCK_INVALID_INPUT" });
    expect(files!.size).toBe(0);
    expect(((await api.items.create!({ name: "probe" })) as { id: number }).id).toBe(2);
  });

  it("a getter that throws surfaces the same error on both, from the shared walker", async () => {
    const make = () => ({
      get boom(): never {
        throw new Error("getter");
      },
    });
    const live = await outcome(() => build("live").api.items.create!(make()));
    const mock = await outcome(() => build("mock").api.items.create!(make()));
    expect(live).toMatchObject({ ok: false, message: "getter" });
    expect(mock).toEqual(live);
  });
});

describe("file rules and serialization errors keep their own classes", () => {
  it("never turns an encoding problem into a validation or mock error", async () => {
    const { liveOutcome, mockOutcome } = await both("create", () => ({ n: 1n }));
    for (const result of [liveOutcome, mockOutcome]) {
      expect(result).toMatchObject({ name: SerializationError.name });
      expect(result).not.toMatchObject({ name: ValidationError.name });
    }
  });
});
