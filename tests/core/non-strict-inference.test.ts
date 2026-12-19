import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Field-test probe F-047 as a test: compiled with `strict: false` (what `next build` writes into a
 * new tsconfig), a plain list is still an array and a paginated one still a page object, called
 * directly and through `useResource` and `useResourceQuery` (as the field-test probe does). The same
 * program runs against the packed package in `verify:type-consumers` (`NON_STRICT_LISTS`); this
 * one compiles against the source through the paths of `tests/tsconfig.json`.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const PROBE = `import { defineApi } from "apixa";
import { useResource, useResourceQuery } from "apixa/react";
const api = defineApi({
  baseURL: "https://api.example.com",
  resources: {
    plain: { path: "/plain" },
    nested: { path: "/orgs/:orgId/projects" },
    paged: { path: "/paged", paginationConfig: "page" },
  },
});
type Kind<T> = NonNullable<T> extends readonly unknown[]
  ? "array"
  : NonNullable<T> extends { data: unknown }
    ? "page-object"
    : "other";
const plain = api.plain.getAll();
const nested = api.nested.getAll({ params: { orgId: "1" } });
const paged = api.paged.getAll();
export const a: Kind<Awaited<typeof plain>> = "array";
export const b: Kind<Awaited<typeof nested>> = "array";
export const c: Kind<Awaited<typeof paged>> = "page-object";

// The field-test probe reads the same list through the React hooks.
export function hooks(orgId: string) {
  const viaFacade = useResource(api.nested, {
    queryKey: ["p"],
    query: { operation: "getAll", args: [{ params: { orgId } }] },
  });
  const viaQuery = useResourceQuery(api.nested, {
    queryKey: ["p"],
    operation: "getAll",
    args: [{ params: { orgId } }],
  });
  const pagedQuery = useResourceQuery(api.paged, { queryKey: ["q"], operation: "getAll" });
  const d: Kind<typeof viaFacade.data> = "array";
  const e: Kind<typeof viaQuery.data> = "array";
  const f: Kind<typeof pagedQuery.data> = "page-object";
  return [d, e, f];
}
`;

function diagnostics(strict: boolean): string[] {
  const configPath = join(root, "tests/tsconfig.json");
  const parsed = ts.parseJsonConfigFileContent(
    ts.readConfigFile(configPath, ts.sys.readFile).config,
    ts.sys,
    dirname(configPath),
  );
  const options: ts.CompilerOptions = {
    ...parsed.options,
    strict,
    strictNullChecks: strict,
    noImplicitAny: strict,
    noEmit: true,
    skipLibCheck: true,
  };
  const file = join(root, "tests/core/__non_strict_probe.ts");
  const host = ts.createCompilerHost(options);
  const readFile = host.readFile.bind(host);
  const fileExists = host.fileExists.bind(host);
  host.fileExists = (name) => name === file || fileExists(name);
  host.readFile = (name) => (name === file ? PROBE : readFile(name));
  host.getSourceFile = ((name: string, version: ts.ScriptTarget) => {
    const text = name === file ? PROBE : readFile(name);
    return text === undefined ? undefined : ts.createSourceFile(name, text, version, true);
  }) as ts.CompilerHost["getSourceFile"];
  const program = ts.createProgram([file], options, host);
  const source = program.getSourceFile(file)!;
  return [
    ...program.getSyntacticDiagnostics(source),
    ...program.getSemanticDiagnostics(source),
  ].map((d) => ts.flattenDiagnosticMessageText(d.messageText, " "));
}

describe("list inference without strictNullChecks (F-047)", () => {
  it("infers an array for a plain list and a page object for a paginated one", () => {
    expect(diagnostics(false)).toEqual([]);
  });

  it("infers the same under strict: true", () => {
    expect(diagnostics(true)).toEqual([]);
  });
});
