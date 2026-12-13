// SPIKE ONLY. Executes the committed standalone validators in two restrictive runtimes, WITHOUT touching production code:
//   1. Vercel Edge Runtime (`edge-runtime` package): code generation from strings is disabled there.
//   2. A real Chromium (playwright-core, from the repository) under `Content-Security-Policy: script-src 'self'`
//      (no `unsafe-eval`): the page proves `new Function` is blocked and the validators still work.
// Run from the repository root after `npm install` of ../tools/package.json plus `edge-runtime` in the tools directory:
//   node <tools-dir>/verify-runtimes.mjs        (needs a Chromium: $APIXA_CHROMIUM or the Playwright cache)
// Not part of CI. It is a verification script, not a test, because it needs a browser and a network install.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { homedir, platform } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(".");
const dir = (name) => join(root, "tests/contract-spike/generated", name);
const validators = readFileSync(dir("validators.mjs"), "utf8");
const user = { id: 7, email: "ada@example.com", name: "Ada", deletedAt: null, role: "admin" };
const results = [];
const record = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? `: ${detail}` : ""}`);
};

// ---- 1. Edge runtime ---------------------------------------------------------------------------------------------
try {
  const { EdgeRuntime } = createRequire(import.meta.url)("edge-runtime");
  const runtime = new EdgeRuntime();
  const code = `${validators.replace(/^export \{[\s\S]*?\};?\s*$/m, "")}
    const out = {};
    try { new Function("return 1"); out.evalBlocked = false; } catch (e) { out.evalBlocked = true; }
    out.ok = typeof User === "function" ? User(${JSON.stringify(user)}) : null;
    out.bad = typeof User === "function" ? User({ nope: 1 }) : null;
    out;`;
  // The ES module exports are stripped above so the bundle can run as a script; the validator is exported as `User`.
  const exportMatch = /export\s*\{([\s\S]*?)\}/.exec(validators);
  assert(exportMatch, "no export list in validators.mjs");
  const aliases = [...exportMatch[1].matchAll(/(\w+)\s+as\s+(\w+)/g)]
    .map((m) => `const ${m[2]} = ${m[1]};`)
    .join("\n");
  const script = `${validators.replace(/export\s*\{[\s\S]*?\};?\s*$/m, "")}\n${aliases}\n(function(){ ${code.split("\n").slice(1).join("\n")} return out; })()`;
  const result = runtime.evaluate(script);
  record("edge-runtime: code generation from strings is disabled", result.evalBlocked === true);
  record("edge-runtime: valid payload accepted", result.ok === true);
  record("edge-runtime: invalid payload rejected", result.bad === false);
} catch (error) {
  record("edge-runtime", false, `${error.message}`);
}

// ---- 2. Real browser under a strict CSP ---------------------------------------------------------------------------
function findChromium() {
  if (process.env.APIXA_CHROMIUM) return process.env.APIXA_CHROMIUM;
  const cache =
    process.env.PLAYWRIGHT_BROWSERS_PATH ??
    (platform() === "darwin"
      ? join(homedir(), "Library/Caches/ms-playwright")
      : join(homedir(), ".cache/ms-playwright"));
  if (!existsSync(cache)) return undefined;
  for (const d of readdirSync(cache)
    .filter((x) => /^chromium-\d+$/.test(x))
    .sort()
    .reverse()) {
    for (const rel of [
      "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
      "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
      "chrome-linux/chrome",
    ])
      if (existsSync(join(cache, d, rel))) return join(cache, d, rel);
  }
}
const executablePath = findChromium();
if (!executablePath) {
  record("browser CSP", false, "no Chromium found (set APIXA_CHROMIUM); NOT EXECUTED");
} else {
  const { chromium } = createRequire(join(root, "package.json"))("playwright-core");
  const main = `
    import * as V from "/validators.mjs";
    const out = { ok: V.User(${JSON.stringify(user)}), bad: V.User({ nope: 1 }), evalBlocked: false };
    try { new Function("return 1")(); } catch (e) { out.evalBlocked = true; }
    document.title = JSON.stringify(out);`;
  // No inline script: the CSP (script-src 'self') would block it, exactly as it blocks eval.
  const page = `<!doctype html><meta charset="utf-8"><script type="module" src="/main.mjs"></script>`;
  const csp = "default-src 'none'; script-src 'self'";
  const server = createServer((req, res) => {
    const headers = { "content-security-policy": csp };
    if (req.url === "/validators.mjs")
      res.writeHead(200, { ...headers, "content-type": "text/javascript" }).end(validators);
    else if (req.url === "/main.mjs")
      res.writeHead(200, { ...headers, "content-type": "text/javascript" }).end(main);
    else res.writeHead(200, { ...headers, "content-type": "text/html" }).end(page);
  }).listen(0);
  await new Promise((r) => server.once("listening", r));
  const browser = await chromium.launch({ executablePath });
  try {
    const p = await browser.newPage();
    const violations = [];
    p.on("console", (m) => violations.push(m.text()));
    await p.goto(`http://127.0.0.1:${server.address().port}/`);
    await p.waitForFunction(() => document.title.startsWith("{"), null, { timeout: 10000 });
    const out = JSON.parse(await p.title());
    record(
      `browser (${await browser.version()}) CSP script-src 'self': eval blocked`,
      out.evalBlocked === true,
    );
    record("browser CSP: valid payload accepted", out.ok === true);
    record("browser CSP: invalid payload rejected", out.bad === false);
  } catch (error) {
    record("browser CSP", false, error.message);
  } finally {
    await browser.close();
    server.close();
  }
}
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
