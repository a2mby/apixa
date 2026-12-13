// SPIKE PROBE (Apixa v4 M1 Phase 2). Not a parser, not run by CI, never published.
//
// Runs the loader conformance vectors LV-1 .. LV-20 of docs/contracts/file-format.md through the spike's YAML loader
// settings (the same options as tools/yaml-to-json.mjs: yaml 2.9.1, YAML 1.2, no merge keys, unique keys, strict, no custom
// tags, no anchors or aliases) and prints what the spike loader does next to what the specification requires.
// Every row where the two differ is an `F` rule of docs/contracts/traceability.md (GAP-16).
//
// Run from a throwaway directory that has the spike tool dependencies (see README "Regenerating generated/"):
//   cp tests/contract-spike/tools/{probe-yaml-loader.mjs,package.json} "$TOOLS" && (cd "$TOOLS" && npm install --no-package-lock)
//   node "$TOOLS/probe-yaml-loader.mjs"
import YAML from "yaml";

/** The spike loader: returns the data, or a string describing why it refused. NOTE: it does not call JSON.stringify. */
function load(source) {
  const doc = YAML.parseDocument(source, {
    version: "1.2",
    merge: false,
    uniqueKeys: true,
    strict: true,
    customTags: [],
  });
  if (doc.errors.length || doc.warnings.length)
    return { rejected: [...doc.errors, ...doc.warnings].map((e) => e.code).join(",") };
  try {
    YAML.visit(doc, {
      Alias() {
        throw new Error("aliases");
      },
      Node(_, n) {
        if (n.anchor) throw new Error("anchors");
      },
    });
    return { value: doc.toJS({ maxAliasCount: 0 }) };
  } catch (error) {
    return { rejected: error.message };
  }
}

// [id, required by the specification, source]
const VECTORS = [
  ["LV-1", "reject", "a: 1\na: 2\n"],
  ["LV-2", "reject", "a: &x 1\nb: *x\n"],
  ["LV-3", "reject", "c:\n  <<: {x: 1}\n"],
  ["LV-4", "reject", "a: !foo bar\n"],
  ["LV-5", "reject", "a: !!binary aGVsbG8=\n"],
  ["LV-6", "reject", "a: !!set {x, y}\n"],
  ["LV-7", "reject", '200: x\n"200": y\n'],
  ["LV-8", "reject", "~: x\n"],
  ["LV-9", "reject", "a: 014\n"],
  ["LV-10", "reject", "a: 0x1F\n"],
  ["LV-11", "reject", "a: .inf\nb: 1e400\n"],
  ["LV-12", "reject", "a: 9007199254740993\n"],
  ["LV-13", "reject", 'a: "\\ud800"\n'],
  ["LV-14", "accept", "a: yes\nb: on\n"],
  ["LV-15", "accept", "a: 2020-01-01\n"],
  ["LV-16", "reject", "a: 1\n---\nb: 2\n"],
  ["LV-17", "reject", ""],
  ["LV-17b", "reject", "just a string\n"],
  ["LV-18", "reject", "a:\n\t- 1\n"],
  ["LV-19", "accept", "\uFEFFa: 1\n"],
];

const show = (v) =>
  JSON.stringify(v, (_k, x) => (typeof x === "number" && !Number.isFinite(x) ? String(x) : x));
console.log("id       required  phase 1 loader");
for (const [id, required, source] of VECTORS) {
  const r = load(source);
  const did = r.rejected ? `rejects (${r.rejected})` : `accepts ${show(r.value)}`;
  const agrees = (required === "reject") === Boolean(r.rejected);
  console.log(
    `${id.padEnd(8)} ${required.padEnd(9)} ${did}${agrees ? "" : "   <-- differs: GAP-16"}`,
  );
}
// LV-20: invalid UTF-8 is decoded by Node's default decoder with a replacement character, silently.
const bytes = Buffer.from([0x61, 0x3a, 0x20, 0xff, 0x0a]);
console.log(
  `LV-20    reject    readFileSync(..., "utf8") gives ${JSON.stringify(bytes.toString("utf8"))}   <-- differs: GAP-16`,
);
try {
  new TextDecoder("utf-8", { fatal: true }).decode(bytes);
} catch {
  console.log("         (a fatal TextDecoder rejects it, which is what FMT-15 requires)");
}
