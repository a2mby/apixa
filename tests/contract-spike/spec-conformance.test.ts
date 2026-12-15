// Phase 2 (M1): the contract SPECIFICATION under docs/contracts/ is checked against the Phase 1 spike.
//
// This file does four things and nothing else:
//   1. the three specification examples are valid profile documents, plan cleanly, and have the canonical digests the
//      specification states;
//   2. the specification documents cannot drift: every rule, diagnostic code, list and link is checked;
//   3. the canonical form is defined by RFC 8785, and the spike's key-sorted JSON is compared with it;
//   4. every behavior the specification claims about the Phase 1 profile is pinned, including the places where the spike
//      is LOOSER than the specification (`GAP-n`). A GAP test pins the lenient behavior on purpose: when a later reader
//      closes the gap the test fails, which is the signal to move the rule from `F` to `E` in traceability.md.
//      GAP-15 and GAP-16 need Ajv or a YAML parser, which the repository does not depend on: only the probes cover them.
//
// It reads the examples' JSON twins because the repository has no YAML parser (the spike keeps `yaml` out of the repo).
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildQueryString } from "../../packages/core/src/http/query.ts";
import { BUILTIN_CONVENTIONS } from "../../packages/core/src/operation/conventions.ts";
import { canonicalStringify } from "./support/contract-checks.ts";
import { emitApiModule, planContract } from "./support/contract-plan.ts";
import {
  GENERATED_IDENTIFIERS,
  KNOWN_FORMATS,
  PROFILE_RULES,
  RESERVED_WORDS,
  errorsOf,
  formatDiagnostic,
  validateProfile,
} from "./support/contract-profile.ts";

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
    // the spike's key-sorted JSON agrees with RFC 8785 for these documents (they have no mixed integer-like keys)
    expect(canonicalStringify(doc)).toBe(canonical);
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

  it("none of them uses envelope or pagination: their semantics are not part of the stable profile", () => {
    for (const name of EXAMPLES)
      for (const r of Object.values<any>(example(name)["x-apixa"].resources)) {
        expect(r.envelope).toBeUndefined();
        expect(r.pagination).toBeUndefined();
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
  const body = Object.fromEntries(ALL_DOCS.map((d) => [d, text(`${CONTRACTS}/${d}.md`)]));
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
    expect(body.traceability).toContain(`**Yes.** The ${count("F")} \`F\` rules`);
  });

  it("an `F` rule names its gap, and an `E` rule cites a real diagnostic code", () => {
    for (const [id, { tag, evidence }] of traced) {
      if (tag === "F") expect(evidence, id).toMatch(/GAP-\d+/);
      if (tag === "E") {
        const codes = evidence.match(/APX\d{3}/g) ?? [];
        expect(codes.length, `${id} cites no code`).toBeGreaterThan(0);
        for (const code of codes) expect(PROFILE_RULES, `${id} ${code}`).toHaveProperty(code);
      }
    }
  });

  it("every GAP in traceability.md has a pinning test below, and every GAP test is in traceability.md", () => {
    const inDoc = new Set([...body.traceability!.matchAll(/^\|\s*(GAP-\d+)\s/gm)].map((m) => m[1]));
    const source = readFileSync(new URL("./spec-conformance.test.ts", import.meta.url), "utf8");
    const inTests = new Set([...source.matchAll(/["`](GAP-\d+)[:"`]/g)].map((m) => m[1]));
    // GAP-15 and GAP-16 need Ajv or `yaml`, which the repository does not depend on: they are probe-only
    const probeOnly = new Set(["GAP-15", "GAP-16"]);
    for (const gap of inDoc)
      if (!probeOnly.has(gap!)) expect(inTests, `${gap} has no test`).toContain(gap);
    for (const gap of inTests) expect(inDoc, `${gap} is not documented`).toContain(gap);
  });

  it("every bold rule reference points to a defined rule", () => {
    for (const d of ALL_DOCS)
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
    for (const d of ALL_DOCS)
      for (const [, code] of body[d]!.matchAll(/\bAPX(\d{3})\b/g))
        expect(PROFILE_RULES, `${d}.md mentions APX${code}`).toHaveProperty(`APX${code}`);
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
    expect(optOut).toEqual({ errors: 40, warnings: 4 });
    expect(byDefault).toEqual({ errors: 41, warnings: 3 });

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
      /\*\*40 errors\*\* and \*\*4 warnings\*\* in the profile table/,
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
    for (const d of ALL_DOCS) {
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
      expect(body[d], d).toMatch(/^> \*\*Status: unimplemented specification/m);
      expect(body[d]!, d).not.toMatch(/production[- ]ready/i);
    }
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

  it("GAP-14: the spike's key-sorted JSON is NOT RFC 8785 when an object mixes integer-like keys with others (CAN-2)", () => {
    // JavaScript enumerates integer-like keys first, whatever order an object was built in.
    const statuses = { "404": 1, "2XX": 2, "200": 3, default: 4, "10": 5, "9": 6 };
    expect(jcs({ responses: statuses })).toBe(
      '{"responses":{"10":5,"200":3,"2XX":2,"404":1,"9":6,"default":4}}',
    );
    expect(canonicalStringify({ responses: statuses })).toBe(
      '{"responses":{"9":6,"10":5,"200":3,"404":1,"2XX":2,"default":4}}',
    );
    // the committed spike fixture shows it: store.apixa.json agrees with RFC 8785, edge.apixa.json does not
    const store = JSON.parse(text("tests/contract-spike/fixtures/store.apixa.json"));
    const edge = JSON.parse(text("tests/contract-spike/fixtures/edge.apixa.json"));
    expect(canonicalStringify(store)).toBe(jcs(store));
    expect(canonicalStringify(edge)).not.toBe(jcs(edge));
    expect(Object.keys(edge.paths["/items/{id}"].get.responses)).toEqual(["404", "2XX"]);
    expect(Buffer.byteLength(canonicalStringify(edge))).toBe(Buffer.byteLength(jcs(edge)));
  });

  it("FMT-19 (fact the rule rests on): JSON.parse keeps the LAST duplicate member silently", () => {
    expect(JSON.parse('{"a":1,"a":2}')).toEqual({ a: 2 });
  });
});

/* ------------------------------------------------------------------------------------------------------------- */
/* Pinned behaviors of the Phase 1 profile, on a minimal document.                                                */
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
  ["DOC-2", "another x-* at the document", make((d) => (d["x-other"] = 1)), ["APX004"]],
  ["DOC-2", "another x-* on an operation", make((d) => (get(d)["x-other"] = 1)), ["APX004"]],
  ["DOC-2", "another x-* in a schema", () => withSchema({ ...S, "x-other": 1 }), ["APX004"]],
  ["DOC-2", "webhooks", make((d) => (d.webhooks = {})), ["APX004"]],
  [
    "DOC-2",
    "document externalDocs",
    make((d) => (d.externalDocs = { url: "https://x" })),
    ["APX004"],
  ],
  [
    "DOC-2",
    "jsonSchemaDialect",
    make((d) => (d.jsonSchemaDialect = "https://spec.openapis.org/oas/3.1/dialect/base")),
    ["APX004"],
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
    "SCH-2",
    "$schema = the OAS dialect id is rejected",
    () => withSchema({ ...S, $schema: "https://spec.openapis.org/oas/3.1/dialect/base" }),
    ["APX080"],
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
    make((d) => (d.components = { schemas: { Unused: { ...S, readOnly: true } } })),
    ["APX081"],
  ],
  [
    "CMP-1",
    "components.examples is rejected",
    make((d) => (d.components = { examples: {} })),
    ["APX004"],
  ],
  [
    "CMP-3",
    "a schema name with '-' is rejected, a parameter component name with '-' is not",
    make((d) => (d.components = { schemas: { "User-Id": S } })),
    ["APX023"],
  ],
  [
    "CMP-3",
    "a parameter component named with '-' is accepted",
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
  // ---- GAPS: the spike is LOOSER than the specification. These pin the lenient behavior on purpose.
  ["GAP-1", "info.title missing is accepted", make((d) => delete d.info.title), "none"],
  ["GAP-1", "info.version numeric is accepted", make((d) => (d.info.version = 1)), "none"],
  [
    "GAP-2",
    'required: "yes" is accepted (and silently read as optional)',
    make((d) => (get(d).parameters = [{ name: "q", in: "query", required: "yes", schema: S }])),
    "none",
  ],
  ["GAP-2", 'deprecated: "yes" is accepted', make((d) => (get(d).deprecated = "yes")), "none"],
  ["GAP-3", "responses: {} is accepted", make((d) => (get(d).responses = {})), "none"],
  [
    "GAP-4",
    "a response with no description is accepted",
    make((d) => delete get(d).responses["200"].description),
    "none",
  ],
  [
    "GAP-4",
    "a numeric response description is accepted",
    make((d) => (get(d).responses["200"].description = 5)),
    "none",
  ],
  [
    "GAP-5",
    "builtin together with name is accepted (name is dropped)",
    make((d) => (get(d)["x-apixa"] = { resource: "things", builtin: "getAll", name: "foo" })),
    "none",
  ],
  [
    "GAP-6",
    "idKey __proto__ is accepted",
    make((d) => (d["x-apixa"].resources.things.idKey = "__proto__")),
    "none",
  ],
  [
    "GAP-8",
    "an unknown OAuth flow name is accepted",
    make(
      (d) =>
        (d.components = {
          securitySchemes: { o: { type: "oauth2", flows: { banana: { scopes: {} } } } },
        }),
    ),
    "none",
  ],
  [
    "GAP-8",
    "an empty oauth2 flows object is accepted",
    make((d) => (d.components = { securitySchemes: { o: { type: "oauth2", flows: {} } } })),
    "none",
  ],
  [
    "GAP-8",
    "an unknown http scheme is accepted",
    make((d) => (d.components = { securitySchemes: { o: { type: "http", scheme: "banana" } } })),
    "none",
  ],
  [
    "GAP-9",
    "envelope unwrap: 5 passes with only the warning",
    make((d) => (d["x-apixa"].resources.things.envelope = { unwrap: 5 })),
    ["APX070"],
  ],
  [
    "GAP-9",
    "pagination with nonsense values passes with only the warning",
    make(
      (d) =>
        (d["x-apixa"].resources.things.pagination = {
          strategy: "banana",
          pageBase: 2,
          maxPageSize: -5,
        }),
    ),
    ["APX070"],
  ],
  [
    "GAP-10",
    "x-apixa.profile missing is accepted",
    make((d) => delete d["x-apixa"].profile),
    "none",
  ],
  [
    "GAP-11",
    "a resource path with an empty segment is accepted by the resource check",
    make((d) => (d["x-apixa"].resources.things.path = "/things//x")),
    ["APX021"], // only because the operation is then outside the resource; APX071 is NOT raised
  ],
  [
    "GAP-12",
    "a delete builtin with a request body is accepted",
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
    "none",
  ],
  [
    "GAP-12",
    "a getAll builtin that returns an object is accepted",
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
    "a nullable query parameter type is accepted",
    make(
      (d) =>
        (get(d).parameters = [
          { name: "q", in: "query", schema: { type: ["string", "null"], maxLength: 3 } },
        ]),
    ),
    "none",
  ],
];

describe("pinned behaviors of the Phase 1 profile that the specification relies on", () => {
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

  it("GAP-3: a missing `responses` passes the profile and THROWS in the planner", () => {
    const d = min();
    delete get(d).responses;
    expect(codes(d)).toEqual([]);
    expect(() => planContract(d, planOptions)).toThrow(TypeError);
  });

  it("GAP-7: siblings next to an object $ref are silently dropped (`required: true` is ignored)", () => {
    const d = min();
    d.components = { parameters: { Q: { name: "q", in: "query", required: false, schema: S } } };
    get(d).parameters = [{ $ref: "#/components/parameters/Q", required: true }];
    expect(codes(d)).toEqual([]);
    expect(planContract(d, planOptions).plan!.resources[0]!.operations[0]!.query!.optional).toBe(
      true,
    );
  });

  it("GAP-17: a newer declared profile gets no hint (1.4.12 is accepted, an unknown construct is only APX004)", () => {
    const d = min();
    d["x-apixa"].profile = "1.4.12";
    d.paths["/things"].get["x-apixa"].futureThing = true;
    const found = validateProfile(d, options);
    expect(found.map((x) => x.code)).toEqual(["APX004"]);
    expect(found[0]!.message).not.toMatch(/profile/i);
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

  it("ERR-2, ERR-3, DIA-3: diagnostics have the Phase 1 shape and path form", () => {
    const d = min();
    d.openapi = "3.2.0";
    delete get(d)["x-apixa"].resource;
    const found = errorsOf(validateProfile(d, options));
    expect(found.map((x) => x.path).sort()).toEqual([
      "$.openapi",
      "$.paths./things.get.x-apixa.resource",
    ]);
    for (const x of found) {
      expect(Object.keys(x).sort()).toEqual(["code", "message", "path", "severity"]);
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

  it("GAP-18: components that no operation references skip the location, media-type and status rules (CMP-2, CMP-9)", () => {
    const cookie = min();
    cookie.components = { parameters: { X: { name: "c", in: "cookie", schema: S } } };
    expect(codes(cookie)).toEqual([]);
    const twoMedia = min();
    twoMedia.components = {
      responses: {
        X: {
          description: "x",
          content: { "application/json": { schema: S }, "application/xml": { schema: S } },
        },
      },
    };
    expect(codes(twoMedia)).toEqual([]);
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
    expect(codes(multipart)).toEqual([]);
    // what IS still checked when nothing references the component (CMP-2)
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

  it("GAP-11: a resource path with an empty segment passes the resource check itself (APX071 is not raised)", () => {
    const d = min();
    d["x-apixa"].resources.things.path = "/things//x";
    expect(codes(d)).not.toContain("APX071");
    d["x-apixa"].resources.things.path = "/";
    expect(codes(d)).not.toContain("APX071");
  });
});
