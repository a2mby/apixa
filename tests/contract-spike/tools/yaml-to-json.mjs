// Strict YAML 1.2 -> canonical JSON (sorted keys). Loader rules from the Phase 1 spike (Agent A).
import { readFileSync, writeFileSync } from "node:fs";
import YAML from "yaml";
const [, , src, dst] = process.argv;
const doc = YAML.parseDocument(readFileSync(src, "utf8"), {
  version: "1.2",
  merge: false,
  uniqueKeys: true,
  strict: true,
  customTags: [],
});
if (doc.errors.length || doc.warnings.length) {
  console.error([...doc.errors, ...doc.warnings].map(String).join("\n"));
  process.exit(1);
}
YAML.visit(doc, {
  Alias() {
    throw new Error("aliases are not allowed");
  },
  Node(_, n) {
    if (n.anchor) throw new Error("anchors are not allowed");
  },
});
const sort = (v) =>
  Array.isArray(v)
    ? v.map(sort)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, sort(v[k])]),
        )
      : v;
const js = doc.toJS({ maxAliasCount: 0 });
writeFileSync(dst, JSON.stringify(sort(js), null, 2) + "\n");
console.log("wrote", dst);
