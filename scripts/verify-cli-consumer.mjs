// Packed-consumer verification for the `apixa` command: `export`, `validate` and `generate` (with `-b`).
//
// The package is packed exactly as npm would publish it and installed into a clean project that also installs Zod. A real
// `api.ts` (TypeScript, loaded by Node's own type stripping) is exported by the real bin. This is the only check that
// proves the bin and the project's `apixa` share one copy of Core: under Vitest every module resolves to source, so a
// fake loader passes even when the packed bin would register clients in a different copy than the one `api.ts` imports.
// Nothing is published. The temporary project is removed at the end.
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const temporary = mkdtempSync(join(tmpdir(), "apixa-cli-"));
const packs = join(temporary, "packs");
mkdirSync(packs);

function run(command, args, cwd) {
  console.log(`\n$ ${command} ${args.join(" ")}`);
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
}
/** Runs the installed bin and returns its exit code and streams. Never throws on a non-zero exit. */
function apixa(cwd, args, env = process.env) {
  const result = spawnSync(join(cwd, "node_modules/.bin/apixa"), args, {
    cwd,
    encoding: "utf8",
    env,
  });
  console.log(`\n$ apixa ${args.join(" ")}  -> exit ${result.status}`);
  return { code: result.status, out: result.stdout, err: result.stderr };
}

const API = `import { defineApi } from "apixa";
import { z } from "zod";

const User = z.object({ id: z.string().max(40), name: z.string().max(80) });
const NotFound = z.object({ missing: z.string().max(80) });

export default defineApi({
  baseURL: "https://api.example.com/v1",
  resources: {
    users: {
      path: "/users",
      schema: { response: User, error: { 404: NotFound } },
      operations: { getAll: true, getById: true },
    },
  },
});
`;

