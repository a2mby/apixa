import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Documentation examples stay compilable. Every ```ts / ```tsx block in the root README, the
 * Core, Mocking, and React package READMEs, and the human guides that imports from `apixa` or
 * `@apixa/*` is type-checked, as its own module, against the real source types (the paths of
 * `tests/tsconfig.json`). A `tsx` fence is compiled as TSX. A block that stops compiling after an
 * API change fails here, with the file and the diagnostic.
 *
 * Blocks without such an import are fragments and are not compiled. A block that is intentionally
 * not valid today is listed in `SKIPPED` with the reason.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const readmes = [
  "README.md",
  "packages/core/README.md",
  "packages/mocking/README.md",
  "packages/react/README.md",
];
const markdownUnder = (dir: string): string[] =>
  existsSync(join(root, dir))
    ? readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? markdownUnder(join(dir, entry.name))
          : entry.name.endsWith(".md")
            ? [join(dir, entry.name)]
            : [],
      )
    : [];

/**
 * Per-block exceptions, found by file and a unique substring of the block (never by position, so
 * inserting a block cannot silently change what is skipped). An entry that matches no block fails
 * the test.
 *  - `skip`: not compiled, with the reason;
 *  - `from`: compile only the part of the block that starts at this marker;
 *  - `prelude`: declarations the page assumes from earlier text, compiled before the block.
 */
type Override = { file: string; contains: string } & (
  { skip: string } | { from?: string; prelude?: string }
);
const OVERRIDES: Override[] = [
  {
    file: "README.md",
    contains: "controller.abort()",
    skip: "fragment: uses the `api` client built in an earlier block",
  },
  {
    file: "docs/guides/features/pagination.md",
    contains: 'nextPageInput("page", page, input)',
    prelude: `import { defineApi } from "apixa";
const api = defineApi({
  baseURL: "https://api.example.com",
  resources: {
    products: {
      path: "/products",
      paginationConfig: "page",
      mock: [{ id: "1", name: "Pen", category: "books" }],
    },
  },
});`,
  },
  {
    file: "docs/guides/features/schemas.md",
    contains: "ProductSchema",
    skip: "fragment: uses types and schemas declared earlier on the page",
  },
  {
    file: "docs/guides/getting-started/use-with-react.md",
    contains: "./api",
    skip: "JSX in a `ts` fence and a project-local `./api` module",
  },
  {
    file: "docs/guides/migrations/adopt-apixa.md",
    contains: "features/users",
    skip: "project-local imports of the reader's own files",
  },
  {
    file: "docs/guides/migrations/v2-to-v3.md",
    contains: "defineMockApi",
    skip: "the v2 `defineMockApi` snippet is the removed API on purpose",
  },
  {
    file: "docs/guides/migrations/v2-to-v3.md",
    contains: "const refresh: Middleware",
    from: "// After (v3)",
    prelude: `declare function getToken(): string;
declare function refreshToken(): Promise<void>;`,
  },
  {
    file: "packages/core/README.md",
    contains: "saveToApplicationStorage",
    skip: "fragment: uses `api`, `file` and application callbacks",
  },
  {
    file: "packages/mocking/README.md",
    contains: "resetMock(api)",
    skip: "fragment: uses the `api` client from the page",
  },
  {
    file: "packages/mocking/README.md",
    contains: "datasets/users",
    skip: "alternative import styles shown side by side (duplicate names)",
  },
  {
    file: "packages/react/README.md",
    contains: "<ApixaProvider",
    prelude: `declare const children: import("react").ReactNode;`,
  },
  {
    file: "packages/react/README.md",
    contains: 'from "./api"',
    skip: "project-local `./api` module and a JSX component around it",
  },
  {
    file: "packages/react/README.md",
    contains: "createResourceQueryOptions",
    skip: "fragment: uses the `api` client and `queryClient` from earlier on the page",
  },
  {
    file: "packages/react/README.md",
    contains: "prefetchResourceInfiniteQuery",
    skip: "fragment: uses the app's `api`, paging config, and page components",
  },
];

type Example = {
  id: string;
  file: string;
  line: number;
  code: string;
  prelude: string;
  extension: "ts" | "tsx";
};

