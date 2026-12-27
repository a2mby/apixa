// Interoperability gate G-4 (docs/contracts/phase-3-plan.md): does everything Apixa writes or ships as a contract
// stand up to tools that are not Apixa? Every tool and version below is pinned, installed fresh into a temporary
// directory, and nothing is added to the repository's own dependencies.
//
//   node scripts/verify-interop.mjs                 # the whole gate
//   node scripts/verify-interop.mjs --skip-generators   # without Java, PHP and the generators (local convenience)
//
// It needs the built package (`pnpm build`), Python 3.12 (override with INTEROP_PYTHON), Node, and for the
// generators Java 17+ and PHP 8. A tool that is missing is a failure with a message, never a silent skip.
//
// Vendor extensions and both dialect identifiers are checked on both sides: the outside tools accept them, and so do
// Apixa's own reader (GAP-19 and GAP-21 are closed since v3.5.0) and its generator, which sets them aside before Ajv or
// the type tool reads the contract and produces the same client with and without them.
import { spawn, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deepStrictEqual } from "node:assert/strict";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const skipGenerators = process.argv.includes("--skip-generators");

/** Every version the gate depends on. Changing one is a reviewed change, and the run proves it still passes. */
const PINS = {
  // npm packages installed into the temporary directory
  redocly: "2.95.0",
  generatorCli: "2.44.1",
  // the OpenAPI Generator JAR the npm wrapper downloads (Maven Central latest stable when the gate was written)
  generator: "7.28.0",
  // what the generated Express server needs to read OpenAPI 3.1 (its own package.json asks for 4, which reads only 3.0)
  expressValidator: "5.9.1",
  // Python: scripts/interop/requirements.txt pins openapi-spec-validator 0.9.0, PyYAML 6.0.5, ruamel.yaml 0.19.1
  // and the packages a generated Python client imports.
};
const MINIMUM = { examples: 6, fixtures: 5, roundtrip: 1, exported: 8 };

const work = mkdtempSync(join(tmpdir(), "apixa-interop-"));
// The generator's npm wrapper has been seen writing its pin file (`openapitools.json`) into the repository root although
// every call runs in the temporary directory. The run removes it at the end when it was not there before it started.
const strayPin = join(root, "openapitools.json");
const hadPin = existsSync(strayPin);
const failures = [];
let checks = 0;

const log = (text) => console.log(text);
function ok(message) {
  checks++;
  log(`  ok   ${message}`);
}
function fail(message) {
  checks++;
  failures.push(message);
  log(`  FAIL ${message}`);
}
function check(condition, message, detail = "") {
  if (condition) ok(message);
  else
    fail(
      detail ? `${message}\n         ${detail.trim().split("\n").join("\n         ")}` : message,
    );
}
function section(title) {
  log(`\n== ${title}`);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
  if (result.error) throw new Error(`cannot run ${command}: ${result.error.message}`);
  return {
    code: result.status,
    out: result.stdout ?? "",
    err: result.stderr ?? "",
    all: `${result.stdout}${result.stderr}`,
  };
}
function mustRun(command, args, options) {
  const result = run(command, args, options);
  if (result.code !== 0)
    throw new Error(`${command} ${args.join(" ")} exited ${result.code}\n${result.all}`);
  return result;
}

// ---- setup: pinned tools in a temporary directory -------------------------------------------------------------------
const python = process.env.INTEROP_PYTHON ?? "python3.12";
const venv = join(work, "venv");
const bin = (name) => join(venv, "bin", name);

function setup() {
  section("Setup (pinned tools, installed fresh)");
  const version = mustRun(python, ["--version"]).all.trim();
  log(`  ${version}`);
  mustRun(python, ["-m", "venv", venv]);
  mustRun(bin("pip"), [
    "install",
    "-q",
    "--disable-pip-version-check",
    "-r",
    join(root, "scripts/interop/requirements.txt"),
  ]);
  writeFileSync(join(work, "package.json"), '{"private":true}');
  mustRun(
    "npm",
    [
      "install",
      "--no-audit",
      "--no-fund",
      "--save-exact",
      `@redocly/cli@${PINS.redocly}`,
      `@openapitools/openapi-generator-cli@${PINS.generatorCli}`,
    ],
    { cwd: work },
  );
  log(`  Redocly ${mustRun(join(work, "node_modules/.bin/redocly"), ["--version"]).out.trim()}`);
  log(
    `  openapi-spec-validator ${mustRun(bin("pip"), ["show", "openapi-spec-validator"]).out.match(/Version: (\S+)/)?.[1]}`,
  );
}

