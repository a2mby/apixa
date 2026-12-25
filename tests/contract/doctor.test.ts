import { runDoctorCommand, satisfies } from "@apixa/contract/node";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const made: string[] = [];
afterEach(() => made.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true })));

type Files = Record<string, string | object>;

function project(files: Files): string {
  const root = mkdtempSync(join(tmpdir(), "apixa-doctor-"));
  made.push(root);
  const all: Files = { "package.json": { name: "app" }, ...files };
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(
      join(root, path),
      typeof content === "string" ? content : JSON.stringify(content),
    );
  }
  return root;
}
async function doctor(directory: string, load?: () => undefined) {
  let out = "";
  let err = "";
  const io = { out: (t: string) => void (out += t), err: (t: string) => void (err += t) };
  const code = await runDoctorCommand([directory], io, load);
  return { code, out, err };
}
const strict = { "tsconfig.json": { compilerOptions: { strict: true }, include: ["src"] } };
const manifest = (name: string, version: string): Files => ({
  [`node_modules/${name}/package.json`]: { name, version },
});

describe("apixa doctor (ADR 014 C12)", () => {
  it("passes a healthy project", async () => {
    const root = project({
      ...strict,
      ...manifest("react", "19.1.0"),
      ...manifest("@tanstack/react-query", "5.95.0"),
      "src/app.tsx": `
        import { defineApi } from "apixa";
        import { ApixaProvider, useResource } from "apixa/react";
        const api = defineApi({ baseURL: "/", auth: { token: () => "t" }, resources: {} });
        export const A = () => { useResource(api.users, { queryKey: ["users"] }); return null; };
        export const App = ({ user }) => <ApixaProvider identity={user}><A /></ApixaProvider>;
      `,
    });
    const { code, out } = await doctor(root);
    expect(out).toContain("strict null checks are on");
    expect(out).toContain("peers: 2 checked");
    expect(out).toContain("edition:");
    expect(out).toContain("0 error(s), 0 warning(s)");
    expect(code).toBe(0);
  });

  it("reports strict mode off, through references too", async () => {
    const loose = project({
      "tsconfig.json": { files: [], references: [{ path: "./tsconfig.app.json" }] },
      "tsconfig.app.json": { compilerOptions: { strict: false }, include: ["src"] },
      "src/a.ts": 'import "apixa";',
    });
    const { code, out } = await doctor(loose);
    expect(code).toBe(1);
    expect(out).toMatch(/error {3}strict: strictNullChecks is off in tsconfig\.app\.json/);
  });

  it("reports missing and unsupported peers, and ignores one the project does not declare", async () => {
    const root = project({
      ...strict,
      "package.json": { name: "app", dependencies: { zod: "^3" } },
      ...manifest("zod", "3.25.0"),
      ...manifest("ajv", "6.12.0"),
      ...manifest("react", "17.0.2"),
      "src/a.ts": 'import { useResource } from "apixa/react";',
    });
    const { code, out } = await doctor(root);
    expect(code).toBe(1);
    expect(out).toContain("peers: zod 3.25.0 is installed; this apixa needs ^4.0.0");
    expect(out).toContain("peers: react 17.0.2 is installed");
    expect(out).toContain("peers: @tanstack/react-query is not installed");
    expect(out).not.toContain("ajv");
  });

  it("warns about a shared query key and a missing scope", async () => {
    const root = project({
      ...strict,
      "src/api.ts": `
        import { defineApi } from "apixa";
        export const api = defineApi<State>()({
          baseURL: "/", headers: () => ({ Authorization: "Bearer x" }), resources: {},
        });`,
      "src/lists.ts": `
        // apixa hooks
        useResource(api.users, { queryKey: ["items"] });
        useResourceQuery(api.posts, { queryKey: ["items"] });
        useResourceQuery(api.tags, { queryKey: ["items"], scope: ["tags"] });
        useResourceQuery(api.users, { queryKey: ["items"], operation: "count" });
        useResourceQuery(api.pages, { queryKey: keyOf(page), scope });`,
    });
    const { code, out } = await doctor(root);
    expect(code).toBe(0);
    expect(out.match(/query keys:/g)).toHaveLength(1);
    expect(out).toContain("src/lists.ts:3 (api.users) and src/lists.ts:4 (api.posts)");
    expect(out).toContain("the client at src/api.ts:3 sends a token, and 3 hook(s) have no scope");
    expect(out).toContain("0 error(s), 2 warning(s)");
  });

  it("reports which clients use edition next, whose keys hold the resource", async () => {
    const hooks = `
      // apixa hooks
      useResource(api.users, { queryKey: ["items"] });
      useResource(api.posts, { queryKey: ["items"] });`;
    const mixed = await doctor(
      project({
        ...strict,
        "src/api.ts": `
          import { defineApi, defineApis } from "apixa";
          export const one = defineApi({ edition: "next", resources: {} } as const satisfies Config);
          export const two = defineApis({
            a: { edition: "next", resources: {} },
            b: { resources: {} },
          });`,
        "src/lists.ts": hooks,
      }),
    );
    expect(mixed.out).toContain(
      '1 of 3 client(s) have no edition: "next" in the call (src/api.ts:6)',
    );
    expect(mixed.out).toContain("share one cache entry");
    const all = await doctor(
      project({
        ...strict,
        "src/api.ts": `/* apixa */ export const api = defineApi<S>()({ edition: "next", resources: {} });`,
        "src/lists.ts": hooks,
      }),
    );
    expect(all.out).toContain('all 1 client(s) use edition "next"');
    expect(all.out).not.toContain("share one cache entry");
  });

  it("does without TypeScript, and refuses a wrong command line", async () => {
    const plain = await doctor(project({}), () => undefined);
    expect(plain.out).toContain("they need typescript 5 or 6 beside apixa");
    expect(plain.code).toBe(0);
    expect((await doctor("--fix")).code).toBe(2);
    expect((await doctor(join(tmpdir(), "apixa-no-such-project"))).code).toBe(2);
    expect((await doctor("--help")).out).toContain("usage: apixa doctor");
  });

  it("runs no code of the checked project, and reads its TypeScript version as data", async () => {
    const files = (version: string) => ({
      "tsconfig.json": { include: ["src"] },
      "src/a.ts": 'import "apixa";',
      "node_modules/typescript/package.json": { name: "typescript", version, main: "index.js" },
      "node_modules/typescript/index.js": "globalThis.doctorRanProjectCode = true;",
    });
    // `strict` is on by default from TypeScript 6.
    expect((await doctor(project(files("5.9.3")))).out).toContain("strictNullChecks is off");
    expect((await doctor(project(files("6.0.0")))).out).toContain("strict null checks are on");
    expect("doctorRanProjectCode" in globalThis).toBe(false);
  });

  it("compares versions the way apixa's ranges are written", () => {
    expect(satisfies("19.2.0", "^18.0.0 || ^19.0.0")).toBe(true);
    expect(satisfies("17.0.2", "^18.0.0 || ^19.0.0")).toBe(false);
    expect(satisfies("5.90.0", "^5.90.1")).toBe(false);
    expect(satisfies("6.0.0", ">=5.4.0")).toBe(true);
    expect(satisfies("0.3.0", "^0.2.5")).toBe(false);
  });
});
