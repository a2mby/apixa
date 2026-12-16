import { diagnostic, type Diagnostic, type Segment } from "./diagnostics.js";
import { hasLoneSurrogate, isJsonNumberSyntax, numberProblem, type Parsed } from "./json.js";

/** The subset of the optional peer `yaml` this loader uses. Loaded on demand, never at import time. */
type YamlModule = typeof import("yaml");

let cached: YamlModule | null | undefined;
/** `yaml` is an optional peer: a missing install is a diagnostic, never a crash at import time. */
export async function loadYaml(): Promise<YamlModule | null> {
  if (cached !== undefined) return cached;
  try {
    cached = await import("yaml");
  } catch {
    cached = null;
  }
  return cached;
}

const ERROR_CODES: Record<string, string> = {
  DUPLICATE_KEY: "APX102",
  MULTIPLE_DOCS: "APX110",
  TAG_RESOLVE_FAILED: "APX105",
  BAD_ALIAS: "APX103",
  TAB_AS_INDENT: "APX101",
};

/**
 * Strict YAML 1.2 (core schema) loader for contracts. It rejects what YAML 1.1 and 1.2 parsers read differently or
 * silently: duplicate keys, anchors and aliases, the merge key, explicit tags, non-string keys, numbers that are
 * not JSON numbers, and lone surrogates (FMT-4 to FMT-14). Every diagnostic carries a pointer and a line/column.
 */
export async function parseYaml(text: string): Promise<Parsed> {
  const yaml = await loadYaml();
  if (!yaml) {
    return {
      diagnostics: [
        diagnostic(
          "APX111",
          'reading YAML needs the optional peer "yaml" (install it, or give the contract as .json)',
        ),
      ],
    };
  }
  const { LineCounter, parseDocument, isAlias, isMap, isScalar, isSeq, isPair } = yaml;
  const diagnostics: Diagnostic[] = [];
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, {
    version: "1.2",
    schema: "core",
    merge: false,
    resolveKnownTags: false,
    uniqueKeys: true,
    prettyErrors: false,
    lineCounter,
  });
  const at = (offset: number | undefined) => {
    if (offset === undefined) return {};
    const { line, col } = lineCounter.linePos(offset);
    return { line, column: col };
  };
  const report = (
    code: string,
    message: string,
    segments: readonly Segment[],
    offset: number | undefined,
  ) => diagnostics.push(diagnostic(code, message, segments, at(offset)));

  for (const error of doc.errors) {
    const code = ERROR_CODES[error.code] ?? "APX101";
    // a duplicate key is reported with its pointer by the walk below, which knows the key
    if (code === "APX102") continue;
    report(code, error.message.split("\n")[0]!, [], error.pos[0]);
  }
  if (diagnostics.length > 0) return { diagnostics };

  const root = doc.contents;
  if (root === null || root === undefined) {
    report("APX109", "the file is empty (FMT-6)", [], 0);
    return { diagnostics };
  }
  if (!isMap(root)) {
    report("APX109", "the root of a contract must be a mapping (FMT-6)", [], root.range?.[0]);
    return { diagnostics };
  }

  const walk = (node: unknown, segments: readonly Segment[]): unknown => {
    if (isAlias(node)) {
      report("APX103", "an alias is not allowed (FMT-8)", segments, node.range?.[0]);
      return null;
    }
    const n = node as { anchor?: string; tag?: string; range?: [number, number, number] } | null;
    if (n && typeof n === "object") {
      if (n.anchor !== undefined)
        report("APX103", "an anchor is not allowed (FMT-8)", segments, n.range?.[0]);
      if (n.tag !== undefined)
        report(
          "APX105",
          `the explicit tag ${n.tag} is not allowed (FMT-10)`,
          segments,
          n.range?.[0],
        );
    }
    if (isScalar(node)) {
      const value = node.value;
      if (typeof value === "string") {
        // YAML 1.1 reads `1_000` as 1000 and YAML 1.2 as a string: a contract must mean one thing (FMT-12)
        if (
          node.type === "PLAIN" &&
          /^[-+]?\d[\d_]*(\.[\d_]*)?([eE][-+]?\d+)?$/.test(value) &&
          value.includes("_")
        )
          report(
            "APX107",
            `"${value}" uses an underscore separator, which YAML 1.1 reads as a number (FMT-12); write it without "_" or quote it`,
            segments,
            node.range?.[0],
          );
        if (hasLoneSurrogate(value))
          report("APX108", "the string holds a lone surrogate (FMT-14)", segments, node.range?.[0]);
      } else if (typeof value === "number") {
        const source = String(node.source ?? value);
        if (!isJsonNumberSyntax(source))
          report(
            "APX107",
            `"${source}" is not written in JSON number syntax (FMT-12)`,
            segments,
            node.range?.[0],
          );
        else {
          const problem = numberProblem(source, value);
          if (problem) report("APX107", `${problem} (FMT-13)`, segments, node.range?.[0]);
        }
      }
      return value;
    }
    if (isSeq(node)) return node.items.map((item, index) => walk(item, [...segments, index]));
    if (isMap(node)) {
      const out = Object.create(null) as Record<string, unknown>;
      for (const pair of node.items) {
        if (!isPair(pair)) continue;
        const key = pair.key;
        const keyAt = (key as { range?: [number, number, number] } | null)?.range?.[0];
        if (!isScalar(key) || typeof key.value !== "string") {
          const shown = isScalar(key) ? String(key.source ?? key.value) : "a complex key";
          report(
            "APX106",
            `the mapping key ${shown} is not a string; quote it, for example "200" (FMT-11)`,
            segments,
            keyAt,
          );
          continue;
        }
        if (key.value === "<<" && key.type === "PLAIN")
          report("APX104", "the merge key << is not allowed (FMT-9)", [...segments, "<<"], keyAt);
        if (hasLoneSurrogate(key.value))
          report("APX108", "the key holds a lone surrogate (FMT-14)", segments, keyAt);
        if (Object.hasOwn(out, key.value)) {
          report(
            "APX102",
            `the key "${key.value}" appears twice (FMT-7)`,
            [...segments, key.value],
            keyAt,
          );
          continue;
        }
        out[key.value] = walk(pair.value, [...segments, key.value]);
      }
      return out;
    }
    return null;
  };
  const value = walk(root, []);
  return diagnostics.some((d) => d.severity === "error") ? { diagnostics } : { value, diagnostics };
}