// ---- the corpus -------------------------------------------------------------------------------------------------------
const files = (dir, pattern) =>
  existsSync(join(root, dir))
    ? readdirSync(join(root, dir))
        .filter((f) => pattern.test(f))
        .sort()
        .map((f) => join(root, dir, f))
    : [];

/** Documents exported fresh by the built `apixa` bin from the corpus clients, in JSON and YAML. */
function exportCorpus() {
  const out = join(work, "exported");
  mkdirSync(out);
  const written = [];
  for (const client of readdirSync(join(root, "scripts/interop/clients"))
    .filter((f) => f.endsWith(".mjs"))
    .sort()) {
    for (const ext of ["json", "yaml"]) {
      const target = join(out, `${basename(client, ".mjs")}.${ext}`);
      const own = join(root, "scripts/interop/clients", `${basename(client, ".mjs")}.overlay.json`);
      const overlay = existsSync(own) ? own : join(root, "scripts/interop/overlay.json");
      mustRun(
        "node",
        [
          join(root, "dist/cli.js"),
          "export",
          join(root, "scripts/interop/clients", client),
          "--overlay",
          overlay,
          "-o",
          target,
        ],
        { cwd: root },
      );
      written.push(target);
    }
  }
  return written;
}

let YAML;
const readData = (file) =>
  /\.json$/.test(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : YAML.parse(readFileSync(file, "utf8"), { version: "1.2", schema: "core" });

/** A deep copy without `x-apixa`, at every depth. */
function withoutApixa(value) {
  if (Array.isArray(value)) return value.map(withoutApixa);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => k !== "x-apixa")
        .map(([k, v]) => [k, withoutApixa(v)]),
    );
  return value;
}
const hasApixa = (value) =>
  Array.isArray(value)
    ? value.some(hasApixa)
    : value && typeof value === "object"
      ? Object.entries(value).some(([k, v]) => k === "x-apixa" || hasApixa(v))
      : false;

