// `apixa validate` and `apixa generate` (v3.7.0 steps 3 and 4): the modules the published bin runs, against an
// in-memory process. The packed tarball runs the same commands in scripts/verify-cli-consumer.mjs.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BACKENDS,
  DEFAULT_GENERATOR_VERSION,
  runGenerateCommand,
  runValidateCommand,
  type ContractCliIo,
} from "@apixa/contract/node";

const fixture = (name: string, extension: "json" | "yaml" = "json") =>
  readFileSync(
    new URL(`../contract-spike/fixtures/${name}.apixa.${extension}`, import.meta.url),
    "utf8",
  );

type Exec = (command: string, args: readonly string[]) => number | Error;

function world(files: Record<string, string>, exec: Exec = () => 0) {
  const written = new Map<string, string>();
  const made: string[] = [];
  const ran: string[][] = [];
  const read: string[] = [];
  let out = "";
  let err = "";
  const io: ContractCliIo = {
    out: (text) => void (out += text),
    err: (text) => void (err += text),
    readFile: async (path) => {
      read.push(path);
      if (!(path in files)) throw new Error(`ENOENT: ${path}`);
      return new TextEncoder().encode(files[path]!);
    },
    writeFile: async (path, text) => void written.set(path, text),
    mkdir: async (path) => void made.push(path),
    exec: async (command, args) => {
      ran.push([command, ...args]);
      const result = exec(command, args);
      if (result instanceof Error) throw result;
      return { code: result };
    },
  };
  return {
    io,
    written,
    made,
    ran,
    read,
    get out() {
      return out;
    },
    get err() {
      return err;
    },
  };
}

const CLIENT_FILES = [
  "standard-schema-adapter.ts",
  "store.api.ts",
  "store.openapi.json",
  "store.types.ts",
  "validators.d.mts",
  "validators.mjs",
];

describe("apixa validate", () => {
  it("prints <file>: valid for each accepted contract, YAML and JSON", async () => {
    const w = world({ "a.yaml": fixture("store", "yaml"), "b.json": fixture("store") });
    expect(await runValidateCommand(["a.yaml", "b.json"], w.io)).toBe(0);
    expect(w.out).toContain("a.yaml: valid\n");
    expect(w.out).toContain("b.json: valid\n");
    expect(w.err).toBe("");
  });

  it("exits 1 when one file of several has an error, and still checks the others", async () => {
    const doc = JSON.parse(fixture("store"));
    doc.openapi = "3.2.0";
    const w = world({ "bad.json": JSON.stringify(doc), "good.json": fixture("store") });
    expect(await runValidateCommand(["bad.json", "good.json"], w.io)).toBe(1);
    expect(w.err).toContain("APX001");
    expect(w.out).toContain("good.json: valid");
  });

  it("never guesses a format and reports a missing file", async () => {
    const w = world({ "c.txt": fixture("store") });
    expect(await runValidateCommand(["c.txt", "missing.json"], w.io)).toBe(1);
    expect(w.err).toContain("c.txt: a contract must be .yaml, .yml or .json");
    expect(w.err).toContain("missing.json: ENOENT");
    expect(w.read).toEqual(["missing.json"]);
  });

  it.each([[[]], [["--nope", "a.json"]]])("%j is a usage error (exit 2)", async (args) => {
    const w = world({});
    expect(await runValidateCommand(args, w.io)).toBe(2);
    expect(w.err).toContain("usage: apixa validate");
  });

  it("-h prints the usage and exits 0", async () => {
    const w = world({});
    expect(await runValidateCommand(["-h"], w.io)).toBe(0);
    expect(w.out).toContain("usage: apixa validate");
  });
});

