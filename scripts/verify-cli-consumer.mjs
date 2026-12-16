// Packed-consumer verification for the `apixa` command (`apixa export <file>`).
//
// The package is packed exactly as npm would publish it and installed into a clean project that also installs Zod. A real
// `api.ts` (TypeScript, loaded by Node's own type stripping) is exported by the real bin. This is the only check that
// proves the bin and the project's `apixa` share one copy of Core: under Vitest every module resolves to source, so a
// fake loader passes even when the packed bin would register clients in a different copy than the one `api.ts` imports.
// Nothing is published. The temporary project is removed at the end.
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
function apixa(cwd, args) {
  const result = spawnSync(join(cwd, "node_modules/.bin/apixa"), args, { cwd, encoding: "utf8" });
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
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
