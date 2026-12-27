import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import * as nodeModule from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { CliIo } from "./cli.js";

const TYPESCRIPT_FILE = /\.[cm]?ts$/i;

/**
 * Resolves a relative import of a TypeScript file as TypeScript and bundlers do: `./user` is `./user.ts` or
 * `./user/index.ts`, and `./user.js` is `./user.ts`. What Node finds itself is never changed. Needs Node 22.15 or later;
 * an older one reports the import as missing.
 */
function resolveTypeScript(): { deregister(): void } | undefined {
  return nodeModule.registerHooks?.({
    resolve(specifier, context, next) {
      try {
        return next(specifier, context);
      } catch (cause) {
        if (!/^\.\.?(\/|$)/.test(specifier) || !TYPESCRIPT_FILE.test(context.parentURL ?? ""))
          throw cause;
        const source = specifier.replace(/\.([cm]?)js$/, ".$1ts");
        for (const file of source === specifier
          ? [`${specifier}.ts`, `${specifier}/index.ts`]
          : [source])
          try {
            return next(file, context);
          } catch {
            // the next spelling, then Node's own error
          }
        throw cause;
      }
    },
  });
}

/**
 * Loads a module for `apixa export`. TypeScript runs through Node's own type stripping, with no loader and no extra
 * dependency, so the failures Node reports (an old Node, a missing file, syntax that needs a transform) are turned into
 * messages that say what to change.
 */
export async function loadModule(path: string): Promise<Record<string, unknown>> {
  const typescript = TYPESCRIPT_FILE.test(path);
  const stripping = (process.features as { typescript?: false | "strip" | "transform" }).typescript;
  if (typescript && !stripping)
    throw new Error(
      `loading a TypeScript file needs Node's built-in type stripping (Node 22.18 or later, or 22.6 and later with --experimental-strip-types); this is Node ${process.versions.node}. Upgrade Node, or point at a built .js file.`,
    );
  const hooks = typescript ? resolveTypeScript() : undefined;
  try {
    return (await import(pathToFileURL(resolve(path)).href)) as Record<string, unknown>;
  } catch (cause) {
    const code = (cause as { code?: string } | null)?.code;
    const message = cause instanceof Error ? cause.message : String(cause);
    if (typescript && code === "ERR_MODULE_NOT_FOUND" && !/Cannot find package/.test(message))
      throw new Error(
        `${message}\nCheck the relative import. Before Node 22.15, write it with its .ts extension.`,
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
  } finally {
    hooks?.deregister();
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