describe("both commands check collisions with the same client name (NAM-4)", () => {
  const withSchemas = (...names: string[]) => {
    const doc = JSON.parse(fixture("store"));
    for (const name of names) doc.components.schemas[name] = { type: "string", maxLength: 3 };
    return JSON.stringify(doc);
  };
  /** The exit code and the errors of one command. */
  const run = async (command: typeof runValidateCommand, args: string[], text: string) => {
    const w = world({ [args[0]!]: text });
    const code = await command(args, w.io);
    return { code, errors: w.err.split("\n").filter((line) => line.startsWith("ERROR")) };
  };

  it.each([
    // the names `validate` used to reserve for itself: never a collision
    [["store.json"], ["apixaContract", "ApixaContractApi", "apixaContractConfig"], 0],
    // the names of the client the file name gives
    [["store.json"], ["StoreApi"], 1],
    [["store.apixa.json"], ["storeConfig"], 1],
    [["Store.json"], ["store"], 1],
    // `storeNames` is declared only when another name was mangled
    [["store.json"], ["storeNames"], 0],
    [["store.json"], ["storeNames", "a-b"], 1],
    // --name moves the collision
    [["store.json", "--name", "shop"], ["StoreApi", "storeConfig", "store"], 0],
    [["store.json", "--name", "shop"], ["ShopApi"], 1],
    [["my-api.json", "--name", "shop"], ["shopConfig"], 1],
    // a reserved word asked for by name
    [["store.json", "--name", "class"], [], 1],
  ])("%j with schemas %j exits %i", async (args, schemas, expected) => {
    const text = withSchemas(...schemas);
    const validated = await run(runValidateCommand, args, text);
    const generated = await run(runGenerateCommand, args, text);
    expect(validated.code).toBe(expected);
    expect(generated).toEqual(validated);
    expect(validated.errors.every((line) => line.startsWith("ERROR APX025 "))).toBe(true);
  });

  it("a resource name collides like a schema name", async () => {
    const doc = JSON.parse(fixture("store"));
    const text = (name: string) => {
      const copy = structuredClone(doc);
      copy["x-apixa"].resources[name] = { path: "/unused" };
      return JSON.stringify(copy);
    };
    for (const [name, expected] of [
      ["apixaContractConfig", 0],
      ["storeConfig", 1],
    ] as const) {
      const validated = await run(runValidateCommand, ["store.json"], text(name));
      expect(validated.code, name).toBe(expected);
      expect(await run(runGenerateCommand, ["store.json"], text(name))).toEqual(validated);
    }
  });

  it.each(["my-api.json", "class.json", "2024.json"])(
    "%s gives no client name: the contract is still valid, and generate asks for --name",
    async (file) => {
      const w = world({ [file]: withSchemas("StoreApi") });
      expect(await runValidateCommand([file], w.io)).toBe(0);
      expect(await runGenerateCommand([file], w.io)).toBe(2);
      expect(w.err).toContain("pass --name <identifier>");
    },
  );

  it("validate --name takes the names generate --name takes", async () => {
    const w = world({ "store.json": fixture("store") });
    expect(await runValidateCommand(["store.json", "--name", "Not-One"], w.io)).toBe(2);
    expect(w.err).toContain("--name must be an identifier");
  });
});

