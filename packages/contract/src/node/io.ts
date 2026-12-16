import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { CliIo } from "./cli.js";

/** The real process, file system and module loader. */
export function nodeIo(): CliIo {
  return {
    out: (text) => void process.stdout.write(text),
    err: (text) => void process.stderr.write(text),
    readFile: async (path) => new Uint8Array(await readFile(path)),
    writeFile: (path, text) => writeFile(path, text, "utf8"),
    mkdir: async (path) => void (await mkdir(path, { recursive: true })),
    exec: (command, args, options) =>
      new Promise((done, fail) => {
        const child = spawn(command, [...args], {
          shell: false,
          stdio: "inherit",
          env: { ...process.env, ...options.env },
        });
        child.on("error", fail);
        child.on("close", (code) => done({ code: code ?? 1 }));
      }),
    importModule: (path) =>
      import(pathToFileURL(resolve(path)).href) as Promise<Record<string, unknown>>,
  };
}
