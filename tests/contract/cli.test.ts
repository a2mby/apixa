import { readFileSync } from "node:fs";
import { defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { EXTERNAL_GENERATORS, runCli, type CliIo } from "@apixa/contract/node";
import { createFakeTransport } from "../helpers/fake-transport.js";

const fixture = (name: string, extension: "json" | "yaml" = "json") =>
  readFileSync(
    new URL(`../contract-spike/fixtures/${name}.apixa.${extension}`, import.meta.url),
    "utf8",
  );

/** An in-memory process: files, output and the programs that would have run. */
function fakeIo(
  files: Record<string, string>,
  modules: Record<string, Record<string, unknown>> = {},
) {
  const written = new Map<string, string>();
  const made: string[] = [];
  const ran: { command: string; args: readonly string[]; env?: Record<string, string> }[] = [];
  let out = "";
  let err = "";
  let exitCode = 0;
  let failFrom = 0; // 1-based index of the first exec call that fails; 0 means none after failExec
  const io: CliIo = {
    out: (text) => void (out += text),
    err: (text) => void (err += text),
    readFile: async (path) => {
      if (!(path in files)) throw new Error(`ENOENT: ${path}`);
      return new TextEncoder().encode(files[path]!);
    },
    writeFile: async (path, text) => void written.set(path, text),
    mkdir: async (path) => void made.push(path),
    exec: async (command, args, options) => {
      ran.push({ command, args, env: options.env });
      return { code: failFrom > 0 && ran.length >= failFrom ? 3 : exitCode };
    },
    importModule: async (path) => {
      if (!(path in modules)) throw new Error(`cannot import ${path}`);
      return modules[path]!;
    },
  };
  return {
    io,
    written,
    made,
    ran,
    get out() {
      return out;
    },
    get err() {
      return err;
    },
    failExec: () => void (exitCode = 3),
    failFrom: (call: number) => void (failFrom = call),
  };
}

describe("validate", () => {
  it("accepts the committed contracts, in YAML and JSON", async () => {
    const world = fakeIo({
      "store.yaml": fixture("store", "yaml"),
      "store.json": fixture("store"),
    });
    expect(await runCli(["validate", "store.yaml", "store.json"], world.io)).toBe(0);
    expect(world.out).toContain("store.yaml: valid");
    expect(world.out).toContain("store.json: valid");
    expect(world.err).toBe("");
  });

  it("exits 1 with a pointer and a code for a contract the profile rejects", async () => {
    const doc = JSON.parse(fixture("store"));
    doc.openapi = "3.2.0";
    const world = fakeIo({ "bad.json": JSON.stringify(doc) });
    expect(await runCli(["validate", "bad.json"], world.io)).toBe(1);
    expect(world.err).toContain("APX001");
    expect(world.err).toContain("$.openapi");
  });

  it("reports a loader error with its position and stops before the profile", async () => {
    const world = fakeIo({ "dup.yaml": "a: 1\na: 2\n" });
    expect(await runCli(["validate", "dup.yaml"], world.io)).toBe(1);
    expect(world.err).toContain("APX102");
    expect(world.err).toContain("line 2");
    expect(world.err).not.toContain("APX0");
  });

  it("never guesses a format from the contents, and reports a missing file", async () => {
    const world = fakeIo({ "contract.txt": fixture("store") });
    expect(await runCli(["validate", "contract.txt", "missing.yaml"], world.io)).toBe(1);
    expect(world.err).toContain("must be .yaml, .yml or .json");
    expect(world.err).toContain("ENOENT");
  });

  it("is a usage error with no file", async () => {
    const world = fakeIo({});
    expect(await runCli(["validate"], world.io)).toBe(2);
    expect(world.err).toContain("usage:");
  });
});

describe("generate", () => {
  it("writes the typed client files for a contract", async () => {
    const world = fakeIo({ "store.yaml": fixture("store", "yaml") });
    expect(await runCli(["generate", "store.yaml", "--out", "out/store"], world.io)).toBe(0);
    expect(world.made).toEqual(["out/store"]);
    expect([...world.written.keys()].sort()).toEqual([
      "out/store/standard-schema-adapter.ts",
      "out/store/store.api.ts",
      "out/store/store.openapi.json",
      "out/store/store.types.ts",
      "out/store/validators.d.mts",
      "out/store/validators.mjs",
    ]);
    expect(world.written.get("out/store/store.api.ts")).toContain("defineApi");
  });

  it("writes nothing for a rejected contract", async () => {
    const doc = JSON.parse(fixture("store"));
    doc.openapi = "3.2.0";
    const world = fakeIo({ "bad.json": JSON.stringify(doc) });
    expect(await runCli(["generate", "bad.json", "--out", "out"], world.io)).toBe(1);
    expect(world.written.size).toBe(0);
    expect(world.made).toEqual([]);
  });

  it("writes to ./generated without --out", async () => {
    const world = fakeIo({ "store.yaml": fixture("store", "yaml") });
    expect(await runCli(["generate", "store.yaml"], world.io)).toBe(0);
    expect(world.made).toEqual(["generated"]);
  });

  it("is a usage error without a contract", async () => {
    expect(await runCli(["generate"], fakeIo({}).io)).toBe(2);
  });
});

describe("export", () => {
  const Item = z.object({ id: z.string(), name: z.string().max(40) });
  const client = defineApi({
    baseURL: "https://api.example.com",
    transport: createFakeTransport(() => ({ body: {} })),
    resources: {
      items: {
        path: "/items",
        schema: { response: Item },
        operations: { getAll: true, getById: true },
      },
    },
  } as never);

  it("writes a contract the validate command accepts, as YAML or JSON", async () => {
    const overlay = JSON.stringify({ info: { title: "Items", version: "1.0.0" } });
    for (const out of ["items.yaml", "items.json"]) {
      const world = fakeIo({ "overlay.json": overlay }, { "app.mjs": { default: client } });
      expect(
        await runCli(["export", "app.mjs", "--out", out, "--overlay", "overlay.json"], world.io),
      ).toBe(0);
      const text = world.written.get(out)!;
      const check = fakeIo({ [out]: text });
      expect(await runCli(["validate", out], check.io), check.err).toBe(0);
    }
  });

  it("finds the client by name and refuses when there is none", async () => {
    const world = fakeIo({}, { "app.mjs": { users: client }, "empty.mjs": {} });
    expect(
      await runCli(["export", "app.mjs", "--out", "a.json", "--export", "users"], world.io),
    ).toBe(0);
    expect(await runCli(["export", "empty.mjs", "--out", "a.json"], world.io)).toBe(2);
    expect(world.err).toContain("defineApi() client");
  });

  it("exits 1 and writes nothing when the export has an error", async () => {
    const hazard = defineApi({
      baseURL: "https://api.example.com",
      transport: createFakeTransport(() => ({ body: {} })),
      response: { unwrap: "data" },
      resources: { items: { path: "/items", schema: { response: Item } } },
    } as never);
    const world = fakeIo({}, { "app.mjs": { default: hazard } });
    expect(await runCli(["export", "app.mjs", "--out", "x.json"], world.io)).toBe(1);
    expect(world.err).toContain("APX303");
    expect(world.written.size).toBe(0);
    const accepted = fakeIo({}, { "app.mjs": { default: hazard } });
    expect(
      await runCli(["export", "app.mjs", "--out", "x.json", "--accept-wire-hazards"], accepted.io),
    ).toBe(0);
  });
});

describe("external generators", () => {
  it("validates the contract, then runs the pinned third-party generator without a shell", async () => {
    const world = fakeIo({ "store.yaml": fixture("store", "yaml") });
    expect(
      await runCli(
        ["external", "python", "store.yaml", "--out", "client", "--generator-version", "7.10.0"],
        world.io,
      ),
    ).toBe(0);
    expect(world.ran).toEqual([
      {
        command: "openapi-generator-cli",
        args: ["version-manager", "set", "7.10.0"],
      },
      {
        command: "openapi-generator-cli",
        args: ["generate", "-i", "store.yaml", "-g", "python", "-o", "client"],
      },
    ]);
  });

  it("knows the PHP and Python generators, and refuses an unknown one", async () => {
    expect(Object.keys(EXTERNAL_GENERATORS).sort()).toEqual(["php", "php-laravel", "python"]);
    const world = fakeIo({ "store.yaml": fixture("store", "yaml") });
    expect(
      await runCli(
        ["external", "ruby", "store.yaml", "--out", "x", "--generator-version", "7.10.0"],
        world.io,
      ),
    ).toBe(2);
    expect(world.err).toContain("known generators: php-laravel, php, python");
  });

  it("requires a pinned version and never runs on a floating one", async () => {
    const world = fakeIo({ "store.yaml": fixture("store", "yaml") });
    expect(await runCli(["external", "python", "store.yaml", "--out", "c"], world.io)).toBe(2);
    expect(
      await runCli(
        ["external", "python", "store.yaml", "--out", "c", "--generator-version", "latest"],
        world.io,
      ),
    ).toBe(2);
    expect(world.ran).toEqual([]);
  });

  it("does not hand a rejected contract to a third-party tool", async () => {
    const doc = JSON.parse(fixture("store"));
    doc.openapi = "3.2.0";
    const world = fakeIo({ "bad.json": JSON.stringify(doc) });
    expect(
      await runCli(
        ["external", "php", "bad.json", "--out", "c", "--generator-version", "7.10.0"],
        world.io,
      ),
    ).toBe(1);
    expect(world.ran).toEqual([]);
  });

  it("does not generate when the pin fails", async () => {
    const world = fakeIo({ "store.yaml": fixture("store", "yaml") });
    world.failExec();
    expect(
      await runCli(
        ["external", "php", "store.yaml", "--out", "c", "--generator-version", "7.10.0"],
        world.io,
      ),
    ).toBe(1);
    expect(world.ran).toHaveLength(1);
    expect(world.err).toContain("could not pin");
  });

  it("reports the tool's own failure", async () => {
    const world = fakeIo({ "store.yaml": fixture("store", "yaml") });
    world.failFrom(2);
    expect(
      await runCli(
        ["external", "php", "store.yaml", "--out", "c", "--generator-version", "7.10.0"],
        world.io,
      ),
    ).toBe(1);
    expect(world.err).toContain("exited with 3");
  });
});

describe("usage", () => {
  it("is exit code 2 with the usage text for an unknown command", async () => {
    const world = fakeIo({});
    expect(await runCli(["publish"], world.io)).toBe(2);
    expect(world.err).toContain("validate");
  });
});
