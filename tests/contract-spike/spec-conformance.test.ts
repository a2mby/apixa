// The contract SPECIFICATION under docs/contracts/ checked against the package that implements it, `@apixa/contract`.
//
// Until v3.8.0 this file checked the documents against the Phase 1 spike and PINNED every place where the spike differed
// (`GAP-n`). The gaps are closed in the package, so each pin now enforces the rule it used to record as missing (gate
// G-3); the ids stay, because traceability.md names them. The spike itself is not read here.
//
// This file does five things and nothing else:
//   1. the three specification examples are valid contracts, plan cleanly, and have the canonical digests the
//      specification states;
//   2. the specification documents cannot drift: every rule, diagnostic code, list and link is checked;
//   3. the canonical form is the one RFC 8785 defines, compared with a reference serializer;
//   4. every behavior the specification claims about the profile is enforced, including every closed `GAP-n`;
//   5. the reference algorithms that the specification defines (name mangling, RFC 6901 pointers) give the package's results.
//
// It reads the examples' JSON twins; `tests/contract/loader.test.ts` covers YAML.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildQueryString } from "../../packages/core/src/http/query.ts";
import { BUILTIN_CONVENTIONS } from "../../packages/core/src/operation/conventions.ts";
import {
  EXPORT_CODES,
  GENERATOR_CODES,
  LOADER_CODES,
  DIALECT_IDS,
  canonicalize,
  emitApiModule,
  mangle as packageMangle,
  planContract,
  pointerFromDisplay,
  splitContract,
  GENERATED_IDENTIFIERS,
  IDENTIFIER,
  KNOWN_FORMATS,
  PROFILE_RULES,
  RESERVED_WORDS,
  errorsOf,
  formatDiagnostic,
  validateProfile,
} from "@apixa/contract";

const root = new URL("../../", import.meta.url);
const text = (rel: string) => readFileSync(new URL(rel, root), "utf8");
const CONTRACTS = "docs/contracts";
const DOCS = [
  "file-format",
  "schema-reference",
  "specification-v1",
  "compatibility",
  "interoperability",
] as const;
const ALL_DOCS = [...DOCS, "README", "diagnostics", "feature-matrix", "traceability"] as const;
const PLAN = "phase-3-plan";
const EXAMPLES = ["minimal", "store", "advanced"] as const;
const example = (name: string): any => JSON.parse(text(`${CONTRACTS}/examples/${name}.apixa.json`));

const options = { builtins: BUILTIN_CONVENTIONS } as const;
const planOptions = {
  ...options,
  name: "spec",
  adapterImport: "./adapter.js",
  typesImport: "./spec.types.js",
};

/* ------------------------------------------------------------------------------------------------------------- */
/* RFC 8785 (JCS) reference serializer for I-JSON data: the specification's definition of the canonical form.       */
/* Members are sorted from the ENTRIES, never from an object's own key order (JavaScript hoists integer-like keys). */
/* ------------------------------------------------------------------------------------------------------------- */
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0); // UTF-16 code unit order
function jcs(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "string")
    return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("non-finite number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(jcs).join(",")}]`;
  return `{${Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => cmp(a, b))
    .map(([k, v]) => `${JSON.stringify(k)}:${jcs(v)}`)
    .join(",")}}`;
}
const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

/* ------------------------------------------------------------------------------------------------------------- */
/* NAM-6 reference: name mangling (specification-v1.md, section 11). Throws a rule id for a rejected name.          */
/* ------------------------------------------------------------------------------------------------------------- */
const CORE_SAFETY = ["__proto__", "constructor", "prototype", "preset"];
const MANGLED_WORDS = new Set(
  [...RESERVED_WORDS, ...GENERATED_IDENTIFIERS].filter((w) => !CORE_SAFETY.includes(w)),
);
function mangle(name: string): string {
  if (!/^[A-Za-z0-9_.-]+$/.test(name)) throw new Error("NAM-1");
  if (CORE_SAFETY.includes(name)) throw new Error("NAM-2");
  let out = name.replace(/[.-]/g, "_"); // step 2
  if (/^[0-9]/.test(out)) out = `_${out}`; // step 3
  if (CORE_SAFETY.includes(out)) throw new Error("NAM-2"); // step 4
  if (MANGLED_WORDS.has(out)) out += "_"; // step 5
  return out;
}

/* ------------------------------------------------------------------------------------------------------------- */
/* ERR-5, ERR-6 reference: RFC 6901 pointers and the Phase 1 display path, from the SEGMENTS of a location.         */
/* ------------------------------------------------------------------------------------------------------------- */
type Segment = string | number;
const escapePointer = (key: string) => key.replace(/~/g, "~0").replace(/\//g, "~1");
const pointerOf = (segments: Segment[]) =>
  segments.map((seg) => `/${escapePointer(String(seg))}`).join("");
const displayPath = (segments: Segment[]) =>
  segments.reduce<string>(
    (p, seg) => (typeof seg === "number" ? `${p}[${seg}]` : `${p}.${seg}`),
    "$",
  );
function resolvePointer(doc: unknown, pointer: string): unknown {
  if (pointer === "") return doc;
  let cur: any = doc;
  for (const raw of pointer.slice(1).split("/")) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~"); // RFC 6901 section 4: ~1 first, then ~0
    if (cur === null || typeof cur !== "object" || !Object.hasOwn(cur, key)) return undefined;
    cur = cur[key];
  }
  return cur;
}

const DIGESTS: Record<(typeof EXAMPLES)[number], [bytes: number, sha256: string]> = {
  minimal: [1375, "2c9729ea27357547d6c8ec8cdef66283ef002fba816f95abc9e528d5224a6f3b"],
  store: [10492, "630c56cddfe7f22971b915ec3d2d286172cda4432f9312cfb2b2be4ea0f8accc"],
  advanced: [16745, "0d8719f81e067e39becb991d38c873f5f2029dd1608bce2c507e4b5515e9af99"],
};

/* ------------------------------------------------------------------------------------------------------------- */
describe("the specification examples are valid contracts", () => {
  it.each(EXAMPLES)("%s: no diagnostic at all in secure mode, and it plans", (name) => {
    const doc = example(name);
    const diagnostics = validateProfile(doc, { ...options, secure: true });
    expect(diagnostics.map(formatDiagnostic)).toEqual([]);
    const planned = planContract(doc, { ...planOptions, name });
    expect(planned.diagnostics.map(formatDiagnostic)).toEqual([]);
    expect(planned.plan).toBeDefined();
    expect(doc["x-apixa"].profile).toBe("1.0.0");
  });

  it.each(EXAMPLES)("%s: canonical digest matches the one in file-format.md", (name) => {
    const doc = example(name);
    const canonical = jcs(doc);
    const [bytes, digest] = DIGESTS[name];
    expect(Buffer.byteLength(canonical, "utf8")).toBe(bytes);
    expect(sha256(canonical)).toBe(digest);
    const spec = text(`${CONTRACTS}/file-format.md`);
    expect(spec, `${name} digest in file-format.md`).toContain(digest);
    expect(spec).toContain(String(bytes));
    expect(canonicalize(doc)).toBe(canonical);
    // the committed twin is pretty-printed interchange JSON, NOT the canonical bytes (CAN-3)
    expect(text(`${CONTRACTS}/examples/${name}.apixa.json`)).not.toBe(canonical);
    expect(text(`${CONTRACTS}/examples/${name}.apixa.json`).trim()).not.toBe(canonical);
  });

  it.each(EXAMPLES)(
    "%s: the YAML file and its JSON twin agree on every operationId and $ref (drift guard)",
    (name) => {
      const yaml = text(`${CONTRACTS}/examples/${name}.apixa.yaml`);
      const doc = example(name);
      const fromYaml = (re: RegExp) => [...yaml.matchAll(re)].map((m) => m[1]!).sort();
      const fromDoc = (key: string): string[] => {
        const out: string[] = [];
        const walk = (n: unknown) => {
          if (Array.isArray(n)) n.forEach(walk);
          else if (n && typeof n === "object")
            for (const [k, v] of Object.entries(n)) {
              if (k === key && typeof v === "string") out.push(v);
              else walk(v);
            }
        };
        walk(doc);
        return out.sort();
      };
      expect(fromYaml(/^\s*operationId:\s*(\S+)\s*$/gm)).toEqual(fromDoc("operationId"));
      expect(fromYaml(/\$ref:\s*"([^"]+)"/g)).toEqual(fromDoc("$ref"));
      expect(fromYaml(/^\s*(?:- )?name:\s*(\S+)\s*$/gm).length).toBeGreaterThan(0);
    },
  );

  it.each(EXAMPLES)(
    "%s follows the authoring guidance of interoperability.md (descriptions on operations and schemas)",
    (name) => {
      const doc = example(name);
      for (const [path, item] of Object.entries<any>(doc.paths))
        for (const method of ["get", "put", "post", "delete", "patch", "head", "options"])
          if (item[method]) {
            expect(item[method].summary, `${method} ${path} summary`).toEqual(expect.any(String));
            expect(item[method].operationId, `${method} ${path}`).toMatch(/^[a-z][A-Za-z0-9]+$/);
          }
      for (const [schema, body] of Object.entries<any>(doc.components?.schemas ?? {}))
        expect(body.description, `schema ${schema} description`).toEqual(expect.any(String));
    },
  );

  it("none of them uses envelope or pagination: they are inert metadata (O-3), so no example relies on them", () => {
    for (const name of EXAMPLES)
      for (const r of Object.values<any>(example(name)["x-apixa"].resources)) {
        expect(r.envelope).toBeUndefined();
        expect(r.pagination).toBeUndefined();
      }
  });

  it("none of them uses a construct that the approved decisions added (README says so; the acceptance fixture does)", () => {
    for (const name of EXAMPLES) {
      const raw = text(`${CONTRACTS}/examples/${name}.apixa.json`);
      const doc = JSON.parse(raw);
      const keys: string[] = [];
      const walk = (n: unknown) => {
        if (Array.isArray(n)) n.forEach(walk);
        else if (n && typeof n === "object")
          for (const [k, v] of Object.entries(n)) {
            keys.push(k);
            walk(v);
          }
      };
      walk(doc);
      expect(
        keys.filter((k) => k.startsWith("x-") && k !== "x-apixa"),
        `${name}: vendor extensions`,
      ).toEqual([]);
      expect(keys, `${name}: $schema`).not.toContain("$schema");
      expect(keys, `${name}: jsonSchemaDialect`).not.toContain("jsonSchemaDialect");
      // every contract name is already a TypeScript identifier that mangling leaves alone
      const names = [
        ...Object.keys(doc["x-apixa"].resources),
        ...Object.keys(doc.components?.schemas ?? {}),
        ...Object.values<any>(doc.paths).flatMap((item) =>
          ["get", "put", "post", "delete", "patch", "head", "options"]
            .filter((m) => item[m])
            .map((m) => item[m].operationId as string),
        ),
      ];
      for (const n of names) expect(mangle(n), `${name}: ${n}`).toBe(n);
    }
  });

  it("the three examples cover what the specification says they cover", () => {
    const store = example("store");
    expect(Object.keys(store["x-apixa"].resources).sort()).toEqual([
      "categories",
      "products",
      "users",
    ]);
    const advanced = example("advanced");
    const flat = JSON.stringify(advanced);
    for (const needle of [
      '"explode":true', // a query array
      '"oauth2"',
      '"openIdConnect"',
      '"apiKey"',
      '"oneOf"', // an error union
      '"unevaluatedProperties":false',
      '"deprecated":true',
      '"4XX"',
      '"5XX"',
      '"Idempotency-Key"',
    ])
      expect(flat, needle).toContain(needle);
    // a nullable AND optional field, and a nullable AND required field
    const order = advanced.components.schemas.Order;
    expect(order.properties.trackingCode.type).toEqual(["string", "null"]);
    expect(order.required).not.toContain("trackingCode");
    expect(order.required).toContain("shippedAt");
  });

  it("the planned Store contract keeps its builtins, custom operation and resources", () => {
    const { plan } = planContract(example("store"), { ...planOptions, name: "store" });
    const users = plan!.resources.find((r) => r.name === "users")!;
    expect(users.operations.map((o) => o.name).sort()).toEqual(
      ["archive", "create", "delete", "getAll", "getById", "update"].sort(),
    );
  });
});