const write = (name, data) => {
  const path = join(work, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
  return path;
};

/** A copy of a document with a response status the specification does not allow: every validator must say so. */
function withBadStatus(doc) {
  const copy = structuredClone(doc);
  const operation = Object.values(Object.values(copy.paths)[0]).find(
    (v) => v && typeof v === "object" && v.responses,
  );
  operation.responses.nope = { description: "not a status" };
  return copy;
}

// ---- the tools --------------------------------------------------------------------------------------------------------
const validator = (file) => run(bin("openapi-spec-validator"), [file]);
const redocly = (...args) => run(join(work, "node_modules/.bin/redocly"), args, { cwd: work });
const lint = (file) => redocly("lint", "--extends", "minimal", file);

function acceptsEverywhere(label, file) {
  const v = validator(file);
  check(v.code === 0, `${label}: openapi-spec-validator accepts`, v.all);
  const r = lint(file);
  check(r.code === 0, `${label}: Redocly lint accepts`, r.all);
}

function interoperability(corpus) {
  section("1. Official validator and Redocly accept every document, with and without x-apixa");
  for (const file of corpus) {
    const label = relative(root, file).startsWith("..")
      ? `exported/${basename(file)}`
      : relative(root, file);
    acceptsEverywhere(label, file);
    if (!/\.json$/.test(file)) continue;
    const data = readData(file);
    if (hasApixa(data)) {
      const stripped = write(`stripped/${basename(file)}`, withoutApixa(data));
      acceptsEverywhere(`${label} without x-apixa`, stripped);
    }
  }

  section(
    "2. Negative control: a response status that is not a status is rejected, for that reason",
  );
  for (const file of corpus.filter((f) => /\.json$/.test(f)).slice(0, 3)) {
    const bad = write(`negative/${basename(file)}`, withBadStatus(readData(file)));
    const v = validator(bad);
    check(
      v.code !== 0 && /nope/.test(v.all),
      `${basename(file)}: openapi-spec-validator rejects 'nope'`,
      v.all.slice(0, 400),
    );
    const r = lint(bad);
    check(
      r.code !== 0 && /nope/.test(r.all),
      `${basename(file)}: Redocly rejects 'nope'`,
      r.all.slice(0, 400),
    );
  }
}

/** The metadata Core does not know (title, licence, security, summaries) is what a style linter asks for. */
function recommendedRuleset(corpus) {
  section(
    "2b. Redocly's default (recommended) ruleset passes when the overlay supplies the metadata Core does not know",
  );
  for (const file of corpus.filter((f) => /complete\.(json|yaml)$/.test(f))) {
    const r = redocly("lint", file);
    check(
      r.code === 0 && !/warning/i.test(r.all.replace(/using built in recommended/i, "")),
      `${basename(file)}: no error and no warning`,
      r.all.slice(-600),
    );
  }
  check(
    corpus.some((f) => f.endsWith("complete.json")),
    "complete.json is in the corpus",
  );
  // The negative control: the same client exported with no overlay at all has placeholder metadata, no summaries and no security.
  const bare = join(work, "negative", "complete-bare.json");
  mkdirSync(dirname(bare), { recursive: true });
  mustRun(
    "node",
    [
      join(root, "dist/cli.js"),
      "export",
      join(root, "scripts/interop/clients/complete.mjs"),
      "-o",
      bare,
    ],
    { cwd: root },
  );
  const r = redocly("lint", bare);
  check(
    r.code !== 0 && /operation-summary/.test(r.all) && /security-defined/.test(r.all),
    "the same client with no overlay fails the recommended ruleset on operation-summary and security-defined",
    r.all.slice(-600),
  );
}

function loaders(corpus) {
  section("3. A strict YAML 1.2 loader, a YAML 1.1 loader and the JSON twin give the same data");
  const pairs = [];
  for (const yamlFile of corpus.filter((f) => /\.ya?ml$/.test(f))) {
    const twin = yamlFile.replace(/\.ya?ml$/, ".json");
    if (!existsSync(twin)) {
      fail(`${yamlFile} has no JSON twin`);
      continue;
    }
    pairs.push(yamlFile, twin);
    // the strict loader Apixa itself uses (YAML 1.2 core schema), against the JSON twin, nothing coerced
    try {
      deepStrictEqual(
        YAML.parse(readFileSync(yamlFile, "utf8"), {
          version: "1.2",
          schema: "core",
          uniqueKeys: true,
        }),
        JSON.parse(readFileSync(twin, "utf8")),
      );
      ok(`${basename(yamlFile)}: the YAML 1.2 loader of Apixa equals the JSON twin`);
    } catch (error) {
      fail(
        `${basename(yamlFile)}: the YAML 1.2 loader of Apixa differs from the JSON twin: ${String(error.message).split("\n")[0]}`,
      );
    }
  }
  const python3 = run(bin("python"), [join(root, "scripts/interop/check.py"), "loaders", ...pairs]);
  for (const line of python3.out.trim().split("\n"))
    (line.startsWith("ok") ? ok : fail)(line.replace(/^(ok|FAIL)\s+/, ""));
  if (python3.code !== 0 && python3.err) fail(`check.py: ${python3.err.trim()}`);
}

/** Vendor extension locations the specification allows (EXT-1), found in a rich document. */
function injectExtensions(doc) {
  const copy = structuredClone(doc);
  const set = [];
  // locations are key paths, not JSON pointers: a path such as "/users" is one key
  const put = (target, keys) => {
    if (target && typeof target === "object") {
      target["x-acme-gateway"] = { route: keys.join("/"), weight: 3 };
      set.push(keys);
    }
  };
  put(copy, []);
  put(copy.info, ["info"]);
  put(copy.servers?.[0], ["servers", 0]);
  put(copy.tags?.[0], ["tags", 0]);
  const [path, item] = Object.entries(copy.paths)[0];
  put(item, ["paths", path]);
  const [method, operation] = Object.entries(item).find(
    ([, v]) => v && typeof v === "object" && v.responses,
  );
  put(operation, ["paths", path, method]);
  const [status, response] = Object.entries(operation.responses)[0];
  put(response, ["paths", path, method, "responses", status]);
  const [name, schema] = Object.entries(copy.components?.schemas ?? {})[0] ?? [];
  put(schema, ["components", "schemas", name]);
  return { doc: copy, pointers: set };
}
const at = (doc, keys) => keys.reduce((v, k) => v?.[k], doc);

async function apixaVerdict(file) {
  const node = await import(pathToFileURL(join(root, "packages/contract/dist/node.js")));
  let text = "";
  const io = { ...node.nodeIo(), out: (t) => (text += t), err: (t) => (text += t) };
  const code = await node.runCli(["validate", file], io);
  return { code, text };
}

async function extensions() {
  section("4. A vendor extension survives a round trip through another tool");
  const source = readData(join(root, "docs/contracts/examples/advanced.apixa.json"));
  const { doc, pointers } = injectExtensions(source);
  check(pointers.length >= 6, `the extension is injected at ${pointers.length} locations`);
  const file = write("extensions/advanced-ext.json", doc);
  acceptsEverywhere("a document with vendor extensions", file);
  const tsc = join(root, "packages/contract/node_modules/.bin/openapi-typescript");
  if (existsSync(tsc)) {
    const t = run(tsc, [file, "-o", join(work, "extensions/types.d.ts")]);
    check(t.code === 0, "openapi-typescript accepts a document with vendor extensions", t.all);
  } else fail("openapi-typescript is not installed in packages/contract");

  const bundled = join(work, "extensions/bundled.json");
  const b = redocly("bundle", file, "--output", bundled, "--ext", "json");
  check(b.code === 0 && existsSync(bundled), "Redocly bundle rewrites the document", b.all);
  if (existsSync(bundled)) {
    const after = JSON.parse(readFileSync(bundled, "utf8"));
    const lost = pointers.filter(
      (p) =>
        JSON.stringify(at(after, p)?.["x-acme-gateway"]) !==
        JSON.stringify(at(doc, p)["x-acme-gateway"]),
    );
    check(
      lost.length === 0,
      "every extension is in the Redocly output with its value",
      `lost: ${lost.map((k) => `/${k.join("/")}`).join(", ")}`,
    );
  }
  const rt = run(bin("python"), [
    "-c",
    `import json,sys\nfrom ruamel.yaml import YAML\ny=YAML(typ="rt")\nd=json.load(open(sys.argv[1]))\nimport io\ns=io.StringIO();y.dump(d,s)\nsys.exit(0 if json.loads(json.dumps(YAML(typ="safe").load(s.getvalue())))==d else 1)`,
    file,
  ]);
  check(rt.code === 0, "ruamel.yaml dumps and reloads the extensions unchanged", rt.all);

  // Apixa itself (EXT-1, EXT-3, EXT-6): the reader accepts them and the generator makes the same client without them.
  const verdict = await apixaVerdict(file);
  check(
    verdict.code === 0,
    "Apixa's reader accepts the document with vendor extensions",
    verdict.text.slice(0, 300),
  );
  await sameClient(source, doc, "vendor extensions", "contractExtensions", "x-acme-gateway");
}

/** Generates a client from `file` through Apixa's own command and returns its files. */
async function generateFiles(data, name, label) {
  const node = await import(pathToFileURL(join(root, "packages/contract/dist/node.js")));
  const file = write(`generate/${label}.json`, data);
  const out = join(work, "generate", `${label}-out`);
  let text = "";
  const io = { ...node.nodeIo(), out: (t) => (text += t), err: (t) => (text += t) };
  const code = await node.runCli(["generate", file, "--out", out, "--name", name], io);
  return { code, text, files: code === 0 ? readFilesDeep(out) : new Map() };
}
function readFilesDeep(dir) {
  const files = new Map();
  for (const f of readdirDeep(dir)) files.set(relative(dir, f), readFileSync(f, "utf8"));
  return files;
}

/**
 * The generated client from a contract with extensions (or dialect identifiers) equals the client from the same
 * contract without them, file by file; only the api module's sidecar differs and it carries what was set aside.
 */
async function sameClient(plain, decorated, label, sidecarName, mustCarry) {
  const a = await generateFiles(plain, "contract", `${label.replace(/\W+/g, "-")}-plain`);
  const b = await generateFiles(decorated, "contract", `${label.replace(/\W+/g, "-")}-decorated`);
  check(
    a.code === 0 && b.code === 0,
    `${label}: Apixa generates a client from both contracts`,
    `${a.text}${b.text}`.slice(0, 500),
  );
  if (a.code !== 0 || b.code !== 0) return;
  const differing = [...a.files.keys()].filter((f) => a.files.get(f) !== b.files.get(f));
  check(
    [...a.files.keys()].sort().join() === [...b.files.keys()].sort().join() &&
      differing.every((f) => f.endsWith(".api.ts")),
    `${label}: the types and the validators are identical; only the api module differs`,
    differing.join(", "),
  );
  const api = b.files.get("contract.api.ts") ?? "";
  check(api.includes(sidecarName), `${label}: the api module carries them in ${sidecarName}`);
  check(api.includes(mustCarry), `${label}: ${mustCarry} is in the sidecar`);
  check(
    !(a.files.get("contract.api.ts") ?? "").includes(sidecarName),
    `${label}: a contract without them has no such sidecar`,
  );
}

async function dialects() {
  section("5. Both dialect identifiers are accepted by the tools that must read them");
  const base = readData(join(root, "docs/contracts/examples/minimal.apixa.json"));
  const ids = {
    oas: "https://spec.openapis.org/oas/3.1/dialect/base",
    json: "https://json-schema.org/draft/2020-12/schema",
  };
  const variants = [];
  for (const [name, id] of Object.entries(ids)) {
    const root_ = structuredClone(base);
    root_.jsonSchemaDialect = id;
    variants.push([
      `jsonSchemaDialect ${name}`,
      write(`dialects/dialect-${name}.json`, root_),
      "jsonSchemaDialect",
    ]);
    const schema = structuredClone(base);
    Object.values(schema.components.schemas)[0].$schema = id;
    variants.push([
      `$schema ${name}`,
      write(`dialects/schema-${name}.json`, schema),
      `schema-${name}`,
    ]);
  }
  const tsc = join(root, "packages/contract/node_modules/.bin/openapi-typescript");
  for (const [label, file, kind] of variants) {
    acceptsEverywhere(label, file);
    const t = run(tsc, [file, "-o", join(work, `dialects/${basename(file)}.d.ts`)]);
    check(t.code === 0, `${label}: openapi-typescript accepts`, t.all);
    // Apixa itself (SCH-1, SCH-22, SCH-23): either identifier is accepted and the generator sets it aside.
    const verdict = await apixaVerdict(file);
    check(verdict.code === 0, `${label}: Apixa's reader accepts`, verdict.text.slice(0, 300));
    await sameClient(
      base,
      readData(file),
      label,
      "contractDialects",
      kind === "jsonSchemaDialect" ? '"pointer":""' : "/components/schemas/",
    );
  }
  // near misses are still refused (SCH-2)
  for (const [label, id] of [
    ["draft-07", "https://json-schema.org/draft-07/schema"],
    ["http", "http://json-schema.org/draft/2020-12/schema"],
    ["trailing #", "https://json-schema.org/draft/2020-12/schema#"],
  ]) {
    const bad = structuredClone(base);
    bad.jsonSchemaDialect = id;
    const verdict = await apixaVerdict(write(`dialects/bad.json`, bad));
    check(
      verdict.code !== 0 && /APX080/.test(verdict.text),
      `a ${label} dialect is refused with APX080`,
      verdict.text.slice(0, 200),
    );
  }
}

// ---- generators (Q-12): Python client, PHP client and PHP Laravel server ---------------------------------------------------
async function generators(corpus) {
  section(
    `6. Python and PHP/Laravel generators (OpenAPI Generator ${PINS.generator}) run on Apixa documents`,
  );
  const node = await import(pathToFileURL(join(root, "packages/contract/dist/node.js")));
  const path = `${join(work, "node_modules/.bin")}:${process.env.PATH}`;
  const logs = [];
  const io = {
    ...node.nodeIo(),
    out: () => {},
    err: (t) => logs.push(t),
    // The generator's own output is captured so that its warnings can be read, not just its exit code.
    exec: async (command, args) => {
      const result = run(command, args, { cwd: work, env: { ...process.env, PATH: path } });
      logs.push(result.all);
      return { code: result.code ?? 1 };
    },
  };
  // `ranges.json` uses status ranges (`2XX`, `4XX`); OpenAPI Generator 7.28.0 `php-laravel` writes them into PHP
  // identifiers and the file does not parse. That is a limit of the generator, pinned here as an EXPECTED failure.
  const documents = [
    { document: corpus.find((f) => f.endsWith("users.json")) },
    { document: join(root, "docs/contracts/examples/store.apixa.json") },
    { document: corpus.find((f) => f.endsWith("ranges.json")), laravelFails: true },
  ];
  // Lines the generator prints for every OpenAPI 3.1 document, and a note about anonymous inline schemas in the
  // Python generator. Any other warning or error fails the gate.
  const known = [
    /OpenAPI 3\.1 support is still in beta/,
    /ModelUtils - Failed to get the schema name: null/,
  ];
  for (const { document, laravelFails } of documents) {
    const data = readData(document);
    const operationIds = Object.values(data.paths)
      .flatMap((item) => Object.values(item))
      .map((op) => op?.operationId)
      .filter(Boolean);
    const normalize = (s) => s.replace(/[^a-z0-9]/gi, "").toLowerCase();
    for (const generator of ["python", "php", "php-laravel"]) {
      const label = `${basename(document)} -> ${generator}`;
      const out = join(work, "generated", basename(document, ".json"), generator);
      logs.length = 0;
      const code = await node.runCli(
        ["external", generator, document, "--out", out, "--generator-version", PINS.generator],
        io,
      );
      check(code === 0, `${label}: the external command exits 0`, logs.join("").slice(-600));
      const warnings = logs
        .join("\n")
        .split("\n")
        .filter((l) => /\[main\] (WARN|ERROR)/.test(l) && !known.some((k) => k.test(l)));
      check(
        warnings.length === 0,
        `${label}: the generator logs no warning or error`,
        warnings.join("\n"),
      );
      const sources = readdirDeep(out).filter((f) => /\.(py|php)$/.test(f));
      check(sources.length > 0, `${label}: sources were written (${sources.length})`);
      const text = normalize(sources.map((f) => readFileSync(f, "utf8")).join("\n"));
      const missing = operationIds.filter((id) => !text.includes(normalize(id)));
      check(
        operationIds.length > 0 && missing.length === 0,
        `${label}: every operationId (${operationIds.length}) is in the generated code`,
        `missing: ${missing.join(", ")}`,
      );
      if (generator === "python") {
        const c = run(bin("python"), ["-m", "compileall", "-q", out]);
        check(c.code === 0, `${label}: the Python compiles`, c.all);
        const i = run(
          bin("python"),
          [
            "-c",
            "import openapi_client, sys; print(len([n for n in dir(openapi_client) if n.endswith('Api') and n != 'ApiClient']))",
          ],
          { cwd: out },
        );
        check(
          i.code === 0 && Number(i.out) > 0,
          `${label}: the Python package imports with its pinned requirements`,
          i.all,
        );
      } else {
        const bad = sources
          .filter((f) => f.endsWith(".php"))
          .filter((f) => run("php", ["-l", f]).code !== 0);
        if (laravelFails && generator === "php-laravel") {
          if (bad.length === 0)
            fail(
              `${label}: php-laravel now handles status ranges. Turn this pin into an enforcing check`,
            );
          else
            ok(
              `EXPECTED (generator limit): ${label}: php -l rejects ${bad.length} file(s) written from a status range`,
            );
        } else
          check(
            bad.length === 0,
            `${label}: every PHP file passes php -l`,
            bad.map((f) => relative(work, f)).join("\n"),
          );
      }
    }
  }
}
// ---- backends (v3.7.0): `apixa generate -b express|fastapi`, the public command, on exported documents -------------------
async function backends(corpus) {
  section(
    `7. apixa generate -b express and -b fastapi (OpenAPI Generator ${PINS.generator}, beta) run on Apixa documents`,
  );
  const node = await import(pathToFileURL(join(root, "packages/contract/dist/node.js")));
  check(
    node.DEFAULT_GENERATOR_VERSION === PINS.generator,
    `the command's default pin (${node.DEFAULT_GENERATOR_VERSION}) is the pin this gate runs (${PINS.generator})`,
  );
  const path = `${join(work, "node_modules/.bin")}:${process.env.PATH}`;
  const logs = [];
  const io = {
    ...node.nodeIo(),
    out: () => {},
    err: (t) => logs.push(t),
    exec: async (command, args) => {
      const result = run(command, args, { cwd: work, env: { ...process.env, PATH: path } });
      logs.push(result.all);
      return { code: result.code ?? 1 };
    },
  };
  // `ranges.json` uses status ranges, which python-fastapi and php-laravel 7.28.0 cannot read: the command gives those
  // two the first status of each range, and the code must then compile.
  const documents = [
    { document: corpus.find((f) => f.endsWith("users.json")) },
    { document: join(root, "docs/contracts/examples/store.apixa.json") },
    { document: corpus.find((f) => f.endsWith("ranges.json")), ranges: true },
  ];
  // The Python generators also note that a map of undefined type becomes `typing.Any`; informational, allowed.
  const known = [
    /OpenAPI 3\.1 support is still in beta/,
    /ModelUtils - Failed to get the schema name: null/,
    /AbstractPythonCodegen - Codegen property is null \(e\.g\. map\/dict of undefined type\)\. Default to typing\.Any\./,
  ];
  for (const { document, ranges } of documents) {
    const data = readData(document);
    const operationIds = Object.values(data.paths)
      .flatMap((item) => Object.values(item))
      .map((op) => op?.operationId)
      .filter(Boolean);
    const normalize = (s) => s.replace(/[^a-z0-9]/gi, "").toLowerCase();
    for (const backend of ranges ? ["express", "fastapi", "laravel"] : ["express", "fastapi"]) {
      const generator = node.BACKENDS[backend].generator;
      const label = `${basename(document)} -> -b ${backend}`;
      const dir = join(work, "backends", basename(document, ".json"));
      logs.length = 0;
      const code = await node.runGenerateCommand(
        [
          document,
          "-o",
          dir,
          "--name",
          "contract",
          "-b",
          backend,
          "--generator-version",
          PINS.generator,
        ],
        io,
      );
      check(code === 0, `${label}: apixa generate exits 0`, logs.join("").slice(-600));
      if (node.BACKENDS[backend].beta)
        check(
          logs.join("").includes(`${backend}: OpenAPI Generator marks ${generator} as beta`),
          `${label}: the beta notice is printed`,
        );
      if (ranges && backend !== "express")
        check(
          logs.join("").includes("each status range as its first status"),
          `${label}: the command says that ranges are narrowed for this backend`,
        );
      const openapi = readFileSync(join(dir, "contract.openapi.json"), "utf8");
      check(!openapi.includes('"x-apixa"'), `${label}: the tool read a document without x-apixa`);
      const warnings = logs
        .join("\n")
        .split("\n")
        .filter((l) => /\[main\] (WARN|ERROR)/.test(l) && !known.some((k) => k.test(l)));
      check(
        warnings.length === 0,
        `${label}: the generator logs no warning or error`,
        warnings.join("\n"),
      );
      const out = join(dir, backend);
      const extension = { express: /\.js$/, fastapi: /\.py$/, laravel: /\.php$/ }[backend];
      const sources = existsSync(out) ? readdirDeep(out).filter((f) => extension.test(f)) : [];
      check(sources.length > 0, `${label}: sources were written (${sources.length})`);
      const text = normalize(sources.map((f) => readFileSync(f, "utf8")).join("\n"));
      const missing = operationIds.filter((id) => !text.includes(normalize(id)));
      check(
        operationIds.length > 0 && missing.length === 0,
        `${label}: every operationId (${operationIds.length}) is in the generated code`,
        `missing: ${missing.join(", ")}`,
      );
      if (backend === "express") {
        const bad = sources.filter((f) => run(process.execPath, ["--check", f]).code !== 0);
        check(
          bad.length === 0,
          `${label}: every JavaScript file passes node --check`,
          bad.map((f) => relative(work, f)).join("\n"),
        );
      } else if (backend === "laravel") {
        const bad = sources.filter((f) => run("php", ["-l", f]).code !== 0);
        check(
          bad.length === 0,
          `${label}: every PHP file passes php -l`,
          bad.map((f) => relative(work, f)).join("\n"),
        );
      } else {
        const c = run(bin("python"), ["-m", "compileall", "-q", out]);
        check(c.code === 0, `${label}: the Python compiles`, c.all);
      }
    }
  }
}

// ---- runtime: the generated servers run, and one Apixa client talks to them ------------------------------------------------
async function runtimes(corpus) {
  section("8. The generated Express and FastAPI servers run and serve one Apixa client");
  const node = await import(pathToFileURL(join(root, "packages/contract/dist/node.js")));
  const path = `${join(work, "node_modules/.bin")}:${process.env.PATH}`;
  const io = {
    ...node.nodeIo(),
    out: () => {},
    err: () => {},
    exec: async (command, args) => ({
      code: run(command, args, { cwd: work, env: { ...process.env, PATH: path } }).code ?? 1,
    }),
  };
  const kit = join(root, "scripts/interop/backends");
  const dir = join(work, "runtime");
  const contract = corpus.find((f) => f.endsWith("shop.json"));
  /** A generated file with one replacement. A generator that no longer writes `from` fails here, and the edit is removed. */
  const edit = (file, from, to) => {
    const text = readFileSync(file, "utf8");
    if (!text.includes(from)) throw new Error(`${file} has no ${from}: the edit is not needed now`);
    writeFileSync(file, text.replace(from, to));
  };
  const servers = {
    express: (out) => {
      mustRun(
        "npm",
        ["pkg", "set", `dependencies.express-openapi-validator=${PINS.expressValidator}`],
        {
          cwd: out,
        },
      );
      mustRun("npm", ["install", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], {
        cwd: out,
      });
      edit(
        join(out, "controllers/Controller.js"),
        "schema.requestBody !== null",
        "schema.requestBody",
      );
      edit(join(out, "config.js"), "8080", "8471");
      cpSync(join(kit, "express-service.js"), join(out, "services/DefaultService.js"));
      return [process.execPath, ["index.js"], out, 8471];
    },
    fastapi: (out) => {
      const own = join(dir, "venv/bin/python");
      mustRun(python, ["-m", "venv", join(dir, "venv")]);
      mustRun(own, [
        "-m",
        "pip",
        "install",
        "-q",
        "--disable-pip-version-check",
        "-r",
        join(out, "requirements.txt"),
      ]);
      cpSync(join(kit, "fastapi_impl.py"), join(out, "src/openapi_server/impl/users.py"));
      const args = [
        "-m",
        "uvicorn",
        "openapi_server.main:app",
        "--port",
        "8472",
        "--loop",
        "asyncio",
      ];
      return [own, args, join(out, "src"), 8472];
    },
  };
  for (const [backend, prepare] of Object.entries(servers)) {
    const code = await node.runGenerateCommand([contract, "-o", dir, "-b", backend], io);
    check(code === 0, `shop -> -b ${backend}: apixa generate exits 0`);
    if (code !== 0) continue;
    const [command, args, cwd, port] = prepare(join(dir, backend));
    const server = spawn(command, args, { cwd, stdio: "ignore" });
    try {
      const result = run(process.execPath, [join(kit, "check.mjs")], {
        cwd: root,
        env: { ...process.env, SHOP_URL: `http://127.0.0.1:${port}` },
      });
      check(
        result.code === 0,
        `shop -> -b ${backend}: the running server serves the client and refuses invalid input`,
        result.all.slice(0, 900),
      );
    } finally {
      server.kill();
    }
  }
}
function readdirDeep(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? readdirDeep(join(dir, e.name)) : [join(dir, e.name)],
  );
}

