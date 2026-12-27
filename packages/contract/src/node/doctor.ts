import { readdir, readFile, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type tsModule from "typescript";
import type { ExportCliIo, ExportExitCode } from "./export-cli.js";

type Ts = typeof tsModule;
type DoctorIo = Pick<ExportCliIo, "out" | "err">;
type Level = "ok" | "info" | "warning" | "error";
interface Finding {
  readonly level: Level;
  readonly message: string;
}
interface Manifest {
  name?: string;
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

export const DOCTOR_USAGE = [
  "usage: apixa doctor [directory]",
  "",
  "Checks the project in <directory> (default: the current one). It reads files only, and runs none of them:",
  "  - strict null checks are on, because Apixa's inference is wrong without them",
  "  - the installed peers have a version this apixa supports",
  "  - no two resources use one queryKey in the React hooks",
  "  - hooks of a client that sends a token have a scope, or the provider an identity",
  '  - which clients use edition "next", the behavior a later major version makes the default',
  "",
  "options:",
  "  -h, --help                show this help",
  "",
  "exit code: 0 no error (warnings are allowed), 1 at least one error, 2 the command line is wrong",
].join("\n");

const SKIPPED = new Set(["node_modules", "dist", "build", "out", "coverage"]);
const SOURCE = /\.[cm]?[jt]sx?$/;
const HOOKS = /^(useResource|createResource|(pre)?fetchResource|ensureResource)/;

async function readManifest(directory: string): Promise<Manifest | undefined> {
  try {
    return JSON.parse(await readFile(join(directory, "package.json"), "utf8")) as Manifest;
  } catch {
    return undefined;
  }
}

/** The manifest of a package as Node would find it from `from`, whatever its `exports` hide. */
async function installed(name: string, from: string): Promise<Manifest | undefined> {
  for (let directory = resolve(from); ; directory = dirname(directory)) {
    const found = await readManifest(join(directory, "node_modules", name));
    if (found) return found;
    if (dirname(directory) === directory) return undefined;
  }
}

/** This copy of apixa: the ranges it supports are its own `peerDependencies`. */
async function ownManifest(): Promise<Manifest> {
  for (let directory = dirname(fileURLToPath(import.meta.url)); ; directory = dirname(directory)) {
    const found = await readManifest(directory);
    if (found?.name === "apixa") return found;
    if (dirname(directory) === directory) return {};
  }
}

/** The range syntax apixa's own manifest uses: `^1.2.3`, `>=1.2.3`, joined by `||`. */
export function satisfies(version: string, range: string): boolean {
  const parse = (text: string) => text.split("-")[0]!.split(".").map(Number);
  const have = parse(version);
  return range.split("||").some((part) => {
    const [, operator, minimum] = /^\s*(\^|>=)?\s*([\d.]+)\s*$/.exec(part) ?? [];
    if (!minimum) return false;
    const want = parse(minimum);
    const difference = [0, 1, 2]
      .map((i) => (have[i] ?? 0) - (want[i] ?? 0))
      .find((value) => value !== 0);
    const least = (difference ?? 0) >= 0;
    if (operator === ">=") return least;
    if (operator !== "^") return difference === undefined;
    // `^0.2.3` allows patches of 0.2 only; the first non-zero part must stay the same.
    const fixed = want[0] === 0 ? 2 : 1;
    return least && want.slice(0, fixed).every((value, i) => value === have[i]);
  });
}

async function sources(directory: string, out: string[] = []): Promise<string[]> {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || SKIPPED.has(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await sources(path, out);
    else if (SOURCE.test(entry.name) && !/\.d\.[cm]?ts$/.test(entry.name)) out.push(path);
  }
  return out;
}

/**
 * The TypeScript beside apixa itself. The checked directory is data: loading its copy would run its code.
 * TypeScript 7 has no compiler API to load, so it counts as absent.
 */
function ownTypeScript(): Ts | undefined {
  try {
    const ts = createRequire(import.meta.url)("typescript") as Partial<Ts>;
    return typeof ts.createSourceFile === "function" && ts.sys ? (ts as Ts) : undefined;
  } catch {
    return undefined;
  }
}

/** `version` is the project's own TypeScript: version 6 turned `strict` on by default. */
function checkStrict(ts: Ts, directory: string, version = ts.version): Finding[] {
  const root = ts.findConfigFile(directory, ts.sys.fileExists, "tsconfig.json");
  if (!root) return [{ level: "info", message: "strict: no tsconfig.json, nothing to check" }];
  const strictByDefault = Number(version.split(".")[0]) >= 6;
  const seen = new Set<string>();
  const loose: string[] = [];
  const broken: string[] = [];
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const read = ts.readConfigFile(file, ts.sys.readFile);
    if (read.error) return void broken.push(file);
    const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, dirname(file), {}, file);
    // A solution file (`files: []` with references) compiles nothing itself.
    if (parsed.fileNames.length > 0) {
      const { strict, strictNullChecks } = parsed.options;
      if (!(strictNullChecks ?? strict ?? strictByDefault)) loose.push(file);
    }
    for (const reference of parsed.projectReferences ?? [])
      visit(ts.resolveProjectReferencePath(reference));
  };
  visit(root);
  const names = (files: string[]) => files.map((file) => relative(directory, file)).join(", ");
  if (loose.length + broken.length === 0)
    return [{ level: "ok", message: "strict: strict null checks are on" }];
  return [
    ...broken.map((file): Finding => ({
      level: "error",
      message: `strict: ${names([file])} cannot be read`,
    })),
    ...(loose.length > 0
      ? [
          {
            level: "error" as const,
            message: `strict: strictNullChecks is off in ${names(loose)}; Apixa's inferred types are wrong without it. Set "strict": true`,
          },
        ]
      : []),
  ];
}

