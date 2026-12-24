// An optional peer that is installed but does not load (openapi-typescript beside TypeScript 7) is not a missing package:
// installing it again cannot help. The packed check in verify-cli-consumer.mjs runs the real TypeScript 7.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { runGenerateCommand } from "@apixa/contract/node";

vi.mock("openapi-typescript", () => {
  throw new TypeError("Cannot read properties of undefined (reading 'createKeywordTypeNode')");
});

it("is APX203, without the install command, and writes nothing", async () => {
  let err = "";
  const write = vi.fn(async () => {});
  const code = await runGenerateCommand(["store.json"], {
    out: () => {},
    err: (text) => void (err += text),
    readFile: async () =>
      readFileSync(new URL("../contract-spike/fixtures/store.apixa.json", import.meta.url)),
    writeFile: write,
    mkdir: async () => {},
    exec: async () => ({ code: 0 }),
  });
  expect(code).toBe(1);
  expect(err).toContain('APX203 $: the optional peer "openapi-typescript" is installed but cannot');
  expect(err).not.toContain("APX200");
  expect(err).not.toContain("npm install");
  expect(write).not.toHaveBeenCalled();
});