function collect(): { examples: Example[]; unmatched: Override[] } {
  const found: Example[] = [];
  const used = new Set<Override>();
  for (const file of [...readmes, ...markdownUnder("docs/guides")]) {
    const text = readFileSync(join(root, file), "utf8");
    let index = 0;
    for (const match of text.matchAll(/```(ts|tsx|typescript)\n([\s\S]*?)```/g)) {
      const extension = match[1] === "tsx" ? "tsx" : "ts";
      let code = match[2]!;
      if (!/from\s+["'](?:apixa|@apixa\/)/.test(code)) continue;
      index += 1;
      let line = text.slice(0, match.index).split("\n").length + 1;
      let prelude = "";
      let skipped = false;
      for (const override of OVERRIDES) {
        if (override.file !== file || !match[2]!.includes(override.contains)) continue;
        used.add(override);
        if ("skip" in override) skipped = true;
        else {
          if (override.prelude) prelude += `${override.prelude}\n`;
          if (override.from) {
            const at = code.indexOf(override.from);
            if (at < 0) throw new Error(`${file}: marker "${override.from}" not found`);
            line += code.slice(0, at).split("\n").length - 1;
            code = code.slice(at);
          }
        }
      }
      if (!skipped) found.push({ id: `${file}#${index}`, file, line, code, prelude, extension });
    }
  }
  return { examples: found, unmatched: OVERRIDES.filter((override) => !used.has(override)) };
}

function diagnose(examples: Example[]): Map<string, string[]> {
  const configPath = join(root, "tests/tsconfig.json");
  const parsed = ts.parseJsonConfigFileContent(
    ts.readConfigFile(configPath, ts.sys.readFile).config,
    ts.sys,
    dirname(configPath),
  );
  const options: ts.CompilerOptions = {
    ...parsed.options,
    noEmit: true,
    skipLibCheck: true,
    noUnusedLocals: false,
    noUnusedParameters: false,
  };
  const virtual = new Map<string, string>();
  const names = new Map<string, Example>();
  examples.forEach((example, i) => {
    // `export {}` makes each block a module even when it only has type imports.
    const name = join(root, "tests/docs", `__example_${i}.${example.extension}`);
    virtual.set(name, `${example.prelude}${example.code}\nexport {};\n`);
    names.set(name, example);
  });
  const host = ts.createCompilerHost(options);
  const readFile = host.readFile.bind(host);
  const fileExists = host.fileExists.bind(host);
  host.fileExists = (name) => virtual.has(name) || fileExists(name);
  host.readFile = (name) => virtual.get(name) ?? readFile(name);
  host.getSourceFile = ((name: string, languageVersion: ts.ScriptTarget) => {
    const text = virtual.get(name) ?? readFile(name);
    return text === undefined ? undefined : ts.createSourceFile(name, text, languageVersion, true);
  }) as ts.CompilerHost["getSourceFile"];
  const program = ts.createProgram([...virtual.keys()], options, host);
  const problems = new Map<string, string[]>();
  for (const [name, example] of names) {
    const source = program.getSourceFile(name)!;
    const diagnostics = [
      ...program.getSyntacticDiagnostics(source),
      ...program.getSemanticDiagnostics(source),
    ];
    if (!diagnostics.length) continue;
    problems.set(
      example.id,
      diagnostics.map((d) => {
        const preludeLines = example.prelude.split("\n").length - 1;
        const at =
          d.start === undefined
            ? 0
            : source.getLineAndCharacterOfPosition(d.start).line - preludeLines;
        return `${relative(root, example.file)}:${example.line + at} TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`.slice(
          0,
          300,
        );
      }),
    );
  }
  return problems;
}

describe("documentation examples", () => {
  const { examples, unmatched } = collect();

  it("finds the examples it is meant to check", () => {
    expect(examples.length).toBeGreaterThan(10);
  });

  it("has no override that matches no block (a renamed or removed example)", () => {
    expect(unmatched).toEqual([]);
  });

  it("type-checks every example that imports from apixa", () => {
    const problems = diagnose(examples);
    expect(Object.fromEntries(problems)).toEqual({});
  }, 120_000);
});