/* ------------------------------------------------------------------------------------------------------------- */
describe("the specification documents cannot drift", () => {
  const body = Object.fromEntries(
    [...ALL_DOCS, PLAN].map((d) => [d, text(`${CONTRACTS}/${d}.md`)]),
  );
  const RULE_DEF = /\*\*([A-Z]{2,4}-\d+)\*\*\s+`([EPTDF])`\s+(.*)/g;
  const defined = new Map<string, { doc: string; tag: string }>();
  const duplicates: string[] = [];
  for (const d of DOCS)
    for (const m of body[d]!.matchAll(RULE_DEF)) {
      if (defined.has(m[1]!)) duplicates.push(m[1]!);
      defined.set(m[1]!, { doc: d, tag: m[2]! });
    }
  const traced = new Map<string, { tag: string; evidence: string }>();
  for (const line of body.traceability!.split("\n")) {
    // cells are padded by Prettier, and the rule text may contain an escaped pipe; the evidence cell has none
    const m = /^\|\s*([A-Z]{2,4}-\d+)\s*\|\s*([EPTDF])\s*\|\s*\w+\s*\|.*\|\s*([^|]*?)\s*\|$/.exec(
      line,
    );
    if (m) traced.set(m[1]!, { tag: m[2]!, evidence: m[3]! });
  }

  it("every rule of the specification is traced, with the same tag, and nothing else is", () => {
    expect(duplicates).toEqual([]);
    expect([...traced.keys()].sort()).toEqual([...defined.keys()].sort());
    for (const [id, { tag }] of defined) expect(traced.get(id)!.tag, id).toBe(tag);
    expect(defined.size).toBeGreaterThan(200);
  });

  it("the totals stated in traceability.md are the real ones", () => {
    const count = (tag: string) => [...defined.values()].filter((r) => r.tag === tag).length;
    expect(body.traceability).toContain(`**${defined.size} rules:**`);
    for (const tag of "EPTDF") expect(body.traceability, tag).toContain(`${count(tag)} \`${tag}\``);
    // the approved-decisions table (O-7) states how many rules are requirements the spike does not meet
    expect(body.traceability).toContain(`all ${count("F")} \`F\` rules`);
    const gaps = new Set([...body.traceability!.matchAll(/^\|\s*(GAP-\d+)\s/gm)].map((m) => m[1]));
    expect(body.traceability).toContain(
      `${count("F")} \`F\` future requirements (${gaps.size} gaps, all closed)`,
    );
  });

  it("an `F` rule names its gap, and an `E` rule cites a real diagnostic code", () => {
    for (const [id, { tag, evidence }] of traced) {
      if (tag === "F") expect(evidence, id).toMatch(/GAP-\d+/);
      if (tag === "E") {
        const codes = evidence.match(/APX\d{3}/g) ?? [];
        expect(codes.length, `${id} cites no code`).toBeGreaterThan(0);
        for (const code of codes)
          expect({ ...PROFILE_RULES, ...LOADER_CODES }, `${id} ${code}`).toHaveProperty(code);
      }
    }
  });

  it("every GAP in traceability.md has a pinning test below, and every GAP test is in traceability.md", () => {
    const inDoc = new Set([...body.traceability!.matchAll(/^\|\s*(GAP-\d+)\s/gm)].map((m) => m[1]));
    const source = readFileSync(new URL("./spec-conformance.test.ts", import.meta.url), "utf8");
    const inTests = new Set([...source.matchAll(/["`](GAP-\d+)[:"`]/g)].map((m) => m[1]));
    // GAP-15 and GAP-16 are enforced by the package's own tests: contract/typing.test.ts and contract/loader.test.ts
    const probeOnly = new Set(["GAP-15", "GAP-16"]);
    for (const gap of inDoc)
      if (!probeOnly.has(gap!)) expect(inTests, `${gap} has no test`).toContain(gap);
    for (const gap of inTests) expect(inDoc, `${gap} is not documented`).toContain(gap);
  });

  it("every bold rule reference points to a defined rule", () => {
    for (const d of [...ALL_DOCS, PLAN])
      for (const [, id] of body[d]!.matchAll(/\*\*([A-Z]{2,4}-\d+)\*\*/g))
        expect(defined.has(id!), `${d}.md refers to ${id}`).toBe(true);
  });

  it("diagnostics.md documents every profile code with its severity, and no other code appears anywhere", () => {
    const entries = new Map<string, { severity: string; layer: string }>();
    for (const m of body.diagnostics!.matchAll(
      /^### (APX\d{3}) — (error|warning)[^\n]*? — ([SXCG])\b/gm,
    ))
      entries.set(m[1]!, { severity: m[2]!, layer: m[3]! });
    expect([...entries.keys()].sort()).toEqual(Object.keys(PROFILE_RULES).sort());
    for (const [code, [severity]] of Object.entries(PROFILE_RULES)) {
      // APX084 is a warning in the table only for the explicit opt-out: it is an error by default
      const effective = code === "APX084" ? "error" : severity;
      expect(entries.get(code)!.severity, code).toBe(effective);
    }
    // the private package @apixa/contract adds loader (APX1xx), generator (APX2xx) and exporter (APX3xx) codes
    const known = new Set<string>([
      ...Object.keys(PROFILE_RULES),
      ...Object.keys(LOADER_CODES),
      ...Object.keys(GENERATOR_CODES),
      ...Object.keys(EXPORT_CODES),
    ]);
    for (const d of [...ALL_DOCS, PLAN])
      for (const [, code] of body[d]!.matchAll(/\bAPX(\d{3})\b/g))
        expect(known, `${d}.md mentions APX${code}`).toContain(`APX${code}`);
    // the stated totals
    const layers = { S: 0, X: 0, C: 0, G: 0 } as Record<string, number>;
    for (const { layer } of entries.values()) layers[layer]!++;
    expect(body.diagnostics).toContain(`**${entries.size}** codes`);
    expect(body.diagnostics).toContain(
      `**${layers.S} S**, **${layers.X} X**, **${layers.C} C**, **${layers.G} G**`,
    );
    expect(body["README"]).toContain(`Of the ${entries.size} diagnostics`);
    for (const l of "SXCG") expect(body["README"], l).toMatch(new RegExp(`\\| ${layers[l]} +\\|`));
  });

  it("the severity totals are right and agree across diagnostics.md and feature-matrix.md (APX084)", () => {
    const table = Object.entries(PROFILE_RULES);
    const inTable = (s: string) => table.filter(([, [severity]]) => severity === s).length;
    // the table lists APX084 by its OPT-OUT severity (warning); by default it is an error
    expect(PROFILE_RULES.APX084[0]).toBe("warning");
    const optOut = { errors: inTable("error"), warnings: inTable("warning") };
    const byDefault = { errors: optOut.errors + 1, warnings: optOut.warnings - 1 };
    expect(optOut).toEqual({ errors: 41, warnings: 4 });
    expect(byDefault).toEqual({ errors: 42, warnings: 3 });

    // behavior, not only the table: the default profile makes APX084 an error, the opt-out a warning
    const doc = withSchema({ type: "string", format: "email" });
    const severityOf = (extra: object) => [
      ...new Set(
        validateProfile(doc, { ...options, ...extra })
          .filter((x) => x.code === "APX084")
          .map((x) => x.severity),
      ),
    ];
    expect(severityOf({})).toEqual(["error"]);
    expect(severityOf({ secure: true })).toEqual(["error"]);
    expect(severityOf({ secure: false })).toEqual(["warning"]);

    // diagnostics.md: the headings state the DEFAULT severity, and the totals sentence matches them
    const headings = [...body.diagnostics!.matchAll(/^### (APX\d{3}) — (error|warning)/gm)];
    const count = (s: string) => headings.filter((m) => m[2] === s).length;
    expect({ errors: count("error"), warnings: count("warning") }).toEqual(byDefault);
    const warningCodes = headings.filter((m) => m[2] === "warning").map((m) => m[1]);
    expect(warningCodes.sort()).toEqual(["APX070", "APX072", "APX090"]);
    expect(body.diagnostics).toContain(
      `**${byDefault.errors} errors** and **${byDefault.warnings} warnings**`,
    );
    expect(body.diagnostics).toContain(
      `**${optOut.errors} errors** and **${optOut.warnings} warnings**`,
    );
    expect(body.diagnostics).not.toMatch(
      /\*\*41 errors\*\* and \*\*4 warnings\*\* in the profile table/,
    );

    // feature-matrix.md: the same split, and the warning section names all four codes
    expect(body["feature-matrix"]).toContain(
      `**three** warning codes (\`APX070\`, \`APX072\`, \`APX090\`)`,
    );
    expect(body["feature-matrix"]).toContain(
      `${byDefault.errors} errors and ${byDefault.warnings} warnings by default, ${optOut.errors} and ${optOut.warnings} with the opt-out`,
    );
    const warningSection = /### Accepted with a warning([\s\S]*?)\n## /.exec(
      body["feature-matrix"]!,
    )![1]!;
    for (const code of ["APX070", "APX072", "APX090", "APX084"])
      expect(warningSection, code).toContain(code);

    // no document claims another split: every "N errors and M warnings" is the default or the opt-out one
    const valid = new Set([
      `${byDefault.errors}/${byDefault.warnings}`,
      `${optOut.errors}/${optOut.warnings}`,
    ]);
    let seen = 0;
    for (const d of ALL_DOCS)
      for (const m of body[d]!.matchAll(/(\d+) errors\*{0,2} and \*{0,2}(\d+) warnings/g)) {
        seen++;
        expect(valid, `${d}.md says ${m[1]} errors and ${m[2]} warnings`).toContain(
          `${m[1]}/${m[2]}`,
        );
      }
    expect(seen).toBeGreaterThanOrEqual(3);
  });

  it("every `Rules:` line of diagnostics.md names rules that exist", () => {
    for (const m of body.diagnostics!.matchAll(/^- \*\*Rules:\*\* (.*)$/gm))
      for (const [id] of m[1]!.matchAll(/\b[A-Z]{2,4}-\d+\b/g))
        expect(defined.has(id), `diagnostics.md cites ${id}`).toBe(true);
  });

  it("feature-matrix.md accounts for every diagnostic code", () => {
    for (const code of Object.keys(PROFILE_RULES))
      expect(body["feature-matrix"], code).toContain(`\`${code}\``);
  });

  it("the lists in the specification equal the profile source", () => {
    const list = (doc: string, tag: string) => {
      const m = new RegExp(`<!-- ${tag}:start -->\\n([\\s\\S]*?)\\n<!-- ${tag}:end -->`).exec(
        body[doc]!,
      );
      expect(m, `${tag} block in ${doc}`).not.toBeNull();
      return [...m![1]!.matchAll(/`([^`]+)`/g)].map((x) => x[1]!);
    };
    expect(list("schema-reference", "formats")).toEqual([...KNOWN_FORMATS]);
    expect(list("specification-v1", "reserved")).toEqual([...RESERVED_WORDS]);
    expect(list("specification-v1", "generated")).toEqual([...GENERATED_IDENTIFIERS]);
    expect(body["schema-reference"]).toContain(`one of the ${KNOWN_FORMATS.length} names`);
  });

  it("the builtin table equals Core's convention table", () => {
    const m = /<!-- builtins:start -->\n([\s\S]*?)\n<!-- builtins:end -->/.exec(
      body["specification-v1"]!,
    )!;
    const rows = [...m[1]!.matchAll(/^\| `(\w+)`\s+\| `(\w+)`\s+\| `([^`]*)`/gm)].map((r) => ({
      name: r[1]!,
      method: r[2]!,
      path: r[3] === "(none)" ? "" : r[3]!.replace(/\{id\}/, ":id"),
    }));
    expect(rows.map((r) => r.name)).toEqual(Object.keys(BUILTIN_CONVENTIONS));
    for (const r of rows) {
      const c = BUILTIN_CONVENTIONS[r.name as keyof typeof BUILTIN_CONVENTIONS];
      expect(r.method, r.name).toBe(c.method);
      expect(r.path, r.name).toBe(c.path);
    }
  });

  it("every relative link and anchor in docs/contracts resolves", () => {
    const slugs = new Map<string, Set<string>>();
    const slugsOf = (file: string): Set<string> => {
      const cached = slugs.get(file);
      if (cached) return cached;
      const seen = new Map<string, number>();
      const out = new Set<string>();
      const stripped = readFileSync(file, "utf8").replace(/^```[\s\S]*?^```/gm, "");
      for (const m of stripped.matchAll(/^#{1,6}\s+(.+?)\s*$/gm)) {
        const base = m[1]!
          .replace(/`/g, "")
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s_-]/gu, "")
          .replace(/\s/g, "-");
        const n = seen.get(base) ?? 0;
        seen.set(base, n + 1);
        out.add(n === 0 ? base : `${base}-${n}`);
      }
      slugs.set(file, out);
      return out;
    };
    const dir = new URL(`${CONTRACTS}/`, root).pathname;
    for (const d of [...ALL_DOCS, PLAN]) {
      const file = `${dir}${d}.md`;
      const source = body[d]!.replace(/^```[\s\S]*?^```/gm, "");
      for (const [, raw] of source.matchAll(/\]\(([^)\s]+)\)/g)) {
        if (/^(https?:|mailto:)/.test(raw!)) continue;
        const [target, anchor] = raw!.split("#");
        const resolved = target ? resolve(dirname(file), target) : file;
        expect(existsSync(resolved), `${d}.md links to missing ${raw}`).toBe(true);
        if (anchor && statSync(resolved).isFile() && resolved.endsWith(".md"))
          expect(slugsOf(resolved), `${d}.md links to ${raw}`).toContain(anchor);
      }
    }
  });

  it("every document carries the status banner and none claims to be production ready", () => {
    for (const d of ALL_DOCS) {
      expect(body[d], d).toMatch(
        /^> \*\*Status: specification implemented by the private package `@apixa\/contract`, not released/m,
      );
      expect(body[d]!, d).not.toMatch(/production[- ]ready/i);
    }
    expect(body[PLAN]).toMatch(/^> \*\*Status: plan, (not started|started in)/m);
    expect(body[PLAN]).not.toMatch(/production[- ]ready/i);
  });

  it("no document still waits for an owner decision, and every one says the decisions are approved", () => {
    const pending =
      /\bowner decision\b|_Owner:?_|not yet approved|needs (the )?owner|owner approval/i;
    const adr = text("docs/decisions/009-universal-api-contracts.md");
    for (const d of [...ALL_DOCS, PLAN]) {
      expect(body[d]!, `${d} still has pending-decision wording`).not.toMatch(pending);
      if (d !== PLAN) expect(body[d]!, `${d}.md`).toContain("2026-12-16");
    }
    expect(adr).not.toMatch(pending);
    // the numbers that changed with the decisions are not stated stale anywhere
    for (const d of [...ALL_DOCS, PLAN])
      expect(body[d]!, d).not.toMatch(/\b29 `F`|\b237 rules|\b18 gaps/);
    expect(adr).not.toMatch(/\b29 listed places/);
  });

  it("the approved decisions O-1 to O-7 and Q-1 to Q-4 are recorded in traceability.md and ADR 009, and Q-5 to Q-12 stay open", () => {
    const adr = text("docs/decisions/009-universal-api-contracts.md");
    for (const id of [
      "O-1",
      "O-2",
      "O-3",
      "O-4",
      "O-5",
      "O-6",
      "O-7",
      "Q-1",
      "Q-2",
      "Q-3",
      "Q-4",
      "Q-13",
      "Q-14",
      "Q-15",
      "Q-16",
      "Q-17",
      "Q-18",
    ]) {
      expect(body.traceability, `traceability ${id}`).toMatch(new RegExp(`^\\| ${id}\\s+\\|`, "m"));
      expect(adr, `ADR ${id}`).toMatch(new RegExp(`^\\| ${id}\\s+\\|`, "m"));
    }
    const open = [...adr.matchAll(/^- \*\*(Q-\d+)\.\*\*/gm)].map((m) => m[1]);
    // Q-13 to Q-18 were raised while applying the decisions and decided on the owner's instruction: only Q-5 to Q-12 are open
    expect(open).toEqual([5, 6, 7, 8, 9, 10, 11, 12].map((n) => `Q-${n}`));
    for (const d of ALL_DOCS)
      expect(body[d]!, `${d} still calls a decided choice provisional`).not.toMatch(/provisional/i);
    expect(body[PLAN]).not.toMatch(/provisional/i);
    expect(adr).not.toMatch(/provisional/i);
    expect(body.traceability).not.toContain("nobody has approved");
    for (const id of ["Q-13", "Q-18"]) expect(body[PLAN], `plan ${id}`).toContain(id);
    // nothing calls a resolved question open, and nothing resolves or approximates an open one
    for (const d of ALL_DOCS)
      expect(body[d]!, d).not.toMatch(/open questions?\s*\*{0,2}Q-[1-4]\b/i);
    expect(adr).toContain("Q-5 to Q-12 are still open");
    expect(body.traceability).toContain("**Still open**");
    // the plan reflects every approved decision, the open ones it waits for, and the four required kinds of evidence
    for (const id of ["O-1", "O-2", "O-3", "O-4", "O-5", "O-6", "O-7", "Q-1", "Q-2", "Q-3", "Q-4"])
      expect(body[PLAN], `plan ${id}`).toContain(id);
    for (const id of ["Q-5", "Q-6", "Q-7", "Q-8", "Q-9", "Q-10", "Q-11", "Q-12"])
      expect(body[PLAN], `plan ${id}`).toContain(id);
    for (const word of [
      "typechecking",
      "Runtime integration",
      "Regression tests",
      "Interoperability verification",
    ])
      expect(body[PLAN], word).toContain(word);
    // each gate and each prerequisite is a ROW of its table, not a passing mention
    for (const id of ["G-1", "G-2", "G-3", "G-4", "G-5", "G-6", "PRE-1", "PRE-2", "PRE-3"])
      expect(body[PLAN], id).toMatch(new RegExp(`^\\| ${id}\\s+\\|`, "m"));
    expect(adr).toContain("PRE-1");
    expect(body["specification-v1"]).toContain("PRE-1");
  });

  it("the Phase 3 plan assigns every gap of traceability.md to a work package", () => {
    const gaps = [...body.traceability!.matchAll(/^\|\s*GAP-(\d+)\s/gm)].map((m) => Number(m[1]));
    expect(gaps.length).toBe(23);
    const covered = new Set<number>();
    // only the "Closes" cells of the work-package rows count, not a sentence that mentions the whole range
    const rows = body[PLAN]!.split("\n").filter((l) => /^\| WP-\d+\s+\|/.test(l));
    expect(rows).toHaveLength(8);
    for (const m of rows.join("\n").matchAll(/GAP-(\d+)(?: to GAP-(\d+))?/g)) {
      const from = Number(m[1]);
      const to = m[2] ? Number(m[2]) : from;
      for (let n = from; n <= to; n++) covered.add(n);
    }
    expect(gaps.filter((n) => !covered.has(n))).toEqual([]);
    for (const wp of [1, 2, 3, 4, 5, 6, 7, 8]) expect(rows.join("\n")).toContain(`| WP-${wp} `);
  });

  it("the examples folder holds exactly the three contracts and their twins", () => {
    expect(readdirSync(new URL(`${CONTRACTS}/examples/`, root)).sort()).toEqual(
      EXAMPLES.flatMap((n) => [`${n}.apixa.json`, `${n}.apixa.yaml`]).sort(),
    );
  });

  it("ADR 009 points at the specification and keeps its accepted status", () => {
    const adr = text("docs/decisions/009-universal-api-contracts.md");
    expect(adr).toContain("docs/contracts");
    expect(adr).toMatch(/Status: \*\*accepted for the initial M1 profile; spike only\.\*\*/);
    expect(adr).toContain("RFC 8785");
  });
});

/* ------------------------------------------------------------------------------------------------------------- */
describe("canonical JSON is RFC 8785 (CAN-1 to CAN-7)", () => {
  it("serializes numbers and strings as RFC 8785 requires (CAN-4, CAN-5)", () => {
    expect(jcs([0, -0, 1.0, 1e21, 1e-7, 0.1 + 0.2, 2 ** 53])).toBe(
      "[0,0,1,1e+21,1e-7,0.30000000000000004,9007199254740992]",
    );
    expect(jcs('\u0001\u001f\b\t\n\f\r"\\é\u{1F600}\u007f\u2028')).toBe(
      '"\\u0001\\u001f\\b\\t\\n\\f\\r\\"\\\\é😀\u007f\u2028"',
    );
    expect(() => jcs(Number.NaN)).toThrow();
  });

  it("has no insignificant whitespace and does not depend on the authoring key order (CAN-3, CAN-6)", () => {
    expect(jcs({ b: [1, { d: 4, c: 3 }], a: null })).toBe('{"a":null,"b":[1,{"c":3,"d":4}]}');
    const a = example("store");
    const reversed = JSON.parse(JSON.stringify(a, (_k, v) => v));
    const rev = (n: any): any =>
      Array.isArray(n)
        ? n.map(rev)
        : n && typeof n === "object"
          ? Object.fromEntries(
              Object.keys(n)
                .reverse()
                .map((k) => [k, rev(n[k])]),
            )
          : n;
    expect(jcs(rev(reversed))).toBe(jcs(a));
  });

  it("GAP-14: an object that mixes integer-like keys with others is still sorted as RFC 8785 says (CAN-2)", () => {
    // JavaScript enumerates integer-like keys first, whatever order an object was built in.
    const statuses = { "404": 1, "2XX": 2, "200": 3, default: 4, "10": 5, "9": 6 };
    expect(canonicalize({ responses: statuses })).toBe(
      '{"responses":{"10":5,"200":3,"2XX":2,"404":1,"9":6,"default":4}}',
    );
    for (const name of ["store", "edge"]) {
      const doc = JSON.parse(text(`tests/contract-spike/fixtures/${name}.apixa.json`));
      expect(canonicalize(doc), name).toBe(jcs(doc));
    }
  });

  it("FMT-19 (fact the rule rests on): JSON.parse keeps the LAST duplicate member silently", () => {
    expect(JSON.parse('{"a":1,"a":2}')).toEqual({ a: 2 });
  });
});

/* ------------------------------------------------------------------------------------------------------------- */
/* The behaviors the specification claims, on a minimal document.                                                 */
/* ------------------------------------------------------------------------------------------------------------- */
const min = (): any => ({
  openapi: "3.1.0",
  info: { title: "T", version: "1.0.0" },
  servers: [{ url: "https://x.test" }],
  paths: {
    "/things": {
      get: {
        operationId: "listThings",
        responses: {
          "200": {
            description: "ok",
            content: {
              "application/json": {
                schema: { type: "array", maxItems: 10, items: { type: "string", maxLength: 5 } },
              },
            },
          },
        },
        "x-apixa": { resource: "things", builtin: "getAll" },
      },
    },
  },
  "x-apixa": { profile: "1.0.0", resources: { things: { path: "/things" } } },
});
const get = (d: any) => d.paths["/things"].get;
const codes = (doc: unknown, extra: object = {}) =>
  validateProfile(doc, { ...options, ...extra }).map((d) => d.code);
const planCodes = (doc: unknown) => planContract(doc, planOptions).diagnostics.map((d) => d.code);
const withSchema = (schema: any) => {
  const d = min();
  d.components = { schemas: { A: schema } };
  return d;
};
const S = { type: "string", maxLength: 3 };

type Pin = [id: string, label: string, make: () => any, expectation: "none" | string[]];
const make = (f: (d: any) => void) => (): any => {
  const d = min();
  f(d);
  return d;
};

/** The extension locations of specification-v1.md 2.5 (EXT-1): where a vendor extension is valid in the specification. */
const EXT_LOCATIONS: Record<string, (d: any) => void> = {
  document: (d) => (d["x-v"] = 1),
  info: (d) => (d.info["x-v"] = 1),
  server: (d) => (d.servers[0]["x-v"] = 1),
  tag: (d) => (d.tags = [{ name: "a", "x-v": 1 }]),
  paths: (d) => (d.paths["x-v"] = 1),
  "path-item": (d) => (d.paths["/things"]["x-v"] = 1),
  operation: (d) => (get(d)["x-v"] = 1),
  parameter: (d) => (get(d).parameters = [{ name: "q", in: "query", schema: S, "x-v": 1 }]),
  "request-body": (d) => {
    d.paths["/things"].post = {
      operationId: "mk",
      requestBody: {
        "x-v": 1,
        content: {
          "application/json": { schema: { type: "object", additionalProperties: false } },
        },
      },
      responses: { "201": { description: "ok" } },
      "x-apixa": { resource: "things", builtin: "create" },
    };
  },
  "media-type": (d) => (get(d).responses["200"].content["application/json"]["x-v"] = 1),
  responses: (d) => (get(d).responses["x-v"] = 1),
  response: (d) => (get(d).responses["200"]["x-v"] = 1),
  header: (d) => (d.components = { headers: { H: { schema: S, "x-v": 1 } } }),
  components: (d) => (d.components = { "x-v": 1 }),
  "security-scheme": (d) =>
    (d.components = { securitySchemes: { b: { type: "http", scheme: "bearer", "x-v": 1 } } }),
  "oauth-flows": (d) =>
    (d.components = {
      securitySchemes: {
        o: {
          type: "oauth2",
          flows: { clientCredentials: { tokenUrl: "https://x/t", scopes: {} }, "x-v": 1 },
        },
      },
    }),
  "oauth-flow": (d) =>
    (d.components = {
      securitySchemes: {
        o: {
          type: "oauth2",
          flows: { clientCredentials: { tokenUrl: "https://x/t", scopes: {}, "x-v": 1 } },
        },
      },
    }),
  schema: (d) =>
    (d.components = { schemas: { A: { type: "object", properties: { a: { ...S, "x-v": 1 } } } } }),
  contact: (d) => (d.info.contact = { name: "n", "x-v": 1 }),
  license: (d) => (d.info.license = { name: "MIT", "x-v": 1 }),
  "server-variable": (d) => (d.servers[0].variables = { v: { default: "a", "x-v": 1 } }),
  "schema-external-docs": (d) =>
    (d.components = { schemas: { A: { ...S, externalDocs: { url: "https://x", "x-v": 1 } } } }),
  "schema-xml": (d) => (d.components = { schemas: { A: { ...S, xml: { name: "a", "x-v": 1 } } } }),
  "schema-discriminator": (d) =>
    (d.components = {
      schemas: {
        A: {
          oneOf: [{ $ref: "#/components/schemas/B" }],
          discriminator: { propertyName: "k", "x-v": 1 },
        },
        B: { type: "object", additionalProperties: false },
      },
    }),
};

const PINS: Pin[] = [
  ["baseline", "the minimal document is clean", min, "none"],
  // ---- DOC-1, VER-12, VER-17..19
  ["DOC-1", "3.1.9 is read like 3.1.0", make((d) => (d.openapi = "3.1.9")), "none"],
  ["DOC-1", "3.1 (no patch) is rejected", make((d) => (d.openapi = "3.1")), ["APX001"]],
  ["DOC-1", "3.1.0-rc1 is rejected", make((d) => (d.openapi = "3.1.0-rc1")), ["APX001"]],
  ["VER-18", "3.0.3 is rejected", make((d) => (d.openapi = "3.0.3")), ["APX001"]],
  ["VER-19", "3.2 `$self` is rejected", make((d) => (d.$self = "https://x")), ["APX004"]],
  [
    "VER-19",
    "3.2 `QUERY` method is rejected",
    make((d) => (d.paths["/things"].query = get(d))),
    ["APX004"],
  ],
  [
    "VER-19",
    "3.2 `in: querystring` is rejected",
    make((d) => (get(d).parameters = [{ name: "q", in: "querystring", schema: S }])),
    ["APX030"],
  ],
  // ---- DOC-2, DOC-3, DOC-10, DOC-11, OPS-6
  // GAP-19 (Q-1): vendor extensions are accepted and preserved. See EXT_LOCATIONS below.
  [
    "GAP-19",
    "a vendor extension at the document is accepted",
    make((d) => (d["x-other"] = 1)),
    "none",
  ],
  [
    "GAP-19",
    "a vendor extension on an operation is accepted",
    make((d) => (get(d)["x-other"] = 1)),
    "none",
  ],
  [
    "GAP-19",
    "a vendor extension in a schema is accepted",
    () => withSchema({ ...S, "x-other": 1 }),
    "none",
  ],
  ["DOC-2", "webhooks", make((d) => (d.webhooks = {})), ["APX004"]],
  [
    "DOC-2",
    "document externalDocs",
    make((d) => (d.externalDocs = { url: "https://x" })),
    ["APX004"],
  ],
  [
    "GAP-21",
    "jsonSchemaDialect with one of the two identifiers is accepted (DOC-12)",
    make((d) => (d.jsonSchemaDialect = "https://spec.openapis.org/oas/3.1/dialect/base")),
    "none",
  ],
  ["DOC-3", "info missing", make((d) => delete d.info), ["APX004"]],
  ["DOC-3", "paths missing", make((d) => delete d.paths), ["APX004"]],
  ["DOC-10", "servers on a path item", make((d) => (d.paths["/things"].servers = [])), ["APX004"]],
  [
    "DOC-11",
    "tag externalDocs",
    make((d) => (d.tags = [{ name: "a", externalDocs: { url: "https://x" } }])),
    ["APX004"],
  ],
  [
    "DOC-11",
    "an operation may name an undeclared tag",
    make((d) => (get(d).tags = ["undeclared"])),
    "none",
  ],
  [
    "OPS-6",
    "operation externalDocs",
    make((d) => (get(d).externalDocs = { url: "https://x" })),
    ["APX004"],
  ],
  ["OPS-6", "trace", make((d) => (d.paths["/things"].trace = {})), ["APX004"]],
  [
    "OPS-6",
    "a path item $ref",
    make((d) => (d.paths["/other"] = { $ref: "#/paths/~1things" })),
    ["APX004"],
  ],
  [
    "XA-20",
    "execution policy under x-apixa",
    make((d) => (get(d)["x-apixa"].retry = 3)),
    ["APX004"],
  ],
  // ---- SCH-*
  [
    "GAP-21",
    "$schema = the OAS dialect id is accepted at a root (SCH-1)",
    () => withSchema({ ...S, $schema: "https://spec.openapis.org/oas/3.1/dialect/base" }),
    "none",
  ],
  [
    "SCH-2",
    "$schema = 2020-12 is accepted",
    () => withSchema({ ...S, $schema: "https://json-schema.org/draft/2020-12/schema" }),
    "none",
  ],
  ...["$id", "$anchor", "$dynamicRef", "$dynamicAnchor", "$vocabulary"].map((k): Pin => [
    "SCH-11",
    `schema keyword ${k}`,
    () => withSchema({ ...S, [k]: "x" }),
    ["APX004"],
  ]),
  [
    "SCH-5",
    "#/$defs/x is rejected",
    () => withSchema({ type: "object", $defs: { B: S }, properties: { b: { $ref: "#/$defs/B" } } }),
    ["APX006"],
  ],
  [
    "SCH-5",
    "the full pointer into $defs is accepted",
    () =>
      withSchema({
        type: "object",
        $defs: { B: S },
        properties: { b: { $ref: "#/components/schemas/A/$defs/B" } },
      }),
    "none",
  ],
  ["SCH-16", "nullable: true", () => withSchema({ ...S, nullable: true }), ["APX004"]],
  [
    "SCH-16",
    "type [T, null] and anyOf with null are accepted",
    () =>
      withSchema({
        type: "object",
        properties: {
          a: { type: ["string", "null"], maxLength: 3 },
          b: { anyOf: [S, { type: "null" }] },
        },
      }),
    "none",
  ],
  [
    "SCH-3",
    "draft-07 tuple items array",
    () => withSchema({ type: "array", maxItems: 2, items: [S] }),
    ["APX004"],
  ],
  ["SCH-3", "an unknown keyword", () => withSchema({ ...S, banana: 1 }), ["APX004"]],
  [
    "CMP-2",
    "an unreferenced component is still validated",
    make(
      (d) =>
        (d.components = {
          schemas: { Unused: { type: "array", items: { ...S, readOnly: true } } },
        }),
    ),
    ["APX081"],
  ],
  [
    "CMP-1",
    "components.examples is rejected",
    make((d) => (d.components = { examples: {} })),
    ["APX004"],
  ],
  [
    "GAP-22",
    "a schema name with '-' is accepted and mangled to User_Id (CMP-3)",
    make((d) => (d.components = { schemas: { "User-Id": S } })),
    "none",
  ],
  [
    "CMP-3",
    "a parameter component named with '-' is accepted (names of other component kinds are not restricted)",
    make(
      (d) => (d.components = { parameters: { "User-Id": { name: "q", in: "query", schema: S } } }),
    ),
    "none",
  ],
  // ---- servers (planner)
  // ---- PAR-*
  ...["Accept", "Content-Type", "Authorization"].map((h): Pin => [
    "PAR-20",
    `header parameter ${h} is accepted and ignored`,
    make((d) => (get(d).parameters = [{ name: h, in: "header", schema: { type: "string" } }])),
    "none",
  ]),
  [
    "PAR-21",
    "any other header parameter is rejected",
    make(
      (d) => (get(d).parameters = [{ name: "X-Tenant", in: "header", schema: { type: "string" } }]),
    ),
    ["APX031"],
  ],
  [
    "PAR-15",
    "style: form with explode: true is accepted",
    make(
      (d) =>
        (get(d).parameters = [
          {
            name: "s",
            in: "query",
            style: "form",
            explode: true,
            schema: { type: "array", maxItems: 3, items: S },
          },
        ]),
    ),
    "none",
  ],
  [
    "PAR-13",
    "a builtin needs the path variable `id`",
    make((d) => {
      d.paths["/things/{thingId}"] = {
        parameters: [{ name: "thingId", in: "path", required: true, schema: { type: "integer" } }],
        get: {
          operationId: "getThing",
          responses: { "200": { description: "ok" } },
          "x-apixa": { resource: "things", builtin: "getById" },
        },
      };
    }),
    ["APX022"],
  ],
  // ---- BOD-*
  [
    "BOD-1",
    "application/vnd.api+json request body is rejected",
    make((d) => {
      d.paths["/things"].post = {
        operationId: "mk",
        requestBody: {
          content: {
            "application/vnd.api+json": { schema: { type: "object", additionalProperties: false } },
          },
        },
        responses: { "201": { description: "ok" } },
        "x-apixa": { resource: "things", builtin: "create" },
      };
    }),
    ["APX041"],
  ],
  [
    "BOD-1",
    "`Application/JSON; charset=utf-8` is application/json",
    make((d) => {
      d.paths["/things"].post = {
        operationId: "mk",
        requestBody: {
          content: {
            "Application/JSON; charset=utf-8": {
              schema: { type: "object", additionalProperties: false },
            },
          },
        },
        responses: { "201": { description: "ok" } },
        "x-apixa": { resource: "things", builtin: "create" },
      };
    }),
    "none",
  ],
  [
    "BOD-3",
    "a DELETE may carry a body",
    make((d) => {
      d.paths["/things"].delete = {
        operationId: "wipe",
        requestBody: {
          content: {
            "application/json": { schema: { type: "object", additionalProperties: false } },
          },
        },
        responses: { "204": { description: "ok" } },
        "x-apixa": { resource: "things", name: "wipe" },
      };
    }),
    "none",
  ],
  [
    "BOD-6",
    "requestBody $ref to requestBodies",
    make((d) => {
      d.components = {
        requestBodies: {
          B: {
            content: {
              "application/json": { schema: { type: "object", additionalProperties: false } },
            },
          },
        },
      };
      d.paths["/things"].post = {
        operationId: "mk",
        requestBody: { $ref: "#/components/requestBodies/B" },
        responses: { "201": { description: "ok" } },
        "x-apixa": { resource: "things", builtin: "create" },
      };
    }),
    "none",
  ],
  // ---- RSP-*
  ...["2xx", "1XX", "3XX", "600", "20"].map((s): Pin => [
    "RSP-1",
    `status ${s}`,
    make((d) => (get(d).responses[s] = { description: "x" })),
    ["APX050"],
  ]),
  ...["4XX", "5XX", "default", "404", "503"].map((s): Pin => [
    "RSP-1",
    `status ${s} is accepted`,
    make((d) => (get(d).responses[s] = { description: "x" })),
    "none",
  ]),
  [
    "RSP-6",
    "response links are rejected",
    make((d) => (get(d).responses["200"].links = {})),
    ["APX004"],
  ],
  // ---- SEC-*
  [
    "SEC-7",
    "security [{}] (anonymous allowed) is accepted",
    make((d) => {
      d.components = { securitySchemes: { b: { type: "http", scheme: "bearer" } } };
      get(d).security = [{}, { b: [] }];
    }),
    "none",
  ],
  [
    "SEC-10",
    "OpenID Connect scopes are not checked",
    make((d) => {
      d.components = {
        securitySchemes: {
          o: {
            type: "openIdConnect",
            openIdConnectUrl: "https://x/.well-known/openid-configuration",
          },
        },
      };
      get(d).security = [{ o: ["whatever"] }];
    }),
    "none",
  ],
  [
    "SEC-10",
    "role names on a bearer scheme are not checked",
    make((d) => {
      d.components = { securitySchemes: { b: { type: "http", scheme: "bearer" } } };
      get(d).security = [{ b: ["admin"] }];
    }),
    "none",
  ],
  [
    "SEC-10",
    "an OAuth scope no flow declares",
    make((d) => {
      d.components = {
        securitySchemes: {
          o: {
            type: "oauth2",
            flows: { clientCredentials: { tokenUrl: "https://x/t", scopes: { a: "A" } } },
          },
        },
      };
      get(d).security = [{ o: ["b"] }];
    }),
    ["APX061"],
  ],
  // ---- XA-*
  [
    "XA-3",
    "profile 1.0.0-rc.1 is rejected",
    make((d) => (d["x-apixa"].profile = "1.0.0-rc.1")),
    ["APX073"],
  ],
  [
    "XA-15",
    "x-apixa.resource must be a string",
    make((d) => (get(d)["x-apixa"] = { resource: 5 })),
    ["APX021"],
  ],
  [
    "XA-14",
    "a plain OpenAPI document (no x-apixa) is not a contract",
    make((d) => {
      delete d["x-apixa"];
      delete get(d)["x-apixa"];
    }),
    ["APX021"],
  ],
  [
    "XA-21",
    "envelope unwrap is carried with a warning",
    make((d) => (d["x-apixa"].resources.things.envelope = { unwrap: "data" })),
    ["APX070"],
  ],
  [
    "XA-26",
    "pagination is carried with a warning",
    make(
      (d) =>
        (d["x-apixa"].resources.things.pagination = {
          strategy: "cursor",
          params: { cursor: "cursor", pageSize: "limit" },
          fields: { data: "items", nextCursor: "nextCursor" },
          maxPageSize: 100,
        }),
    ),
    ["APX070"],
  ],
  [
    "XA-26",
    "Core's `page` field path is not in the pagination vocabulary",
    make(
      (d) =>
        (d["x-apixa"].resources.things.pagination = { strategy: "page", fields: { page: "page" } }),
    ),
    ["APX004"],
  ],
  [
    "XA-13",
    "an unused resource is a warning",
    make((d) => (d["x-apixa"].resources.ghost = { path: "/ghost" })),
    ["APX072"],
  ],
  // ---- closed gaps: where the Phase 1 spike was looser than the specification
  ["GAP-1", "info.title is required", make((d) => delete d.info.title), ["APX004"]],
  [
    "GAP-1",
    "info.version must be a string (a YAML 1.0 is a number)",
    make((d) => (d.info.version = 1)),
    ["APX004"],
  ],
  [
    "GAP-2",
    'required: "yes" is refused, never coerced',
    make((d) => (get(d).parameters = [{ name: "q", in: "query", required: "yes", schema: S }])),
    ["APX004"],
  ],
  ["GAP-2", 'deprecated: "yes" is refused', make((d) => (get(d).deprecated = "yes")), ["APX004"]],
  ["GAP-3", "responses: {} is refused", make((d) => (get(d).responses = {})), ["APX004"]],
  [
    "GAP-4",
    "a response needs a description",
    make((d) => delete get(d).responses["200"].description),
    ["APX004"],
  ],
  [
    "GAP-4",
    "a response description must be a string",
    make((d) => (get(d).responses["200"].description = 5)),
    ["APX004"],
  ],
  [
    "GAP-5",
    "builtin together with name is refused",
    make((d) => (get(d)["x-apixa"] = { resource: "things", builtin: "getAll", name: "foo" })),
    ["APX022"],
  ],
  [
    "GAP-6",
    "idKey __proto__ is refused",
    make((d) => (d["x-apixa"].resources.things.idKey = "__proto__")),
    ["APX071"],
  ],
  [
    "GAP-8",
    "an unknown OAuth flow name is refused",
    make(
      (d) =>
        (d.components = {
          securitySchemes: { o: { type: "oauth2", flows: { banana: { scopes: {} } } } },
        }),
    ),
    ["APX060"],
  ],
  [
    "GAP-8",
    "an empty oauth2 flows object is refused",
    make((d) => (d.components = { securitySchemes: { o: { type: "oauth2", flows: {} } } })),
    ["APX060"],
  ],
  [
    "GAP-8",
    "an unknown http scheme is accepted: SEC-4 only says SHOULD",
    make((d) => (d.components = { securitySchemes: { o: { type: "http", scheme: "banana" } } })),
    "none",
  ],
  [
    "GAP-9",
    "envelope unwrap: 5 is refused",
    make((d) => (d["x-apixa"].resources.things.envelope = { unwrap: 5 })),
    ["APX071"],
  ],
  [
    "GAP-9",
    "pagination with nonsense values is refused",
    make(
      (d) =>
        (d["x-apixa"].resources.things.pagination = {
          strategy: "banana",
          pageBase: 2,
          maxPageSize: -5,
        }),
    ),
    ["APX071"],
  ],
  ["GAP-10", "x-apixa.profile is required", make((d) => delete d["x-apixa"].profile), ["APX073"]],
  [
    "GAP-11",
    "a resource path with an empty segment can hold no operation, so the operation is refused",
    make((d) => (d["x-apixa"].resources.things.path = "/things//x")),
    ["APX021"],
  ],
  [
    "GAP-12",
    "a delete builtin with a request body is refused",
    make((d) => {
      d.paths["/things/{id}"] = {
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
        delete: {
          operationId: "deleteThing",
          requestBody: {
            content: {
              "application/json": { schema: { type: "object", additionalProperties: false } },
            },
          },
          responses: { "204": { description: "ok" } },
          "x-apixa": { resource: "things", builtin: "delete" },
        },
      };
    }),
    ["APX022"],
  ],
  [
    "GAP-12",
    "a getAll builtin that returns an object is accepted: XA-19 documents that it is not checked",
    make(
      (d) =>
        (get(d).responses["200"].content["application/json"].schema = {
          type: "object",
          additionalProperties: false,
        }),
    ),
    "none",
  ],
  [
    "GAP-13",
    "a nullable query parameter type is refused",
    make(
      (d) =>
        (get(d).parameters = [
          { name: "q", in: "query", schema: { type: ["string", "null"], maxLength: 3 } },
        ]),
    ),
    ["APX033"],
  ],
  // ---- Q-1 (EXT-*)
  [
    "EXT-4",
    "x-apixa on a path item is rejected",
    make((d) => (d.paths["/things"]["x-apixa"] = {})),
    ["APX004"],
  ],
  [
    "EXT-4",
    "x-apixa on a parameter is rejected",
    make((d) => (get(d).parameters = [{ name: "q", in: "query", schema: S, "x-apixa": {} }])),
    ["APX004"],
  ],
  [
    "EXT-4",
    "a key that begins x-apixa- is rejected at the document",
    make((d) => (d["x-apixa-flag"] = 1)),
    ["APX004"],
  ],
  [
    "EXT-4",
    "a key that begins x-apixa- is rejected on an operation",
    make((d) => (get(d)["x-apixa-flag"] = 1)),
    ["APX004"],
  ],
  [
    "EXT-5",
    "an x- key inside the document x-apixa is rejected",
    make((d) => (d["x-apixa"]["x-v"] = 1)),
    ["APX004"],
  ],
  [
    "EXT-5",
    "an x- key inside a resource is rejected",
    make((d) => (d["x-apixa"].resources.things["x-v"] = 1)),
    ["APX004"],
  ],
  [
    "EXT-5",
    "an x- key inside an operation x-apixa is rejected",
    make((d) => (get(d)["x-apixa"]["x-v"] = 1)),
    ["APX004"],
  ],
  [
    "EXT-5",
    "an x- key inside envelope is rejected",
    make((d) => (d["x-apixa"].resources.things.envelope = { unwrap: "data", "x-v": 1 })),
    ["APX004"],
  ],
  [
    "EXT-5",
    "an x- key inside pagination is rejected",
    make((d) => (d["x-apixa"].resources.things.pagination = { strategy: "cursor", "x-v": 1 })),
    ["APX004"],
  ],
  [
    "EXT-2",
    "an execution-policy key inside an extension value is rejected (decision Q-13)",
    make((d) => (d["x-v"] = { retry: 3 })),
    ["APX004"],
  ],
  [
    "EXT-2",
    "a prototype-poisoning key inside an extension value is rejected (DAT-2 applies at any depth)",
    make((d) => (d["x-v"] = JSON.parse('{"a":{"__proto__":1}}'))),
    ["APX003"],
  ],
  ...Object.entries(EXT_LOCATIONS).map(([location, mutate]): Pin => [
    "GAP-19",
    `a vendor extension is accepted at the extension location ${location}`,
    make(mutate),
    "none",
  ]),
  // ---- Q-4 (SCH-1, SCH-2, DOC-12): dialects
  [
    "GAP-21",
    "$schema in a subschema is refused (SCH-2)",
    () =>
      withSchema({
        type: "object",
        properties: { a: { ...S, $schema: "https://json-schema.org/draft/2020-12/schema" } },
      }),
    ["APX080"],
  ],
  [
    "GAP-21",
    "$schema is accepted in a parameter schema, which is a root",
    make(
      (d) =>
        (get(d).parameters = [
          {
            name: "q",
            in: "query",
            schema: { ...S, $schema: "https://json-schema.org/draft/2020-12/schema" },
          },
        ]),
    ),
    "none",
  ],
  [
    "SCH-2",
    "$schema with a trailing # is not the identifier (exact match)",
    () => withSchema({ ...S, $schema: "https://json-schema.org/draft/2020-12/schema#" }),
    ["APX080"],
  ],
  [
    "SCH-2",
    "$schema draft-07 is rejected",
    () => withSchema({ ...S, $schema: "http://json-schema.org/draft-07/schema#" }),
    ["APX080"],
  ],
  [
    "SCH-2",
    "$schema in another case is rejected",
    () => withSchema({ ...S, $schema: "https://JSON-schema.org/draft/2020-12/schema" }),
    ["APX080"],
  ],
  // ---- Q-2 (NAM-*): Core safety words are rejected; every other valid name is mangled
  ...CORE_SAFETY.map((word): Pin => [
    "NAM-2",
    `operationId ${word} is rejected`,
    make((d) => (get(d).operationId = word)),
    ["APX020"],
  ]),
  ...CORE_SAFETY.map((word): Pin => [
    "NAM-2",
    `x-apixa.name ${word} is rejected`,
    make((d) => (get(d)["x-apixa"] = { resource: "things", name: word })),
    ["APX023"],
  ]),
  ...CORE_SAFETY.map((word): Pin => [
    "NAM-2",
    `resource ${word} is rejected (APX003 for the keys that poison prototypes, APX023 for preset)`,
    make((d) => {
      d["x-apixa"].resources = JSON.parse(
        `{"things":{"path":"/things"},${JSON.stringify(word)}:{"path":"/other"}}`,
      );
    }),
    [word === "preset" ? "APX023" : "APX003"],
  ]),
  ...CORE_SAFETY.map((word): Pin => [
    "NAM-2",
    `component schema ${word} is rejected (APX003 for the keys that poison prototypes, APX023 for preset)`,
    make((d) => {
      d.components = JSON.parse(
        `{"schemas":{${JSON.stringify(word)}:{"type":"string","maxLength":3}}}`,
      );
    }),
    [word === "preset" ? "APX023" : "APX003"],
  ]),
  [
    "GAP-22",
    "operationId list-users is accepted (list_users)",
    make((d) => (get(d).operationId = "list-users")),
    "none",
  ],
  [
    "GAP-22",
    "operationId a.b is accepted (a_b)",
    make((d) => (get(d).operationId = "a.b")),
    "none",
  ],
  [
    "GAP-22",
    "operationId 2fa is accepted (_2fa)",
    make((d) => (get(d).operationId = "2fa")),
    "none",
  ],
  [
    "GAP-22",
    "operationId class is accepted (class_)",
    make((d) => (get(d).operationId = "class")),
    "none",
  ],
  [
    "GAP-22",
    "x-apixa.name a.b is accepted (a_b)",
    make((d) => (get(d)["x-apixa"] = { resource: "things", name: "a.b" })),
    "none",
  ],
  [
    "GAP-22",
    "a resource named my-users is accepted (my_users); the warning is that nothing uses it",
    make((d) => (d["x-apixa"].resources["my-users"] = { path: "/my-users" })),
    ["APX072"],
  ],
  [
    "GAP-22",
    "a schema named User.Address is accepted (User_Address)",
    make((d) => (d.components = { schemas: { "User.Address": S } })),
    "none",
  ],
  [
    "GAP-22",
    "a schema named class is accepted (class_)",
    make((d) => (d.components = { schemas: { class: S } })),
    "none",
  ],
  [
    "GAP-22",
    "a schema named S is accepted (S_)",
    make((d) => (d.components = { schemas: { S } })),
    "none",
  ],
  [
    "GAP-22",
    "two names that mangle to one are refused",
    make((d) => {
      d.components = { schemas: { "a-b": S, a_b: S } };
    }),
    ["APX025"],
  ],
];

describe("the behaviors the specification claims", () => {
  it.each(PINS)("%s: %s", (_id, _label, build, expectation) => {
    const found = codes(build());
    if (expectation === "none") expect(found).toEqual([]);
    else for (const code of expectation) expect(found).toContain(code);
  });

  it("a rule that says `none` for a document that really is clean also leaves the planner happy", () => {
    expect(planContract(min(), planOptions).plan).toBeDefined();
  });

  it("DOC-8: servers[0] must be a concrete http(s) URL; further entries may have variables (planner)", () => {
    const none = min();
    delete none.servers;
    expect(planCodes(none)).toContain("APX093");
    const relative = min();
    relative.servers = [{ url: "/v1" }];
    expect(planCodes(relative)).toContain("APX093");
    const variable = min();
    variable.servers = [{ url: "https://{h}.x", variables: { h: { default: "a" } } }];
    expect(planCodes(variable)).toContain("APX093");
    const second = min();
    second.servers.push({ url: "https://{h}.x", variables: { h: { default: "a" } } });
    expect(planCodes(second)).toEqual([]);
    expect(planContract(second, planOptions).plan!.servers).toHaveLength(2);
  });

  it("GAP-3: a missing `responses` is a diagnostic, for the reader and the planner alike (OPS-11)", () => {
    const d = min();
    delete get(d).responses;
    for (const found of [validateProfile(d, options), planContract(d, planOptions).diagnostics])
      expect(errorsOf(found).map((x) => [x.code, x.path])).toEqual([
        ["APX004", "$.paths./things.get.responses"],
      ]);
  });

  it("GAP-7: a field next to an object $ref is refused instead of ignored (PAR-6)", () => {
    const d = min();
    d.components = {
      parameters: { Q: { name: "q", in: "query", required: false, schema: S } },
      responses: { R: { description: "r" } },
      requestBodies: { B: { content: { "application/json": { schema: { type: "object" } } } } },
      headers: { H: { schema: S } },
    };
    get(d).parameters = [{ $ref: "#/components/parameters/Q" }];
    get(d).responses["404"] = { $ref: "#/components/responses/R" };
    get(d).responses["200"].headers = { H: { $ref: "#/components/headers/H" } };
    expect(errorsOf(validateProfile(d, options))).toEqual([]);
    for (const holder of [
      get(d).parameters[0],
      get(d).responses["404"],
      get(d).responses["200"].headers.H,
    ]) {
      holder.required = true;
      expect(codes(d)).toContain("APX004");
      delete holder.required;
    }
    // a schema is not a Reference Object: siblings of its $ref apply (SCH-7)
    const schema = withSchema({ $ref: "#/components/schemas/B", description: "d" });
    schema.components.schemas.B = S;
    expect(codes(schema)).toEqual([]);
  });

  it("GAP-17: a rejection of a document written for a newer profile says so (VER-9)", () => {
    const d = min();
    d["x-apixa"].profile = "1.4.12";
    expect(codes(d)).toEqual([]);
    get(d)["x-apixa"].futureThing = true;
    const message = () => validateProfile(d, options)[0]!.message;
    expect(message()).toContain("declares profile 1.4.12; this reader implements 1.1");
    d["x-apixa"].profile = "1.0.7";
    expect(message()).not.toContain("this reader implements");
  });

  it("OPS-9, SEC-8: summary, deprecated, tags and the effective security are carried in the plan", () => {
    const d = min();
    d.security = [{ b: [] }];
    d.components = { securitySchemes: { b: { type: "http", scheme: "bearer" } } };
    Object.assign(get(d), { summary: "List", deprecated: true, tags: ["t"] });
    const op = planContract(d, planOptions).plan!.resources[0]!.operations[0]!;
    expect(op).toMatchObject({
      summary: "List",
      deprecated: true,
      tags: ["t"],
      security: [{ b: [] }],
    });
    get(d).security = [];
    expect(planContract(d, planOptions).plan!.resources[0]!.operations[0]!.security).toEqual([]);
    delete d.security;
    delete get(d).security;
    expect(planContract(d, planOptions).plan!.resources[0]!.operations[0]!.security).toEqual([]);
  });

  it("PAR-11, PAR-17: a query validator is derived, a path validator never is; unknown query keys are allowed", () => {
    const d = min();
    d.paths["/things/{id}"] = {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
      get: {
        operationId: "getThing",
        parameters: [{ name: "q", in: "query", required: true, schema: S }],
        responses: { "200": { description: "ok" } },
        "x-apixa": { resource: "things", builtin: "getById" },
      },
    };
    const { plan } = planContract(d, planOptions);
    const derived = plan!.derived.map((x) => x.name);
    expect(derived).toContain("getThing_query");
    expect(derived.some((n) => /path|_id$/i.test(n))).toBe(false);
    const query = plan!.derived.find((x) => x.name === "getThing_query")!.schema;
    expect(query).toEqual({ type: "object", properties: { q: S }, required: ["q"] });
    expect(query.additionalProperties).toBeUndefined();
  });

  it("PAR-16: Core serializes an array as a repeated key by default", () => {
    expect(buildQueryString({ status: ["paid", "shipped"] })).toBe("?status=paid&status=shipped");
  });

  it("PAR-18 (why): Core omits a null query value by default, which a contract cannot express", () => {
    expect(buildQueryString({ a: null, b: "x" })).toBe("?b=x");
  });

  it("XA-23, XA-28: envelope and pagination reach the sidecar and NEVER the Core config", () => {
    const d = min();
    d["x-apixa"].resources.things.envelope = { unwrap: "data" };
    d["x-apixa"].resources.things.pagination = { strategy: "cursor" };
    const { plan, diagnostics } = planContract(d, planOptions);
    expect(diagnostics.filter((x) => x.severity === "warning").map((x) => x.code)).toEqual([
      "APX070",
      "APX070",
    ]);
    const module = emitApiModule(plan!, planOptions);
    const config =
      /export const specConfig = \{([\s\S]*?)\n\} as const satisfies ApiRootConfig;/.exec(
        module,
      )![1]!;
    expect(config).not.toMatch(/unwrap|pagination|envelope/);
    expect(module).toMatch(
      /export const contractResources = \{.*"envelope":\{"unwrap":"data"\}.*"pagination"/,
    );
  });

  it("XA-12: idKey is emitted into the Core configuration", () => {
    const d = min();
    d["x-apixa"].resources.things.idKey = "uuid";
    const module = emitApiModule(planContract(d, planOptions).plan!, planOptions);
    expect(module).toMatch(/idKey: "uuid"/);
  });

  it("ERR-2, ERR-3, DIA-3: diagnostics have one shape and path form", () => {
    const d = min();
    d.openapi = "3.2.0";
    delete get(d)["x-apixa"].resource;
    const found = errorsOf(validateProfile(d, options));
    expect(found.map((x) => x.path).sort()).toEqual([
      "$.openapi",
      "$.paths./things.get.x-apixa.resource",
    ]);
    for (const x of found) {
      expect(Object.keys(x).sort()).toEqual(["code", "message", "path", "pointer", "severity"]);
      expect(formatDiagnostic(x)).toBe(`ERROR ${x.code} ${x.path}: ${x.message}`);
    }
    // the path form is ambiguous for keys that contain a dot (O-5): `/v1.0/things` reads as segments `/v1`, `0/things`
    const dotted = min();
    dotted.paths["/v1.0/things"] = dotted.paths["/things"];
    delete dotted.paths["/things"];
    expect(validateProfile(dotted, options).map((x) => x.path)).toContain(
      "$.paths./v1.0/things.get",
    );
  });

  it("VER-12: openapi 3.1.0 and 3.1.2 give identical diagnostics", () => {
    const a = min();
    const b = min();
    b.openapi = "3.1.2";
    expect(validateProfile(a, options)).toEqual(validateProfile(b, options));
  });

  it("APX084 is an ERROR by default (the PROFILE_RULES table lists the opt-out severity)", () => {
    expect(PROFILE_RULES.APX084[0]).toBe("warning");
    const d = withSchema({ type: "string", format: "email" });
    const found = validateProfile(d, options).filter((x) => x.code === "APX084");
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((x) => x.severity === "error")).toBe(true);
    expect(errorsOf(validateProfile(d, { ...options, secure: false }))).toEqual([]);
  });

  it("externalDocs is allowed only inside a schema, and the resource is REQUIRED (the profile does not infer it)", () => {
    expect(codes(withSchema({ ...S, externalDocs: { url: "https://x" } }))).toEqual([]);
    expect(codes(make((d) => (d.externalDocs = { url: "https://x" }))())).toContain("APX004");
    const noResource = make((d) => delete get(d)["x-apixa"].resource)();
    expect(codes(noResource)).toContain("APX021");
  });

  it("GAP-18: components that no operation references obey every rule of what they are (CMP-2, CMP-9)", () => {
    const cookie = min();
    cookie.components = { parameters: { X: { name: "c", in: "cookie", schema: S } } };
    expect(codes(cookie)).toContain("APX030");
    const twoMedia = min();
    twoMedia.components = {
      responses: {
        X: {
          description: "x",
          content: { "application/json": { schema: S }, "application/xml": { schema: S } },
        },
      },
    };
    expect(codes(twoMedia)).toContain("APX053");
    const multipart = min();
    multipart.components = {
      requestBodies: {
        X: {
          content: {
            "multipart/form-data": { schema: { type: "object", additionalProperties: false } },
          },
        },
      },
    };
    expect(codes(multipart)).toContain("APX042");
    const header = min();
    header.components = { headers: { X: { schema: { ...S, format: "phone" } } } };
    expect(codes(header)).toContain("APX082");
    const scheme = min();
    scheme.components = { securitySchemes: { X: { type: "banana" } } };
    expect(codes(scheme)).toContain("APX060");
    const keys = min();
    keys.components = { parameters: { X: { name: "q", in: "query" } } };
    expect(codes(keys)).toContain("APX004");
  });

  it("GAP-11: no operation can use a resource path with an empty segment, whatever its own path is (XA-8)", () => {
    for (const path of ["/things", "/things//x", "/things//x/y"]) {
      const d = min();
      d["x-apixa"].resources.things.path = "/things//x";
      d.paths = { [path]: d.paths["/things"] };
      expect(errorsOf(validateProfile(d, options)).length, path).toBeGreaterThan(0);
    }
    // `/` is discouraged, not wrong: the operation at exactly `/` works
    const root = min();
    root["x-apixa"].resources.things.path = "/";
    root.paths = { "/": root.paths["/things"] };
    expect(codes(root)).toEqual([]);
  });
});

/* ------------------------------------------------------------------------------------------------------------- */
/* The approved decisions of 2026-12-16: reference algorithms, their vectors, and the package that implements them.   */
/* ------------------------------------------------------------------------------------------------------------- */
describe("name mangling (Q-2, NAM-1 to NAM-8): the reference algorithm and the vectors of specification-v1.md", () => {
  const spec = text(`${CONTRACTS}/specification-v1.md`);
  const block = /<!-- mangling:start -->\n([\s\S]*?)\n<!-- mangling:end -->/.exec(spec);
  const rows = [
    ...(block?.[1] ?? "").matchAll(/^\| `([^`]*)`\s*\| (?:`([^`]*)`|(rejected))\s*\|/gm),
  ].map((m) => ({ name: m[1]!, result: m[2], rejected: m[3] === "rejected" }));

  it("the vector table is present and every row is the result of the five steps", () => {
    expect(block, "mangling block").not.toBeNull();
    expect(rows.length).toBeGreaterThanOrEqual(20);
    for (const row of rows) {
      if (row.rejected) expect(() => mangle(row.name), row.name).toThrow(/NAM-[12]/);
      else expect(mangle(row.name), row.name).toBe(row.result);
      expect(packageMangle(row.name), `package: ${row.name}`).toBe(row.result);
    }
    // an empty name is NAM-1 (it cannot be written in a table cell)
    expect(() => mangle("")).toThrow("NAM-1");
  });

  it("the Core safety words are the first four entries of the reserved list, and are never mangled", () => {
    expect([...RESERVED_WORDS].slice(0, 4)).toEqual(CORE_SAFETY);
    for (const word of CORE_SAFETY) expect(() => mangle(word), word).toThrow("NAM-2");
    // the check also happens AFTER steps 2 and 3 (NAM-6 step 4)
    expect(() => mangle("_-proto__")).toThrow("NAM-2");
    expect(() => mangle("_.proto__")).toThrow("NAM-2");
    expect(() => mangle("pre.set")).not.toThrow(); // not the word `preset`
    expect(mangle("pre.set")).toBe("pre_set");
  });

  it("every other reserved word and every generated name gets a `_` suffix (NAM-3, NAM-6 step 5)", () => {
    for (const word of [...RESERVED_WORDS, ...GENERATED_IDENTIFIERS]) {
      if (CORE_SAFETY.includes(word)) continue;
      expect(mangle(word), word).toBe(`${word}_`);
    }
    expect(MANGLED_WORDS.size).toBe(RESERVED_WORDS.size + GENERATED_IDENTIFIERS.size - 4);
  });

  it("NAM-6 properties hold for every name over a small alphabet: valid output, idempotent, identity for identifiers", () => {
    const alphabet = ["a", "Z", "0", "_", ".", "-"];
    const names: string[] = [];
    const grow = (prefix: string, depth: number) => {
      if (prefix) names.push(prefix);
      if (depth > 0) for (const c of alphabet) grow(prefix + c, depth - 1);
    };
    grow("", 4);
    names.push(...RESERVED_WORDS, ...GENERATED_IDENTIFIERS, "list-users", "v1.users");
    let accepted = 0;
    for (const name of names) {
      let out: string;
      try {
        out = mangle(name);
      } catch {
        expect(packageMangle(name), name).toBeUndefined();
        continue; // NAM-2: only the Core safety words and their disguises
      }
      expect(packageMangle(name), name).toBe(out);
      accepted++;
      expect(out, name).toMatch(IDENTIFIER);
      expect(RESERVED_WORDS.has(out) && !MANGLED_WORDS.has(out), name).toBe(false);
      expect(MANGLED_WORDS.has(out), `${name} -> ${out} is still reserved or generated`).toBe(
        false,
      );
      expect(CORE_SAFETY.includes(out), name).toBe(false);
      expect(mangle(out), `${name} -> ${out} is not stable`).toBe(out);
      // a name that Phase 1 already accepts keeps its name
      if (IDENTIFIER.test(name) && !RESERVED_WORDS.has(name) && !GENERATED_IDENTIFIERS.has(name))
        expect(out, name).toBe(name);
    }
    expect(accepted).toBeGreaterThan(1000);
  });

  it("NAM-4: two names can mangle to one, which a generator must report (a-b and a_b, class and class_)", () => {
    expect(mangle("a-b")).toBe(mangle("a_b"));
    expect(mangle("a.b")).toBe(mangle("a-b"));
    expect(mangle("class")).toBe(mangle("class_"));
    expect(mangle("1")).toBe(mangle("_1"));
    expect(mangle("User-Id")).toBe("User_Id");
  });

  it("GAP-23: the generator emits one error schema per declared status, never a union (RSP-9 to RSP-12)", () => {
    const edge = JSON.parse(text("tests/contract-spike/fixtures/edge.apixa.json"));
    const { plan } = planContract(edge, planOptions);
    expect(plan!.derived.map((d) => d.name)).not.toContain("items_error");
    const module = emitApiModule(plan!, planOptions);
    expect(module).toMatch(/error: \{ 404: \w+Schema/);
    expect(module).not.toMatch(/error:\s*\w+Schema/);
  });

  it("GAP-22: a mangled name keeps the contract's name on the wire and in the sidecar (NAM-7)", () => {
    const d = min();
    d.components = { schemas: { "User-Id": S } };
    get(d).operationId = "list-things";
    get(d)["x-apixa"] = { resource: "things", name: "list.all" };
    const { plan, diagnostics } = planContract(d, planOptions);
    expect(diagnostics).toEqual([]);
    expect(plan!.names).toEqual({
      schemas: { User_Id: "User-Id" },
      resources: {},
      operations: { "things.list_all": "list.all" },
    });
    expect(plan!.resources[0]!.operations[0]).toMatchObject({
      name: "list_all",
      operationId: "list-things",
      path: "/things",
    });
    expect(emitApiModule(plan!, planOptions)).toContain('export type User_Id = S["User-Id"];');
  });

  it("GAP-22: a collision names both contract names and the shared one (NAM-4)", () => {
    const d = min();
    d.components = { schemas: { "a-b": S, a_b: S } };
    const found = validateProfile(d, options).find((x) => x.code === "APX025")!;
    for (const name of ['"a-b"', '"a_b"', " a_b "]) expect(found.message).toContain(name);
    expect(planContract(d, planOptions).plan).toBeUndefined();
  });
});

describe("RFC 6901 pointers (O-5, ERR-5, ERR-6): the reference implementation and the vectors of file-format.md", () => {
  // [segments of the location, the Phase 1 display path, the pointer]
  const VECTORS: [Segment[], string, string][] = [
    [[], "$", ""],
    [["openapi"], "$.openapi", "/openapi"],
    [
      ["paths", "/users/{id}", "get", "parameters", 0],
      "$.paths./users/{id}.get.parameters[0]",
      "/paths/~1users~1{id}/get/parameters/0",
    ],
    [["paths", "/v1.0/things", "get"], "$.paths./v1.0/things.get", "/paths/~1v1.0~1things/get"],
    [
      ["paths", "/things", "get", "responses", "200"],
      "$.paths./things.get.responses.200",
      "/paths/~1things/get/responses/200",
    ],
    [
      ["components", "schemas", "Item", "properties", "a~b"],
      "$.components.schemas.Item.properties.a~b",
      "/components/schemas/Item/properties/a~0b",
    ],
    [
      ["components", "schemas", "User", "properties", "__proto__"],
      "$.components.schemas.User.properties.__proto__",
      "/components/schemas/User/properties/__proto__",
    ],
  ];
  // an absent member: the display path names it, the pointer addresses the nearest existing ancestor (ERR-6)
  const ABSENT = {
    path: "$.x-apixa.profile",
    pointer: "/x-apixa",
    ancestor: ["x-apixa"] as Segment[],
  };
  const target = JSON.parse(
    `{"openapi":"3.1.0","paths":{"/users/{id}":{"get":{"parameters":[{}]}},"/v1.0/things":{"get":{}},` +
      `"/things":{"get":{"responses":{"200":{}}}}},"components":{"schemas":{"Item":{"properties":{"a~b":{}}},` +
      `"User":{"properties":{"__proto__":{}}}}},"x-apixa":{"resources":{}}}`,
  );

  it("the reference implementation reproduces every vector, and every pointer resolves in a document that holds the location", () => {
    for (const [segments, path, pointer] of VECTORS) {
      expect(displayPath(segments), path).toBe(path);
      expect(pointerOf(segments), path).toBe(pointer);
      expect(resolvePointer(target, pointer), `${pointer} resolves`).not.toBeUndefined();
    }
    for (const [segments, path, pointer] of VECTORS)
      // the display form cannot say which of two members a dot separates; the package reads it against the document
      if (segments.length) expect(pointerFromDisplay(target, path), path).toBe(pointer);
    expect(pointerFromDisplay(target, ABSENT.path)).toBe(ABSENT.pointer);
    expect(pointerOf(ABSENT.ancestor)).toBe(ABSENT.pointer);
    expect(resolvePointer(target, ABSENT.pointer)).toBeDefined();
    expect(resolvePointer(target, `${ABSENT.pointer}/profile`)).toBeUndefined(); // the member is absent
  });

  it("escapes `~` before `/` and decodes `~1` before `~0` (RFC 6901 section 3 and 4)", () => {
    expect(pointerOf(["a~1b"])).toBe("/a~01b");
    expect(pointerOf(["a/b"])).toBe("/a~1b");
    expect(pointerOf(["~/"])).toBe("/~0~1");
    expect(resolvePointer({ "~1": 1, "/": 2 }, "/~01")).toBe(1);
    expect(resolvePointer({ "~1": 1, "/": 2 }, "/~1")).toBe(2);
    expect(resolvePointer({ "": 3 }, "/")).toBe(3); // the empty key is the pointer "/"
    expect(resolvePointer([10, 20], "/1")).toBe(20);
  });

  it("file-format.md lists exactly these vectors", () => {
    const doc = text(`${CONTRACTS}/file-format.md`);
    const block = /<!-- pointers:start -->\n([\s\S]*?)\n<!-- pointers:end -->/.exec(doc);
    expect(block, "pointers block").not.toBeNull();
    const rows = [
      ...block![1]!.matchAll(/^\| `([^`]+)`[^|]*\|\s*(?:`([^`]*)`|\(the empty string\))\s*\|/gm),
    ].map((m) => [m[1]!, m[2] ?? ""] as const);
    expect(rows).toEqual([
      ...VECTORS.map(([, path, pointer]) => [path, pointer] as const),
      [ABSENT.path, ABSENT.pointer],
    ]);
  });

  it("GAP-20: every diagnostic carries the pointer of its value (ERR-5, ERR-6, DIA-5)", () => {
    const d = min();
    d.openapi = "3.2.0";
    const [found] = validateProfile(d, options);
    expect(found).toBeDefined();
    expect(found!.pointer).toBe("/openapi");
    // O-5: the display path is ambiguous, the pointer is not. A key with a dot and two nested keys read the same way.
    expect(displayPath(["paths", "/v1.0/things"])).toBe(displayPath(["paths", "/v1", "0/things"]));
    expect(pointerOf(["paths", "/v1.0/things"])).not.toBe(pointerOf(["paths", "/v1", "0/things"]));
    expect(displayPath(["a.b"])).toBe(displayPath(["a", "b"]));
    expect(pointerOf(["a.b"])).toBe("/a.b");
    expect(pointerOf(["a", "b"])).toBe("/a/b");
    // the display path of a real contract is ambiguous; its pointer is exact
    const dotted = min();
    dotted.paths["/v1.0/things"] = dotted.paths["/things"];
    delete dotted.paths["/things"];
    const outside = validateProfile(dotted, options).find(
      (x) => x.path === "$.paths./v1.0/things.get",
    );
    expect(outside!.pointer).toBe("/paths/~1v1.0~1things/get");
  });
});

describe("dialects (Q-4, SCH-1, SCH-2, SCH-22, DOC-12) and extensions (Q-1, EXT-1 to EXT-6): the specification documents", () => {
  const OAS = "https://spec.openapis.org/oas/3.1/dialect/base";
  const JSON_SCHEMA = "https://json-schema.org/draft/2020-12/schema";
  const reference = (value: unknown) => value === OAS || value === JSON_SCHEMA; // SCH-2: exact, case-sensitive

  it("the two identifiers are accepted as written and every variant is rejected (exact match)", () => {
    for (const ok of [OAS, JSON_SCHEMA]) expect(reference(ok)).toBe(true);
    for (const bad of [
      `${JSON_SCHEMA}#`,
      `${OAS}#`,
      JSON_SCHEMA.replace("https", "http"),
      JSON_SCHEMA.toUpperCase(),
      "http://json-schema.org/draft-07/schema#",
      "https://json-schema.org/draft/2019-09/schema",
      "",
      null,
      42,
    ])
      expect(reference(bad), String(bad)).toBe(false);
  });

  it("schema-reference.md names both identifiers, and no document names any other dialect as accepted", () => {
    const doc = text(`${CONTRACTS}/schema-reference.md`);
    expect(doc).toContain(`\`${OAS}\``);
    expect(doc).toContain(`\`${JSON_SCHEMA}\``);
    expect(doc).toContain("SCH-22");
    expect(text(`${CONTRACTS}/specification-v1.md`)).toContain("jsonSchemaDialect");
    expect([...DIALECT_IDS]).toEqual([OAS, JSON_SCHEMA]);
  });

  it("the extension-location table of specification-v1.md lists exactly the locations that the tests pin", () => {
    const doc = text(`${CONTRACTS}/specification-v1.md`);
    const block = /<!-- ext-locations:start -->\n([\s\S]*?)\n<!-- ext-locations:end -->/.exec(doc);
    expect(block, "ext-locations block").not.toBeNull();
    const listed = [...block![1]!.matchAll(/^\| `([^`]+)`\s*\|/gm)].map((m) => m[1]!);
    expect(listed).toEqual(Object.keys(EXT_LOCATIONS));
  });

  it("GAP-10: a document with no x-apixa block is refused at the document (XA-2)", () => {
    const d = min();
    delete d["x-apixa"];
    delete get(d)["x-apixa"];
    const found = validateProfile(d, options);
    expect(found.find((x) => x.code === "APX073")).toMatchObject({ path: "$", pointer: "" });
    const none = min();
    delete none["x-apixa"].profile;
    expect(validateProfile(none, options)[0]).toMatchObject({
      code: "APX073",
      pointer: "/x-apixa",
    });
  });

  it("EXT-3: an extension changes the canonical form and the digest, and is carried apart from what is read", () => {
    const a = example("minimal");
    const b = structuredClone(a);
    b["x-vendor"] = { note: "kept" };
    expect(jcs(b)).not.toBe(jcs(a));
    expect(sha256(jcs(b))).not.toBe(sha256(jcs(a)));
    expect(jcs(b)).toContain('"x-vendor":{"note":"kept"}');
    expect(canonicalize(b)).toBe(jcs(b));
    expect(splitContract(b).extensions).toEqual([
      { pointer: "", name: "x-vendor", value: { note: "kept" } },
    ]);
  });
});