try {
  const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
  run("pnpm", ["--dir", root, "pack", "--pack-destination", packs], root);
  const tarball = join(packs, `apixa-${version}.tgz`);
  assert.ok(existsSync(tarball), `missing tarball ${tarball}`);

  const manifest = JSON.parse(run("tar", ["-xOzf", tarball, "package/package.json"], root));
  assert.deepEqual(manifest.bin, { apixa: "./dist/cli.js" }, "the package declares the apixa bin");
  assert.equal(manifest.peerDependenciesMeta?.yaml?.optional, true, "yaml is an optional peer");
  assert.ok(!("yaml" in (manifest.dependencies ?? {})), "yaml is never a dependency");
  const cli = run("tar", ["-xOzf", tarball, "package/dist/cli.js"], root);
  assert.ok(cli.startsWith("#!/usr/bin/env node\n"), "the bin keeps its shebang");
  for (const peer of ["ajv", "esbuild", "openapi-typescript", "typescript"]) {
    assert.ok(
      !new RegExp(`from\\s*["']${peer}`).test(cli) && !cli.includes(`import("${peer}`),
      `the bin does not load ${peer}`,
    );
  }

  const project = join(temporary, "project");
  mkdirSync(project);
  writeFileSync(join(project, "package.json"), '{"private":true,"type":"module"}');
  run(
    "npm",
    ["install", "--ignore-scripts", "--no-audit", "--no-fund", tarball, "zod@^4"],
    project,
  );
  for (const absent of ["yaml", "ajv", "esbuild", "openapi-typescript", "@apixa"]) {
    assert.ok(
      !existsSync(join(project, "node_modules", absent)),
      `${absent} must not be installed yet`,
    );
  }
  assert.ok(existsSync(join(project, "node_modules/.bin/apixa")), "npm links the apixa bin");
  writeFileSync(join(project, "api.ts"), API);

  // ---- 1. The default: openapi.json next to the input ----------------------------------------------------------
  const first = apixa(project, ["export", "api.ts"]);
  assert.equal(first.code, 0, first.err);
  assert.match(first.out, /exported openapi\.json/);
  const document = JSON.parse(readFileSync(join(project, "openapi.json"), "utf8"));
  assert.equal(document.openapi, "3.1.0");
  assert.ok(document.paths["/users"]?.get, "GET /users is exported");
  assert.ok(document.paths["/users/{id}"]?.get, "GET /users/{id} is exported");
  assert.ok(
    JSON.stringify(document).includes("missing"),
    "the 404 error schema reached the document (one Core copy)",
  );

  // ---- 2. -o <path> and -o - ------------------------------------------------------------------------------------
  const elsewhere = apixa(project, ["export", "api.ts", "-o", "out/contract.json"]);
  assert.equal(elsewhere.code, 0, elsewhere.err);
  assert.deepEqual(JSON.parse(readFileSync(join(project, "out/contract.json"), "utf8")), document);
  const piped = apixa(project, ["export", "api.ts", "-o", "-"]);
  assert.equal(piped.code, 0, piped.err);
  assert.deepEqual(JSON.parse(piped.out), document, "stdout is the document and nothing else");

  // ---- 3. Wrong command lines exit 2, a file that is no client exits 2, nothing is guessed -----------------------
  assert.equal(apixa(project, ["export"]).code, 2);
  assert.equal(apixa(project, ["export", "api.ts", "--nope"]).code, 2);
  assert.equal(apixa(project, ["export", "api.ts", "--export", "missing"]).code, 2);
  assert.equal(apixa(project, ["export", "api.ts", "-o", "out/contract.txt"]).code, 2);
  assert.equal(apixa(project, ["bogus"]).code, 2);
  assert.equal(apixa(project, ["--help"]).code, 0);
  writeFileSync(join(project, "plain.ts"), "export default { not: 'a client' };\n");
  const plain = apixa(project, ["export", "plain.ts"]);
  assert.equal(plain.code, 1, "a plain object is not a client built by this copy of apixa");
  assert.match(plain.err, /not a client built by this copy of apixa/);
  writeFileSync(
    join(project, "bad-import.ts"),
    'import { x } from "./missing";\nexport default x;\n',
  );
  const missing = apixa(project, ["export", "bad-import.ts"]);
  assert.equal(missing.code, 1);
  assert.match(missing.err, /\.ts extension/, "the extensionless import hint is shown");

  // ---- 4. YAML needs the optional package, and says so -----------------------------------------------------------
  const noYaml = apixa(project, ["export", "api.ts", "--format", "yaml"]);
  assert.equal(noYaml.code, 1);
  assert.match(noYaml.err, /optional package "yaml"/);
  assert.ok(!existsSync(join(project, "openapi.yaml")), "nothing is written without yaml");
  run(
    "npm",
    ["install", "--no-save", "--ignore-scripts", "--no-audit", "--no-fund", "yaml@^2.5"],
    project,
  );
  const withYaml = apixa(project, ["export", "api.ts", "--format", "yaml"]);
  assert.equal(withYaml.code, 0, withYaml.err);
  assert.match(readFileSync(join(project, "openapi.yaml"), "utf8"), /^openapi: 3\.1\.0/m);

  console.log("\napixa export: packed bin verified");

  // ---- 5. apixa validate, with no generator peer installed (v3.7.0) -------------------------------------------------
  // The exported document is the contract: export -> validate -> generate is the two-way round trip from the tarball.
  writeFileSync(
    join(project, "store.json"),
    readFileSync(join(root, "tests/contract-spike/fixtures/store.apixa.json")),
  );
  const valid = apixa(project, ["validate", "openapi.json", "store.json", "openapi.yaml"]);
  assert.equal(valid.code, 0, valid.err);
  for (const file of ["openapi.json", "store.json", "openapi.yaml"])
    assert.match(valid.out, new RegExp(`${file.replace(".", "\\.")}: valid`));
  writeFileSync(join(project, "bad.json"), JSON.stringify({ openapi: "3.2.0" }));
  assert.equal(apixa(project, ["validate", "bad.json"]).code, 1, "a rejected contract exits 1");
  // What used to be a crash or an error of a generator tool is a diagnostic of `validate`.
  const store = JSON.parse(readFileSync(join(project, "store.json"), "utf8"));
  for (const [code, edit] of [
    ["APX004", (doc) => delete Object.values(doc.paths)[0].get.responses],
    ["APX085", (doc) => (doc.components.schemas.Untyped = { minimum: 1 })],
    ["APX071", (doc) => (Object.values(doc["x-apixa"].resources)[0].idKey = "__proto__")],
  ]) {
    const doc = structuredClone(store);
    edit(doc);
    writeFileSync(join(project, "bad.json"), JSON.stringify(doc));
    const refused = apixa(project, ["validate", "bad.json"]);
    assert.equal(refused.code, 1);
    assert.match(refused.out + refused.err, new RegExp(code));
  }
  assert.equal(apixa(project, ["validate"]).code, 2, "no file is a usage error");
  assert.equal(apixa(project, ["validate", "--help"]).code, 0);

  // ---- 6. apixa generate names a missing optional peer and writes nothing ------------------------------------------
  for (const absent of ["ajv", "esbuild", "openapi-typescript"])
    assert.ok(!existsSync(join(project, "node_modules", absent)), `${absent} is not installed yet`);
  const noPeers = apixa(project, ["generate", "store.json"]);
  assert.equal(noPeers.code, 1, noPeers.err);
  assert.match(noPeers.err, /optional peer "(ajv|ajv-formats|esbuild|openapi-typescript)"/);
  assert.match(noPeers.err, /npm install -D ajv ajv-formats esbuild openapi-typescript typescript/);
  assert.ok(!existsSync(join(project, "generated")), "nothing is written without the peers");
  assert.equal(apixa(project, ["generate", "store.json", "-b", "django"]).code, 2);
  assert.equal(apixa(project, ["generate", "store.json", "-b", "rails"]).code, 2);
  assert.equal(apixa(project, ["export", "api.ts"]).code, 0, "export still runs without the peers");

  // ---- 7. With the peers: the client imports `apixa` alone and type-checks --------------------------------------------
  run(
    "npm",
    [
      "install",
      "--no-save",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "ajv@8.20.0",
      "ajv-formats@3.0.1",
      "esbuild@0.25.12",
      "openapi-typescript@7.13.0",
      "typescript@5.9.3",
    ],
    project,
  );
  const generated = apixa(project, ["generate", "store.json"]);
  assert.equal(generated.code, 0, generated.err);
  const out = join(project, "generated");
  const files = readdirSync(out).sort();
  assert.deepEqual(files, [
    "standard-schema-adapter.ts",
    "store.api.ts",
    "store.openapi.json",
    "store.types.ts",
    "validators.d.mts",
    "validators.mjs",
  ]);
  for (const file of files)
    assert.ok(
      !readFileSync(join(out, file), "utf8").includes("@apixa/"),
      `${file} names no private package`,
    );
  assert.ok(
    !readFileSync(join(out, "store.openapi.json"), "utf8").includes('"x-apixa"'),
    "the OpenAPI file for other tools has no x-apixa",
  );
  const roundTrip = apixa(project, [
    "generate",
    "openapi.json",
    "-o",
    "src/client",
    "--name",
    "users",
  ]);
  assert.equal(roundTrip.code, 0, roundTrip.err);
  writeFileSync(
    join(project, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "Bundler",
        strict: true,
        noEmit: true,
        skipLibCheck: false,
        types: [],
      },
      files: ["generated/store.api.ts", "src/client/users.api.ts"],
    }),
  );
  run(process.execPath, [join(project, "node_modules/typescript/bin/tsc"), "-p", "."], project);
  console.log("generated clients type-check against the installed apixa alone");
  const doctor = apixa(project, ["doctor"]);
  assert.equal(doctor.code, 0, doctor.out + doctor.err);
  assert.match(doctor.out, /strict null checks are on/);

  // ---- 7b. G-1: every example and fixture, generated by the packed bin, on a matrix of TypeScript versions ----------
  const contracts = [
    ...["minimal", "store", "advanced"].map((n) => [n, `docs/contracts/examples/${n}.apixa.json`]),
    ["edge", "tests/contract-spike/fixtures/edge.apixa.json"],
    ["acceptance", "tests/contract/fixtures/acceptance.apixa.json"],
  ];
  for (const [name, file] of contracts) {
    const made = apixa(project, ["generate", join(root, file), "-o", `g1/${name}`, "--name", name]);
    assert.equal(made.code, 0, `${name}: ${made.err}`);
  }
  // The positive checks compile; each negative control must be an error on its own line.
  const use = `import { acceptance } from "./acceptance/acceptance.api.js";
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Account = Awaited<ReturnType<typeof acceptance.user_accounts.getById>>;
`;
  writeFileSync(
    join(project, "g1/checks.ts"),
    `${use}type Written = { accountId: number; name: string; tier: "free" | "paid"; closedAt: string | null; nickname?: string };
export const same: Equal<Account, Written> = true;
`,
  );
  const controls = [
    ["a wrong operation name", "export const a = acceptance.user_accounts.getAl();"],
    ["a lost nullability", 'export const b: Account["closedAt"] extends string ? 1 : 2 = 1;'],
    [
      "a mangled wire name",
      "export const c = acceptance.user_accounts.getAll({ query: { page_size: 5 } });",
    ],
  ];
  writeFileSync(join(project, "g1/controls.ts"), use + controls.map(([, code]) => code).join("\n"));
  const compilerOptions = JSON.parse(
    readFileSync(join(project, "tsconfig.json"), "utf8"),
  ).compilerOptions;
  const config = (file, files) =>
    writeFileSync(join(project, file), JSON.stringify({ compilerOptions, files }));
  config("tsconfig.g1.json", [
    ...contracts.map(([name]) => `g1/${name}/${name}.api.ts`),
    "g1/checks.ts",
  ]);
  config("tsconfig.controls.json", ["g1/controls.ts"]);
  for (const version of ["5.5.4", "5.9.3", "latest"]) {
    const tool = join(temporary, `typescript-${version}`);
    mkdirSync(tool);
    writeFileSync(join(tool, "package.json"), JSON.stringify({ private: true }));
    run("npm", ["install", "--no-audit", "--no-fund", `typescript@${version}`], tool);
    const installed = JSON.parse(
      readFileSync(join(tool, "node_modules/typescript/package.json"), "utf8"),
    ).version;
    const tsc = (file) =>
      spawnSync(
        process.execPath,
        [join(tool, "node_modules/typescript/bin/tsc"), "-p", file, "--pretty", "false"],
        { cwd: project, encoding: "utf8" },
      );
    const good = tsc("tsconfig.g1.json");
    assert.equal(good.status, 0, `TypeScript ${installed}:\n${good.stdout}${good.stderr}`);
    const bad = tsc("tsconfig.controls.json").stdout;
    controls.forEach(([what], index) =>
      assert.ok(
        bad.includes(`controls.ts(${use.split("\n").length + index},`),
        `TypeScript ${installed} must reject ${what}:\n${bad}`,
      ),
    );
    console.log(
      `G-1: ${contracts.length} generated clients type-check with TypeScript ${installed}`,
    );
  }

  // ---- 7c. generate beside TypeScript 7: the real cause, not "install the packages" ----------------------------------
  // npm refuses this combination (openapi-typescript needs ^5.x), so it is reached only by overriding the conflict.
  const seven = join(temporary, "typescript-7");
  mkdirSync(seven);
  writeFileSync(join(seven, "package.json"), '{"private":true,"type":"module"}');
  // An ordinary TypeScript 7 project installs apixa and validates without any override.
  run("npm", ["install", "--no-audit", "--no-fund", tarball, "typescript@7.1.2"], seven);
  writeFileSync(join(seven, "store.json"), readFileSync(join(project, "store.json")));
  assert.equal(apixa(seven, ["validate", "store.json"]).code, 0, "validate needs no TypeScript 5");
  run(
    "npm",
    [
      "install",
      "--legacy-peer-deps",
      "--no-audit",
      "--no-fund",
      "ajv@8.20.0",
      "ajv-formats@3.0.1",
      "esbuild@0.25.12",
      "openapi-typescript@7.13.0",
    ],
    seven,
  );
  const unsupported = apixa(seven, ["generate", "store.json"]);
  assert.equal(unsupported.code, 1);
  assert.match(unsupported.err, /APX203 .*needs TypeScript 5 and finds 7\.1\.2/);
  assert.doesNotMatch(unsupported.err, /APX200|npm install/);
  assert.ok(!existsSync(join(seven, "generated")), "nothing is written");
  console.log("generate beside TypeScript 7 names the cause; install and validate work there");

  // ---- 8. -b runs a pinned OpenAPI Generator (a fake one on PATH records what it was given) ----------------------------
  const fakeBin = join(temporary, "fake-bin");
  mkdirSync(fakeBin);
  const record = join(temporary, "generator-calls.jsonl");
  writeFileSync(
    join(fakeBin, "openapi-generator-cli"),
    // `#!/usr/bin/env node`: the path of the running Node may contain a space, which a `#!` line cannot hold.
    `#!/usr/bin/env node\nconst fs = require("node:fs");\nconst args = process.argv.slice(2);\n` +
      `fs.appendFileSync(${JSON.stringify(record)}, JSON.stringify(args) + "\\n");\n` +
      `const o = args.indexOf("-o");\nif (o >= 0) { fs.mkdirSync(args[o + 1], { recursive: true }); fs.writeFileSync(args[o + 1] + "/README.md", "fake"); }\n`,
  );
  chmodSync(join(fakeBin, "openapi-generator-cli"), 0o755);
  const basePath = `${dirname(process.execPath)}:/usr/bin:/bin`;
  const withGenerator = { ...process.env, PATH: `${fakeBin}:${basePath}` };
  for (const [backend, generator, beta] of [
    ["laravel", "php-laravel", false],
    ["express", "nodejs-express-server", true],
    ["fastapi", "python-fastapi", true],
  ]) {
    rmSync(record, { force: true });
    const result = apixa(
      project,
      ["generate", "store.json", "-o", "server", "-b", backend],
      withGenerator,
    );
    assert.equal(result.code, 0, result.err);
    const calls = readFileSync(record, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.deepEqual(calls, [
      ["version-manager", "set", "7.28.0"],
      ["generate", "-i", "server/store.openapi.json", "-g", generator, "-o", `server/${backend}`],
    ]);
    assert.ok(existsSync(join(project, "server", backend, "README.md")));
    assert.equal(
      result.err.includes(`OpenAPI Generator marks ${generator} as beta`),
      beta,
      `${backend}: the beta notice is printed only for a beta generator`,
    );
  }
  rmSync(record, { force: true });
  const overridden = apixa(
    project,
    ["generate", "store.json", "-o", "server", "-b", "laravel", "--generator-version", "7.29.0"],
    withGenerator,
  );
  assert.equal(overridden.code, 0, overridden.err);
  assert.deepEqual(JSON.parse(readFileSync(record, "utf8").split("\n")[0]), [
    "version-manager",
    "set",
    "7.29.0",
  ]);
  const noGenerator = apixa(project, ["generate", "store.json", "-o", "server", "-b", "laravel"], {
    ...process.env,
    PATH: basePath,
  });
  assert.equal(noGenerator.code, 1, "a missing OpenAPI Generator exits 1");
  assert.match(noGenerator.err, /npm install -g @openapitools\/openapi-generator-cli/);

  console.log("\napixa validate and apixa generate: packed bin verified");
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
