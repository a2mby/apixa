import { diagnostic, errorsOf, type Diagnostic } from "./diagnostics.js";
import { parseJson } from "./json.js";
import { parseYaml } from "./yaml.js";

export type ContractFormat = "yaml" | "json";

export interface LoadResult {
  /** The contract data. Absent when a diagnostic is an error: nothing downstream may run on it. */
  readonly data?: Record<string, unknown>;
  readonly diagnostics: readonly Diagnostic[];
}

/** The parser follows the file extension and never sniffs the contents (FMT-2). */
export function formatOf(fileName: string): ContractFormat | undefined {
  if (/\.ya?ml$/i.test(fileName)) return "yaml";
  if (/\.json$/i.test(fileName)) return "json";
  return undefined;
}

/** Decodes bytes as strict UTF-8: invalid sequences fail, and one leading byte-order mark is dropped (FMT-15). */
export function decodeUtf8(bytes: Uint8Array): { text?: string; diagnostic?: Diagnostic } {
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
    return { text: text.charCodeAt(0) === 0xfeff ? text.slice(1) : text };
  } catch {
    return {
      diagnostic: diagnostic("APX100", "the input is not valid UTF-8 (FMT-15)", []),
    };
  }
}

/**
 * Reads one contract from text. Parsing, never validation of the profile: the result is data plus loader
 * diagnostics (`APX1xx`). On any error there is no data, and a syntax error is never followed by profile checks.
 */
export async function loadContractText(text: string, format: ContractFormat): Promise<LoadResult> {
  const bare = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const parsed = format === "json" ? parseJson(bare) : await parseYaml(bare);
  const diagnostics = [...parsed.diagnostics];
  if (errorsOf(diagnostics).length > 0) return { diagnostics };
  const value = parsed.value;
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    diagnostics.push(
      diagnostic("APX109", "the root of a contract must be a mapping (FMT-6)", [], {
        line: 1,
        column: 1,
      }),
    );
    return { diagnostics };
  }
  return { data: value as Record<string, unknown>, diagnostics };
}

/** Reads one contract from bytes: strict UTF-8, then {@link loadContractText}. */
export async function loadContractBytes(
  bytes: Uint8Array,
  format: ContractFormat,
): Promise<LoadResult> {
  const decoded = decodeUtf8(bytes);
  if (decoded.diagnostic) return { diagnostics: [decoded.diagnostic] };
  return loadContractText(decoded.text!, format);
}