describe("apixa generate: the client", () => {
  it("writes the client and <name>.openapi.json to ./generated, named after the file", async () => {
    const w = world({ "store.apixa.yaml": fixture("store", "yaml") });
    expect(await runGenerateCommand(["store.apixa.yaml"], w.io)).toBe(0);
    expect(w.made).toEqual(["generated"]);
    expect([...w.written.keys()].sort()).toEqual(CLIENT_FILES.map((f) => `generated/${f}`));
    expect(w.out).toContain(`generated ${CLIENT_FILES.length} files in generated`);
    expect(w.ran).toEqual([]);
  });

  it("<name>.openapi.json is the contract without Apixa's extensions and dialect identifiers", async () => {
    const w = world({ "store.json": fixture("store") });
    expect(await runGenerateCommand(["store.json", "-o", "out"], w.io)).toBe(0);
    const text = w.written.get("out/store.openapi.json")!;
    expect(text).not.toContain("x-apixa");
    expect(text).not.toContain('"$schema"');
    const document = JSON.parse(text);
    expect(document.openapi).toBe(JSON.parse(fixture("store")).openapi);
    expect(Object.keys(document.paths)).toEqual(Object.keys(JSON.parse(fixture("store")).paths));
  });

  it("a defineApi() file is not a contract, and the message says to export it", async () => {
    const w = world({});
    expect(await runGenerateCommand(["src/api.ts"], w.io)).toBe(1);
    expect(w.err).toContain("a contract must be .yaml, .yml or .json");
    expect(w.err).toContain("apixa export src/api.ts -o contract.json");
  });

  it("-o, --out and --name choose the folder and the client name", async () => {
    const w = world({ "store.json": fixture("store") });
    expect(
      await runGenerateCommand(["store.json", "--out", "src/api/", "--name", "shop"], w.io),
    ).toBe(0);
    expect(w.made).toEqual(["src/api"]);
    expect(w.written.has("src/api/shop.api.ts")).toBe(true);
    expect(w.written.has("src/api/shop.openapi.json")).toBe(true);
    expect(w.written.get("src/api/shop.api.ts")).toContain('from "apixa"');
  });

  it("writes nothing and runs nothing for a contract the profile rejects, even with -b", async () => {
    const doc = JSON.parse(fixture("store"));
    doc.openapi = "3.2.0";
    const w = world({ "bad.json": JSON.stringify(doc) });
    expect(await runGenerateCommand(["bad.json", "-b", "laravel"], w.io)).toBe(1);
    expect(w.written.size).toBe(0);
    expect(w.made).toEqual([]);
    expect(w.ran).toEqual([]);
  });

  it.each([
    [[], "generate needs the contract file"],
    [["a.json", "b.json"], "unexpected argument b.json"],
    [["a.json", "--nope"], "unknown option --nope"],
    [["a.json", "-o"], "-o needs a value"],
    [["a.json", "-o", "x", "--out", "y"], "--out is given twice"],
    [["a.json", "--name", "Shop"], "--name must be an identifier"],
    [["my-api.json"], "pass --name"],
    [["a.json", "--generator-version", "7.28.0"], "only with -b"],
  ])("%j is a usage error (exit 2) that reads nothing", async (args, message) => {
    const w = world({ "a.json": fixture("store"), "my-api.json": fixture("store") });
    expect(await runGenerateCommand(args, w.io)).toBe(2);
    expect(w.err).toContain(message);
    expect(w.err).toContain("usage: apixa generate");
    expect(w.read).toEqual([]);
  });

  it("-h prints the usage, with the backends and the optional peers", async () => {
    const w = world({});
    expect(await runGenerateCommand(["--help"], w.io)).toBe(0);
    for (const word of ["laravel", "express", "fastapi", "ajv", "esbuild", "openapi-typescript"])
      expect(w.out).toContain(word);
  });
});

