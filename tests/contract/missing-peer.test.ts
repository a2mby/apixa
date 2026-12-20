// v3.7.0 step 3: the generator's tools are optional peers. With one missing, `apixa generate` names it and exits 1,
// writes nothing, and `apixa validate` still runs. (The packed check in verify-cli-consumer.mjs runs `export` and
// `validate` with none of them installed.)
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { runGenerateCommand, runValidateCommand, type ContractCliIo } from "@apixa/contract/node";

vi.mock("esbuild", () => {
  throw new Error("Cannot find package 'esbuild' imported from apixa");
});

const store = readFileSync(
  new URL("../contract-spike/fixtures/store.apixa.json", import.meta.url),
  "utf8",
);

function world() {
  const written = new Map<string, string>();
  let out = "";
  let err = "";
  const io: ContractCliIo = {
    out: (text) => void (out += text),
    err: (text) => void (err += text),
    readFile: async () => new TextEncoder().encode(store),
    writeFile: async (path, text) => void written.set(path, text),
    mkdir: async () => {},
    exec: async () => ({ code: 0 }),
  };
  return {
    io,
    written,
    get out() {
      return out;
    },
    get err() {
      return err;
    },
  };
}

describe("a missing optional peer", () => {
  it("generate names the package, prints the install command, writes nothing and exits 1", async () => {
    const w = world();
    expect(await runGenerateCommand(["store.json", "-b", "laravel"], w.io)).toBe(1);
    expect(w.err).toContain('the optional peer "esbuild"');
    expect(w.err).toContain("npm install -D ajv ajv-formats esbuild openapi-typescript typescript");
    expect(w.written.size).toBe(0);
  });

  it("validate still runs", async () => {
    const w = world();
    expect(await runValidateCommand(["store.json"], w.io)).toBe(0);
    expect(w.out).toContain("store.json: valid");
  });
});
