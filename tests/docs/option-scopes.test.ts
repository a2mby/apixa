import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ConfigError, defineApi, defineApis } from "@apixa/core";
import { describe, expect, it } from "vitest";
import {
  APIS_OPTION_KEYS,
  CLIENT_WIDE_SETTINGS,
  REQUEST_KEYS,
  RESPONSE_KEYS,
  SERIALIZATION_KEYS,
  SETTINGS_KEYS,
  VALIDATION_KEYS,
} from "../../packages/core/src/api/settings.js";
import {
  OPERATION_KEYS,
  RESOURCE_KEYS,
  ROOT_KEYS,
  RUN_KEYS,
} from "../../packages/core/src/api/validate.js";

/**
 * ADR 014 C12: the option-by-scope table in the docs is rendered from the key sets the validator
 * uses to reject unknown keys, and this test fails when the page and the code differ.
 *
 *   APIXA_UPDATE_DOCS=1 pnpm vitest run tests/docs/option-scopes.test.ts && pnpm format
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const page = resolve(root, "docs/guides/features/options-by-scope.md");
const START = "<!-- generated:option-scopes:start -->";
const END = "<!-- generated:option-scopes:end -->";

const yes = (on: boolean) => (on ? "yes" : "");
const code = (key: string) => `\`${key}\``;

function renderOptionTables(): string {
  const scopes: [string, Set<string>][] = [
    ["`defineApis()` options", APIS_OPTION_KEYS],
    ["`defineApi()`", ROOT_KEYS],
    ["resource", RESOURCE_KEYS],
    ["operation", OPERATION_KEYS],
    ["function operation `{ kind, run }`", RUN_KEYS],
  ];
  const keys = [...new Set(scopes.flatMap(([, set]) => [...set]))];
  const options = [
    `| Option | ${scopes.map(([name]) => name).join(" | ")} |`,
    `| --- | ${scopes.map(() => "---").join(" | ")} |`,
    ...keys.map(
      (key) => `| ${code(key)} | ${scopes.map(([, set]) => yes(set.has(key))).join(" | ")} |`,
    ),
  ];
  const categories: Record<string, Set<string>> = {
    request: REQUEST_KEYS,
    response: RESPONSE_KEYS,
    validation: VALIDATION_KEYS,
    serialization: SERIALIZATION_KEYS,
  };
  const settings = [
    "| `settings` category | Keys | `defineApis()` options | `defineApi()` | resource |",
    "| --- | --- | --- | --- | --- |",
    ...[...SETTINGS_KEYS].map((category) => {
      const inner = categories[category];
      const listed = inner ? [...inner].map(code).join(", ") : "the option of the same name";
      return `| ${code(category)} | ${listed} | yes | yes | ${yes(!CLIENT_WIDE_SETTINGS.has(category))} |`;
    }),
  ];
  return [...options, "", ...settings].join("\n");
}

/** Prettier pads table cells; compare cell contents only. */
const normalize = (text: string) =>
  text
    .trim()
    .split("\n")
    .map((line) =>
      line.startsWith("|")
        ? line
            .split("|")
            .map((cell) => (/^\s*-+\s*$/.test(cell) ? "---" : cell.trim()))
            .join("|")
        : line.trim(),
    )
    .join("\n");

function generatedBlock(text: string): string {
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start === -1 || end === -1) throw new Error(`${page} has no generated block markers`);
  return text.slice(start + START.length, end);
}

describe("option-by-scope table", () => {
  it("matches the validator's key sets", () => {
    const text = readFileSync(page, "utf8");
    const rendered = renderOptionTables();
    if (process.env.APIXA_UPDATE_DOCS === "1") {
      const start = text.indexOf(START) + START.length;
      writeFileSync(
        page,
        `${text.slice(0, start)}\n\n${rendered}\n\n${text.slice(text.indexOf(END))}`,
      );
      return;
    }
    expect(
      normalize(generatedBlock(text)),
      "regenerate with APIXA_UPDATE_DOCS=1 (see the test header)",
    ).toBe(normalize(rendered));
  });

  // The sets are what the validator checks: a listed key passes the unknown-key check at its scope,
  // and an unlisted one is a ConfigError that names it.
  const unknownKey = (build: () => unknown, key: string) => {
    try {
      build();
    } catch (error) {
      return error instanceof ConfigError && error.message.includes(`"${key}"`);
    }
    return false;
  };
  const base = { baseURL: "https://api.example.com" };

  it("rejects a key outside each set at its scope", () => {
    expect(unknownKey(() => defineApi({ ...base, resources: {}, nope: 1 } as never), "nope")).toBe(
      true,
    );
    expect(
      unknownKey(
        () => defineApi({ ...base, resources: { a: { path: "/a", nope: 1 } } } as never),
        "nope",
      ),
    ).toBe(true);
    expect(
      unknownKey(
        () =>
          defineApi({
            ...base,
            resources: { a: { path: "/a", operations: { x: { method: "GET", nope: 1 } } } },
          } as never),
        "nope",
      ),
    ).toBe(true);
    expect(unknownKey(() => defineApis({}, { nope: 1 } as never), "nope")).toBe(true);
  });

  it("rejects a client-wide settings category on a resource and accepts the others", () => {
    for (const category of SETTINGS_KEYS) {
      const value = category === "retry" ? 1 : {};
      const build = () =>
        defineApi({
          ...base,
          resources: { a: { path: "/a", settings: { [category]: value } } },
        } as never);
      if (CLIENT_WIDE_SETTINGS.has(category)) expect(build).toThrow(ConfigError);
      else expect(build).not.toThrow();
    }
  });
});