describe("apixa generate -b <backend>", () => {
  it("knows exactly laravel, express and fastapi", () => {
    expect(BACKENDS).toEqual({
      laravel: expect.objectContaining({ generator: "php-laravel", beta: false }),
      express: expect.objectContaining({ generator: "nodejs-express-server", beta: true }),
      fastapi: expect.objectContaining({ generator: "python-fastapi", beta: true }),
    });
    expect(DEFAULT_GENERATOR_VERSION).toBe("7.28.0");
  });

  it.each([
    ["laravel", "php-laravel"],
    ["express", "nodejs-express-server"],
    ["fastapi", "python-fastapi"],
  ])(
    "-b %s pins the generator, then runs %s on <name>.openapi.json into <dir>/<backend>",
    async (backend, generator) => {
      const w = world({ "store.json": fixture("store") });
      expect(await runGenerateCommand(["store.json", "-o", "out", "-b", backend], w.io)).toBe(0);
      expect(w.ran).toEqual([
        ["openapi-generator-cli", "version-manager", "set", "7.28.0"],
        [
          "openapi-generator-cli",
          "generate",
          "-i",
          "out/store.openapi.json",
          "-g",
          generator,
          "-o",
          `out/${backend}`,
        ],
      ]);
      expect(w.made).toEqual(["out", `out/${backend}`]);
      // The file the tool reads was written before it ran.
      expect(w.written.has("out/store.openapi.json")).toBe(true);
      const notice = `${backend}: OpenAPI Generator marks ${generator} as beta; review the generated code\n`;
      if (backend === "laravel") expect(w.err).not.toContain("beta");
      else expect(w.err).toContain(notice);
    },
  );

  it("--backend and --generator-version override the pin for one run", async () => {
    const w = world({ "store.json": fixture("store") });
    expect(
      await runGenerateCommand(
        ["store.json", "--backend", "fastapi", "--generator-version", "7.29.1"],
        w.io,
      ),
    ).toBe(0);
    expect(w.ran[0]).toEqual(["openapi-generator-cli", "version-manager", "set", "7.29.1"]);
    expect(w.ran[1]).toContain("generated/fastapi");
  });

  it.each(["latest", "7.28", "v7.28.0", "7.28.0-SNAPSHOT"])(
    "--generator-version %s is exit 2: a generator is always pinned",
    async (version) => {
      const w = world({ "store.json": fixture("store") });
      expect(
        await runGenerateCommand(
          ["store.json", "-b", "laravel", "--generator-version", version],
          w.io,
        ),
      ).toBe(2);
      expect(w.err).toContain("exact x.y.z");
      expect(w.ran).toEqual([]);
    },
  );

  it("-b django is exit 2, says why, and lists the supported backends", async () => {
    const w = world({ "store.json": fixture("store") });
    expect(await runGenerateCommand(["store.json", "-b", "django"], w.io)).toBe(2);
    expect(w.err).toContain("-b django is not supported");
    expect(w.err).toContain("no Django server generator");
    expect(w.err).toContain("supported backends: laravel, express, fastapi");
    expect(w.read).toEqual([]);
    expect(w.ran).toEqual([]);
  });

  it.each(["rails", "php-laravel", "__proto__", "constructor", "Laravel"])(
    "an unknown backend %j is exit 2 with the supported list",
    async (backend) => {
      const w = world({ "store.json": fixture("store") });
      expect(await runGenerateCommand(["store.json", "-b", backend], w.io)).toBe(2);
      expect(w.err).toContain(`unknown backend ${backend}`);
      expect(w.err).toContain("supported backends: laravel, express, fastapi");
      expect(w.ran).toEqual([]);
    },
  );

  it("a missing openapi-generator-cli is exit 1 with the install command; the client is kept", async () => {
    const w = world({ "store.json": fixture("store") }, () =>
      Object.assign(new Error("spawn openapi-generator-cli ENOENT"), { code: "ENOENT" }),
    );
    expect(await runGenerateCommand(["store.json", "-b", "laravel"], w.io)).toBe(1);
    expect(w.err).toContain("could not run openapi-generator-cli");
    expect(w.err).toContain("npm install -g @openapitools/openapi-generator-cli");
    expect(w.ran).toHaveLength(1);
    expect(w.written.has("generated/store.api.ts")).toBe(true);
  });

  it("does not generate when the pin fails", async () => {
    const w = world({ "store.json": fixture("store") }, (_, args) =>
      args[0] === "version-manager" ? 4 : 0,
    );
    expect(await runGenerateCommand(["store.json", "-b", "express"], w.io)).toBe(1);
    expect(w.err).toContain("could not pin openapi-generator-cli to 7.28.0 (exit 4)");
    expect(w.ran).toHaveLength(1);
  });

  it("reports the tool's own failure as exit 1", async () => {
    const w = world({ "store.json": fixture("store") }, (_, args) =>
      args[0] === "generate" ? 3 : 0,
    );
    expect(await runGenerateCommand(["store.json", "-b", "laravel"], w.io)).toBe(1);
    expect(w.err).toContain("laravel: openapi-generator-cli exited with 3");
  });

  it.each([
    ["laravel", "php-laravel"],
    ["fastapi", "python-fastapi"],
  ])("-b %s gets the first status of a range, and says so", async (backend, generator) => {
    const ranged = world({ "edge.json": fixture("edge") });
    expect(await runGenerateCommand(["edge.json", "-b", backend], ranged.io)).toBe(0);
    const input = `generated/edge.${backend}.openapi.json`;
    expect(ranged.err).toContain(
      `${generator} cannot read all of this contract, so it gets ${input}`,
    );
    expect(ranged.err).toContain("each status range as its first status");
    expect(ranged.ran[1]).toContain(input);
    const statuses = (path: string) =>
      Object.values(JSON.parse(ranged.written.get(path)!).paths as Record<string, object>)
        .flatMap((item) => Object.values(item))
        .flatMap((operation) => Object.keys(operation?.responses ?? {}));
    expect(statuses(input).filter((s) => s.endsWith("XX"))).toEqual([]);
    expect(statuses(input)).toContain("200");
    // The document other tools read, and the client, keep the range.
    expect(statuses("generated/edge.openapi.json")).toContain("2XX");
  });

  it("-b laravel gets one status for a body that several share: PHP refuses a repeated return type", async () => {
    const contract = JSON.parse(fixture("store"));
    const operation = contract.paths["/users/{id}"].get;
    operation.responses["410"] = structuredClone(operation.responses["404"]);
    const w = world({ "store.json": JSON.stringify(contract) });
    expect(await runGenerateCommand(["store.json", "-b", "laravel"], w.io)).toBe(0);
    expect(w.err).toContain(`${operation.operationId}: 410 left out, its body is that of 404`);
    const document = JSON.parse(w.written.get("generated/store.laravel.openapi.json")!);
    const statuses = Object.keys(document.paths["/users/{id}"].get.responses);
    expect(statuses).toContain("404");
    expect(statuses).not.toContain("410");
    expect(await runGenerateCommand(["store.json", "-b", "fastapi"], w.io)).toBe(0);
    expect(w.ran.at(-1)).toContain("generated/store.openapi.json");
  });

  it("-b fastapi gets no pattern on a date: its models run it on the parsed date and fail", async () => {
    const contract = JSON.parse(fixture("store"));
    const day = { type: "string", format: "date-time", pattern: "^[0-9]", maxLength: 40 };
    contract.components.schemas.Moment = {
      type: "object",
      properties: { at: day, code: { type: "string", pattern: "^[a-z]+$", maxLength: 9 } },
    };
    for (const backend of ["fastapi", "express"]) {
      const w = world({ "store.json": JSON.stringify(contract) });
      expect(await runGenerateCommand(["store.json", "-b", backend], w.io)).toBe(0);
      const own = w.written.get(`generated/store.${backend}.openapi.json`);
      expect(own !== undefined, backend).toBe(backend === "fastapi");
      const { at, code } = JSON.parse(own ?? w.written.get("generated/store.openapi.json")!)
        .components.schemas.Moment.properties;
      expect(at.pattern).toBe(backend === "fastapi" ? undefined : "^[0-9]");
      expect(code.pattern).toBe("^[a-z]+$");
    }
  });

  it("does not warn about status ranges for exact statuses or for express", async () => {
    const exact = world({ "store.json": fixture("store") });
    expect(await runGenerateCommand(["store.json", "-b", "laravel"], exact.io)).toBe(0);
    expect(await runGenerateCommand(["store.json", "-b", "fastapi"], exact.io)).toBe(0);
    expect(exact.err).not.toContain("status range");
    const express = world({ "edge.json": fixture("edge") });
    expect(await runGenerateCommand(["edge.json", "-b", "express"], express.io)).toBe(0);
    expect(express.err).not.toContain("status range");
  });
});

describe("foreignView: the document other tools read", () => {
  it("drops x-apixa on the document and on every operation, at every method", async () => {
    const { foreignView } = await import("@apixa/contract");
    for (const name of ["store", "edge"]) {
      const text = JSON.stringify(foreignView(JSON.parse(fixture(name))));
      expect(text, name).not.toContain('"x-apixa"');
    }
  });

  it("keeps a schema property named x-apixa (data, not an extension) and does not change its input", async () => {
    const { foreignView } = await import("@apixa/contract");
    const doc = {
      openapi: "3.1.0",
      "x-apixa": { resources: {} },
      paths: { "/a": { get: { "x-apixa": { resource: "a" }, "x-acme": 1, responses: {} } } },
      components: {
        schemas: { A: { type: "object", properties: { "x-apixa": { type: "string" } } } },
      },
    };
    const before = structuredClone(doc);
    const view = foreignView(doc) as typeof doc;
    expect(view).not.toHaveProperty("x-apixa");
    expect(view.paths["/a"].get).toEqual({ responses: {} });
    expect(view.components.schemas.A.properties).toHaveProperty("x-apixa");
    expect(doc).toEqual(before);
  });
});