interface HookUse {
  readonly at: string;
  readonly resource: string;
  readonly key?: string;
  readonly scope?: string;
}

/** What the sources say about Apixa: which entries they import, and how they call hooks and clients. */
function scan(ts: Ts, files: ReadonlyMap<string, string>, directory: string) {
  const imports = new Set<string>();
  const hooks: HookUse[] = [];
  const clients: { at: string; next: boolean }[] = [];
  let token: string | undefined;
  let identity = false;
  for (const [path, text] of files) {
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
    const at = (node: tsModule.Node) =>
      `${relative(directory, path)}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`;
    const visit = (node: tsModule.Node): void => {
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      )
        imports.add(node.moduleSpecifier.text);
      if (ts.isCallExpression(node)) {
        const callee = ts.isPropertyAccessExpression(node.expression)
          ? node.expression.name.text
          : node.expression.getText(source);
        if (HOOKS.test(callee)) {
          const index = node.arguments.findIndex(ts.isObjectLiteralExpression);
          const options = node.arguments[index] as tsModule.ObjectLiteralExpression | undefined;
          const resource = node.arguments[index - 1];
          const property = (name: string) =>
            options?.properties.find((p) => p.name?.getText(source) === name);
          const queryKey = property("queryKey");
          if (options && resource && queryKey && !options.properties.some(ts.isSpreadAssignment)) {
            const value = ts.isPropertyAssignment(queryKey) ? queryKey.initializer : undefined;
            // Only a key that is written out can be compared; a variable may hold anything.
            const literal =
              value &&
              ts.isArrayLiteralExpression(value) &&
              value.elements.every((e) => ts.isStringLiteralLike(e) || ts.isNumericLiteral(e));
            hooks.push({
              at: at(node),
              resource: resource.getText(source),
              key: literal
                ? JSON.stringify(value.elements.map((e) => (e as tsModule.StringLiteral).text))
                : undefined,
              scope: property("scope")?.getText(source),
            });
          }
        }
        // `defineApi<State>()` only returns the function that takes the config.
        const curried = isDefineCall(ts, node);
        if ((/^defineApis?$/.test(callee) && node.arguments.length > 0) || curried) {
          node.arguments.forEach((argument) => {
            token ??= tokenIn(ts, argument, source) ? at(node) : undefined;
          });
          const [config] = node.arguments;
          const many = !curried && callee === "defineApis";
          for (const client of config && many ? apisOf(ts, config) : [config])
            clients.push({
              at: at(client ?? node),
              next: !!client && usesNext(ts, client, source),
            });
        }
      }
      if (
        (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
        node.tagName.getText(source) === "ApixaProvider"
      )
        identity ||= node.attributes.properties.some(
          (p) => ts.isJsxSpreadAttribute(p) || p.name?.getText(source) === "identity",
        );
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return { imports, hooks, token, identity, clients };
}

/** The configs of `defineApis({ name: config })`, as far as they are written out. */
function apisOf(ts: Ts, configs: tsModule.Expression): readonly tsModule.Expression[] {
  if (!ts.isObjectLiteralExpression(configs)) return [configs];
  return configs.properties.flatMap((p) => (ts.isPropertyAssignment(p) ? [p.initializer] : []));
}

/** Is `edition: "next"` written in this config? */
function usesNext(ts: Ts, config: tsModule.Expression, source: tsModule.SourceFile): boolean {
  while (
    ts.isAsExpression(config) ||
    ts.isSatisfiesExpression(config) ||
    ts.isParenthesizedExpression(config)
  )
    config = config.expression;
  return (
    ts.isObjectLiteralExpression(config) &&
    config.properties.some(
      (p) =>
        ts.isPropertyAssignment(p) &&
        p.name.getText(source) === "edition" &&
        /^["'`]next["'`]/.test(p.initializer.getText(source)),
    )
  );
}

function editionFinding(clients: ReturnType<typeof scan>["clients"]): Finding {
  const others = clients.filter(({ next }) => !next);
  const message =
    clients.length === 0
      ? "no defineApi() or defineApis() call was found"
      : others.length === 0
        ? `all ${clients.length} client(s) use edition "next"`
        : `${others.length} of ${clients.length} client(s) have no edition: "next" in the call (${others
            .slice(0, 3)
            .map(({ at }) => at)
            .join(", ")}); see the edition guide in the documentation before you switch`;
  return { level: "info", message: `edition: ${message}` };
}

/** `defineApi<State>()({ ... })` */
function isDefineCall(ts: Ts, node: tsModule.CallExpression): boolean {
  const inner = node.expression;
  return ts.isCallExpression(inner) && /(^|\.)defineApis?$/.test(inner.expression.getText());
}

/** Does this config send a token: an `auth` option, or an `Authorization` header anywhere in it? */
function tokenIn(ts: Ts, node: tsModule.Node, source: tsModule.SourceFile): boolean {
  if (ts.isObjectLiteralElementLike(node) && node.name) {
    const name = node.name.getText(source).replace(/["']/g, "");
    const off =
      ts.isPropertyAssignment(node) && node.initializer.kind === ts.SyntaxKind.FalseKeyword;
    if (!off && (name === "auth" || name.toLowerCase() === "authorization")) return true;
  }
  if (ts.isStringLiteralLike(node) && node.text.toLowerCase() === "authorization") return true;
  return ts.forEachChild(node, (child) => tokenIn(ts, child, source) || undefined) ?? false;
}

function checkHooks({ hooks, token, identity, clients }: ReturnType<typeof scan>): Finding[] {
  if (hooks.length === 0) return [];
  const findings: Finding[] = [];
  // Edition "next" puts the resource in every key, so equal keys do not meet.
  const keyed = clients.length > 0 && clients.every(({ next }) => next);
  const owners = new Map<string, HookUse>();
  const reported = new Set<string>();
  for (const use of hooks) {
    if (use.key === undefined || keyed) continue;
    const id = `${use.scope ?? ""}|${use.key}`;
    const owner = owners.get(id);
    if (!owner) owners.set(id, use);
    else if (owner.resource !== use.resource && !reported.has(`${id}|${use.resource}`)) {
      reported.add(`${id}|${use.resource}`);
      findings.push({
        level: "warning",
        message: `query keys: ${owner.at} (${owner.resource}) and ${use.at} (${use.resource}) both use ${use.key}, so they share one cache entry. Give each resource its own queryKey`,
      });
    }
  }
  if (findings.length === 0)
    findings.push({ level: "ok", message: "query keys: no two resources share a written-out key" });
  const unscoped = hooks.filter(({ scope }) => scope === undefined);
  if (token && !identity && unscoped.length > 0) {
    const places = unscoped.slice(0, 3).map(({ at }) => at);
    const more = unscoped.length - places.length;
    findings.push({
      level: "warning",
      message: `scope: the client at ${token} sends a token, and ${unscoped.length} hook(s) have no scope (${places.join(", ")}${more > 0 ? `, and ${more} more` : ""}). After a user change they show the previous user's data. Set identity on ApixaProvider, or a scope on each hook`,
    });
  }
  return findings;
}

async function checkPeers(
  project: Manifest,
  directory: string,
  imports: ReadonlySet<string>,
): Promise<Finding[]> {
  const declared = { ...project.dependencies, ...project.devDependencies };
  const uses = (entry: string) =>
    [...imports].some((spec) => spec === entry || spec.startsWith(`${entry}/`));
  const required = new Set([
    ...(uses("apixa/react") ? ["react", "@tanstack/react-query"] : []),
    ...(uses("apixa/validation") ? ["zod"] : []),
  ]);
  const findings: Finding[] = [];
  let checked = 0;
  for (const [name, range] of Object.entries((await ownManifest()).peerDependencies ?? {})) {
    // An optional peer the project neither declares nor needs may be a dependency of something else.
    if (!(name in declared) && !required.has(name)) continue;
    const version = (await installed(name, directory))?.version;
    checked++;
    if (version === undefined)
      findings.push({
        level: "error",
        message: `peers: ${name} is not installed; this apixa needs ${range}`,
      });
    else if (!satisfies(version, range))
      findings.push({
        level: "error",
        message: `peers: ${name} ${version} is installed; this apixa needs ${range}`,
      });
  }
  return findings.length > 0
    ? findings
    : [{ level: "ok", message: `peers: ${checked} checked, all supported` }];
}

/** `apixa doctor [directory]`: static checks of a project that uses Apixa. */
export async function runDoctorCommand(
  args: readonly string[],
  io: DoctorIo,
  loadTypeScript: () => Ts | undefined = ownTypeScript,
): Promise<ExportExitCode> {
  if (args.includes("-h") || args.includes("--help")) return (io.out(`${DOCTOR_USAGE}\n`), 0);
  const unknown = args.find((arg, i) => arg.startsWith("-") || i > 0);
  if (unknown !== undefined) {
    io.err(`unexpected argument ${unknown}\n\n${DOCTOR_USAGE}\n`);
    return 2;
  }
  const directory = resolve(args[0] ?? ".");
  const isDirectory = await stat(directory).then(
    (found) => found.isDirectory(),
    () => false,
  );
  const project = isDirectory ? await readManifest(directory) : undefined;
  if (!project) {
    io.err(`${directory}: no readable package.json; run apixa doctor in the root of a project\n`);
    return 2;
  }

  const ts = loadTypeScript();
  const findings: Finding[] = [];
  let imports: ReadonlySet<string> = new Set();
  let edition: Finding | undefined;
  if (ts) {
    const files = new Map<string, string>();
    for (const path of await sources(directory)) {
      const text = await readFile(path, "utf8");
      if (/apixa/i.test(text)) files.set(path, text);
    }
    const found = scan(ts, files, directory);
    imports = found.imports;
    edition = editionFinding(found.clients);
    findings.push(
      ...checkStrict(ts, directory, (await installed("typescript", directory))?.version),
      ...checkHooks(found),
    );
  } else
    findings.push({
      level: "info",
      message:
        "strict, query keys, scope, edition: not checked, they need typescript 5 or 6 beside apixa",
    });
  findings.push(...(await checkPeers(project, directory, imports)));
  if (edition) findings.push(edition);

  for (const { level, message } of findings) io.out(`${level.padEnd(7)} ${message}\n`);
  const count = (level: Level) => findings.filter((finding) => finding.level === level).length;
  io.out(`\n${count("error")} error(s), ${count("warning")} warning(s)\n`);
  return count("error") > 0 ? 1 : 0;
}