// ---- main -------------------------------------------------------------------------------------------------------------------
try {
  for (const required of ["dist/cli.js", "packages/contract/dist/node.js"])
    if (!existsSync(join(root, required)))
      throw new Error(`${required} is missing: run \`pnpm build\` first`);
  YAML = await import("yaml");
  setup();
  section("Corpus");
  const groups = {
    examples: files("docs/contracts/examples", /\.apixa\.(yaml|json)$/),
    fixtures: [
      ...files("tests/contract-spike/fixtures", /\.apixa\.(yaml|json)$/),
      ...files("tests/contract/fixtures", /\.apixa\.(yaml|json)$/),
    ],
    roundtrip: files("tests/contract/roundtrip", /\.contract\.json$/),
    exported: exportCorpus(),
  };
  for (const [name, found] of Object.entries(groups)) {
    check(
      found.length >= MINIMUM[name],
      `${name}: ${found.length} documents (at least ${MINIMUM[name]})`,
    );
    for (const f of found)
      log(
        `         ${relative(root, f).startsWith("..") ? `exported/${basename(f)}` : relative(root, f)}`,
      );
  }
  const corpus = Object.values(groups).flat();
  interoperability(corpus);
  recommendedRuleset(corpus);
  loaders(corpus.filter((f) => !f.includes("roundtrip")));
  await extensions();
  await dialects();
  if (skipGenerators)
    log("\n== 6. Generators SKIPPED (--skip-generators): this run is not the gate");
  else {
    await generators(groups.exported);
    await backends(groups.exported);
    await runtimes(groups.exported);
  }
} catch (error) {
  fail(`the run stopped: ${error.stack ?? error}`);
} finally {
  if (!hadPin) rmSync(strayPin, { force: true });
  if (process.env.INTEROP_KEEP) log(`\nworking directory kept: ${work}`);
  else rmSync(work, { recursive: true, force: true });
}

log(
  `\n${checks} checks, ${failures.length} failed${skipGenerators ? " (generators skipped: not the gate)" : ""}`,
);
if (failures.length > 0) {
  log("\nFailed:");
  for (const f of failures) log(`- ${f.split("\n")[0]}`);
  process.exit(1);
}
log(
  "interoperability gate G-4: every check passed (the EXPECTED lines are pinned limits of third-party generators: php-laravel and python-fastapi with status ranges)",
);
