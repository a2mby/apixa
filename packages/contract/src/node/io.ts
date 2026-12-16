import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { CliIo } from "./cli.js";

const TYPESCRIPT_FILE = /\.[cm]?ts$/i;

/**
 * Loads a module for `apixa export`. TypeScript runs through Node's own type stripping, with no loader and no extra
 * dependency, so the failures Node reports (an old Node, extensionless imports, syntax that needs a transform) are
 * turned into messages that say what to change.
 */
export async function loadModule(path: string): Promise<Record<string, unknown>> {
  const typescript = TYPESCRIPT_FILE.test(path);
  const stripping = (process.features as { typescript?: false | "strip" | "transform" }).typescript;
  if (typescript && !stripping)
    throw new Error(
      `loading a TypeScript file needs Node's built-in type stripping (Node 22.18 or later, or 22.6 and later with --experimental-strip-types); this is Node ${process.versions.node}. Upgrade Node, or point at a built .js file.`,
    );
  try {
    return (await import(pathToFileURL(resolve(path)).href)) as Record<string, unknown>;
  } catch (cause) {
    const code = (cause as { code?: string } | null)?.code;
    const message = cause instanceof Error ? cause.message : String(cause);
    if (typescript && code === "ERR_MODULE_NOT_FOUND" && !/Cannot find package/.test(message))
      throw new Error(
        `${message}\nNode's type stripping does not resolve extensionless or .js imports to .ts files: write relative imports with their .ts extension (and \`import type\` for types).`,
        { cause },
      );
    if (code === "ERR_MODULE_NOT_FOUND")
      throw new Error(`${message}\nInstall the project's dependencies, then run apixa again.`, {
        cause,
      });
    if (code === "ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX")
      throw new Error(
        `${message}\nNode's type stripping removes types only: enums, namespaces and parameter properties need a transform. Use erasable syntax (see the TypeScript erasableSyntaxOnly option) in the files this one imports.`,
        { cause },
      );
    throw cause instanceof Error ? cause : new Error(message);
  }
}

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
    importModule: loadModule,
  };
}
