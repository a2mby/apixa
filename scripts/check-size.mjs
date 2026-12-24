#!/usr/bin/env node
/**
 * Bundle-size budget for the published `apixa` package (ADR 014 C12, field-test F-061).
 *
 * Each entry below is a small app, taken from the field test's bundle variants, bundled from the
 * built `dist/` with esbuild the way an application bundler would (browser, ESM, minified,
 * tree-shaken). Framework peers are external, so the number is what Apixa itself adds. The gzip
 * size of each bundle must stay within its budget in `scripts/size-budgets.json`.
 *
 *   pnpm build && pnpm check:size            # check
 *   pnpm check:size --update                 # rewrite the budgets: measured size + 5% headroom
 *
 * A budget is a ceiling, not a target: raise it in the same pull request that adds the bytes, and
 * say why.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const budgetsFile = join(root, "scripts/size-budgets.json");
const update = process.argv.includes("--update");
const HEADROOM = 1.05;

const peers = ["react", "react-dom", "react/jsx-runtime", "@tanstack/react-query", "zod", "yaml"];

/** name -> entry source. Each imports the package by its public name. */
const entries = {
  "apixa: defineApi with one resource": `
    import { defineApi } from "apixa";
    const api = defineApi({ baseURL: "http://x", resources: { items: { path: "/items" } } });
    console.log(await api.items.getAll());
  `,
  "apixa/lite: defineApi with one resource": `
    import { defineApi } from "apixa/lite";
    const api = defineApi({ baseURL: "http://x", resources: { items: { path: "/items" } } });
    console.log(await api.items.getAll());
  `,
  "apixa: one error guard": `
    import { isHttpError } from "apixa";
    console.log(isHttpError(globalThis.lastError));
  `,
  "apixa/react: provider and one query": `
    import { createElement } from "react";
    import { defineApi } from "apixa";
    import { ApixaProvider, useResourceQuery } from "apixa/react";
    const api = defineApi({ baseURL: "http://x", resources: { items: { path: "/items" } } });
    function List() {
      const q = useResourceQuery(api.items, { queryKey: ["items"] });
      return createElement("p", null, JSON.stringify(q.data));
    }
    export const app = createElement(ApixaProvider, null, createElement(List));
  `,
};

if (!existsSync(join(root, "dist/index.js"))) {
  console.error("check:size: dist/ is missing. Run `pnpm build` first.");
  process.exit(1);
}

/** Resolve `apixa` and `apixa/*` through the package's own `exports` (`import` condition). */
const exportsMap = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).exports;
const selfPackage = {
  name: "apixa-self",
  setup(b) {
    b.onResolve({ filter: /^apixa(\/.*)?$/ }, (args) => {
      const subpath = `.${args.path.slice("apixa".length)}`;
      const target = exportsMap[subpath]?.import;
      if (typeof target !== "string") {
        return { errors: [{ text: `apixa has no "${subpath}" export with an import condition` }] };
      }
      return { path: join(root, target) };
    });
  },
};

async function measure(source) {
  const result = await build({
    stdin: { contents: source, resolveDir: root, loader: "js", sourcefile: "entry.js" },
    bundle: true,
    write: false,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    external: peers,
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [selfPackage],
    logLevel: "silent",
  });
  const code = result.outputFiles[0].contents;
  return { raw: code.byteLength, gzip: gzipSync(code, { level: 9 }).byteLength };
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
const budgets = existsSync(budgetsFile) ? JSON.parse(readFileSync(budgetsFile, "utf8")) : {};
const next = {};
let failed = false;

for (const [name, source] of Object.entries(entries)) {
  const size = await measure(source);
  next[name] = { gzipBytes: Math.ceil((size.gzip * HEADROOM) / 100) * 100 };
  const budget = budgets[name]?.gzipBytes;
  if (update) {
    console.log(
      `${name}: ${kb(size.gzip)} gzip (${kb(size.raw)} raw) -> budget ${kb(next[name].gzipBytes)}`,
    );
    continue;
  }
  if (budget === undefined) {
    console.error(`✗ ${name}: no budget in scripts/size-budgets.json (run with --update)`);
    failed = true;
  } else if (size.gzip > budget) {
    console.error(`✗ ${name}: ${kb(size.gzip)} gzip is over its budget of ${kb(budget)}`);
    failed = true;
  } else {
    console.log(`✓ ${name}: ${kb(size.gzip)} gzip (${kb(size.raw)} raw), budget ${kb(budget)}`);
  }
}

if (update) {
  writeFileSync(budgetsFile, `${JSON.stringify(next, null, 2)}\n`);
  console.log("Budgets written to scripts/size-budgets.json.");
} else {
  const stale = Object.keys(budgets).filter((name) => !(name in entries));
  if (stale.length > 0) {
    console.error(`✗ budgets without an entry: ${stale.join(", ")}`);
    failed = true;
  }
  if (failed) process.exit(1);
}
