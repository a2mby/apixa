import { MAX_VIOLATIONS } from "../errors/validation-error.js";
import type { FileViolation } from "../types/errors.js";
import { collectFiles, type CollectOptions, type FoundFile } from "./collect.js";
import {
  baseMime,
  extMatches,
  mimeMatches,
  type ResolvedFieldRules,
  type ResolvedFileRules,
} from "./rules.js";

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const RISKY_INNER = new Set([
  "php",
  "phtml",
  "exe",
  "js",
  "mjs",
  "sh",
  "bat",
  "cmd",
  "com",
  "scr",
  "jar",
  "vbs",
  "ps1",
  "html",
  "htm",
  "svg",
]);

/** The first unsafe-name finding, as a rule label (never the name itself). */
export function unsafeFilename(name: string): string | undefined {
  if (name === "." || name === "..") return "dot-name";
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) return "control-character";
  if (/[/\\]/.test(name)) return "separator";
  if (name.length > 255) return "length";
  if (/[. ]$/.test(name)) return "trailing-dot-or-space";
  if (RESERVED.test(name.replace(/\..*$/, ""))) return "reserved-name";
  const parts = name.toLowerCase().split(".");
  if (parts.length > 2 && parts.slice(1, -1).some((p) => RISKY_INNER.has(p)))
    return "double-extension";
  return undefined;
}

function checkFile(file: FoundFile, rules: ResolvedFieldRules, out: FileViolation[]): void {
  const { path } = file;
  if (file.size !== undefined) {
    if (rules.maxSize !== undefined && file.size > rules.maxSize) {
      out.push({ code: "FILE_TOO_LARGE", path, limit: rules.maxSize, actual: file.size });
    }
    if (rules.minSize !== undefined && file.size < rules.minSize) {
      out.push({ code: "FILE_TOO_SMALL", path, limit: rules.minSize, actual: file.size });
    }
  }
  const type = baseMime(file.type);
  const ext = extMatches;
  if (rules.rejectMime.length + rules.rejectExt.length > 0) {
    if (mimeMatches(rules.rejectMime, type))
      out.push({ code: "TYPE_NOT_ALLOWED", path, rule: "reject" });
    else if (ext(rules.rejectExt, file.name))
      out.push({ code: "EXTENSION_NOT_ALLOWED", path, rule: "reject" });
  }
  if (rules.hasAccept) {
    const matched = mimeMatches(rules.acceptMime, type) || ext(rules.acceptExt, file.name);
    if (!matched) {
      if (type === "") {
        if (rules.unknownType === "reject")
          out.push({ code: "TYPE_NOT_ALLOWED", path, rule: "unknown-type" });
      } else if (rules.acceptMime.length > 0) {
        out.push({ code: "TYPE_NOT_ALLOWED", path, rule: "accept" });
      } else {
        out.push({ code: "EXTENSION_NOT_ALLOWED", path, rule: "accept" });
      }
    }
  }
  if (rules.noExtension === "reject" && !/\.[^./\\]+$/.test(file.name.replace(/^\./, ""))) {
    out.push({ code: "EXTENSION_NOT_ALLOWED", path, rule: "no-extension" });
  }
  if (rules.strict) {
    const rule = unsafeFilename(file.name);
    if (rule) out.push({ code: "UNSAFE_FILENAME", path, rule });
  }
}

/**
 * Evaluate a request body against resolved rules. Reads metadata only. Returns every violation
 * (the caller caps the list); an empty array means nothing configured was broken.
 *
 * Per-field `min` / `max` count the files of one field in one body. With `options.records` (a bulk
 * body such as `createMany`) each record is its own body: counts are per record and violation paths
 * carry the record (`$[1].docs`). `fileLimits` (`maxFiles`, `maxTotalSize`, `maxBodySize`) always
 * apply to the whole request.
 */
export function validateRequestFiles(
  body: unknown,
  rules: ResolvedFileRules,
  metadata?: ReadonlyMap<Blob, { name: string; size: number; type: string }>,
  options?: CollectOptions,
): FileViolation[] {
  const found = collectFiles(body, rules.partNames, metadata, options);
  const out: FileViolation[] = [];
  // One group per record in a bulk body, otherwise one group for the whole body (key `undefined`).
  const groups = new Map<number | undefined, Map<string, FoundFile[]>>();
  for (const file of found.files) {
    const byField = groups.get(file.record) ?? new Map<string, FoundFile[]>();
    const list = byField.get(file.field) ?? [];
    list.push(file);
    byField.set(file.field, list);
    groups.set(file.record, byField);
    const fieldRules = rules.fields.get(file.field);
    if (fieldRules) checkFile(file, fieldRules, out);
  }
  const scopes: Array<number | undefined> = found.presentByRecord
    ? [...new Set([...groups.keys(), ...found.presentByRecord.keys()])].sort(
        (a, b) => (a ?? 0) - (b ?? 0),
      )
    : [undefined];
  for (const record of scopes) {
    const byField = groups.get(record);
    const present = record === undefined ? found.present : found.presentByRecord?.get(record);
    const prefix = record === undefined ? "$" : `$[${record}]`;
    for (const [field, fieldRules] of rules.fields) {
      const count = byField?.get(field)?.length ?? 0;
      if (fieldRules.min !== undefined && present?.has(field) && count < fieldRules.min) {
        out.push({
          code: "TOO_FEW_FILES",
          path: `${prefix}.${field}`,
          limit: fieldRules.min,
          actual: count,
        });
      }
      if (fieldRules.max !== undefined && count > fieldRules.max) {
        out.push({
          code: "TOO_MANY_FILES",
          path: `${prefix}.${field}`,
          limit: fieldRules.max,
          actual: count,
        });
      }
    }
  }
  const { maxFiles, maxTotalSize, maxBodySize } = rules.limits;
  if (maxFiles !== undefined && found.files.length > maxFiles) {
    out.push({ code: "TOO_MANY_FILES", path: "$", limit: maxFiles, actual: found.files.length });
  }
  if (maxTotalSize !== undefined) {
    const total = found.files.reduce((n, f) => n + (f.size ?? 0), 0) + (found.rawSize ?? 0);
    if (total > maxTotalSize)
      out.push({ code: "TOTAL_TOO_LARGE", path: "$", limit: maxTotalSize, actual: total });
  }
  if (maxBodySize !== undefined && found.rawSize !== undefined && found.rawSize > maxBodySize) {
    out.push({ code: "BODY_TOO_LARGE", path: "$", limit: maxBodySize, actual: found.rawSize });
  }
  return out.slice(0, MAX_VIOLATIONS + 1);
}

/** Byte limit for a raw stream body: the smaller of `maxBodySize` and `maxTotalSize`. */
export function streamLimit(
  rules: ResolvedFileRules,
): { limit: number; code: "BODY_TOO_LARGE" | "TOTAL_TOO_LARGE" } | undefined {
  const { maxBodySize, maxTotalSize } = rules.limits;
  if (maxBodySize === undefined && maxTotalSize === undefined) return undefined;
  if (maxTotalSize === undefined || (maxBodySize !== undefined && maxBodySize <= maxTotalSize)) {
    return { limit: maxBodySize!, code: "BODY_TOO_LARGE" };
  }
  return { limit: maxTotalSize, code: "TOTAL_TOO_LARGE" };
}
