export type Severity = "error" | "warning";

/** One finding. `pointer` is an RFC 6901 JSON Pointer to the value; `path` is a display string only. */
export interface Diagnostic {
  readonly code: string;
  readonly severity: Severity;
  readonly message: string;
  readonly pointer: string;
  readonly path: string;
  /** One-based, present for loader diagnostics that come from a position in the source text. */
  readonly line?: number;
  readonly column?: number;
}

export type Segment = string | number;

/** RFC 6901: `~` is `~0` and `/` is `~1`, each segment prefixed with `/`. The root is the empty string. */
export function toPointer(segments: readonly Segment[]): string {
  return segments.map((s) => `/${String(s).replace(/~/g, "~0").replace(/\//g, "~1")}`).join("");
}

/** A human display path (`$.paths./users.get`). Not parseable: use the pointer to locate a value. */
export function toDisplayPath(segments: readonly Segment[]): string {
  return segments.reduce<string>(
    (path, s) => (typeof s === "number" ? `${path}[${s}]` : `${path}.${s}`),
    "$",
  );
}

export function diagnostic(
  code: string,
  message: string,
  segments: readonly Segment[] = [],
  extra: { severity?: Severity; line?: number; column?: number } = {},
): Diagnostic {
  return {
    code,
    severity: extra.severity ?? "error",
    message,
    pointer: toPointer(segments),
    path: toDisplayPath(segments),
    ...(extra.line !== undefined ? { line: extra.line, column: extra.column } : {}),
  };
}

export const errorsOf = (diagnostics: readonly Diagnostic[]): Diagnostic[] =>
  diagnostics.filter((d) => d.severity === "error");

export const formatDiagnostic = (d: Diagnostic): string => {
  const at = d.line !== undefined ? ` (line ${d.line}, column ${d.column})` : "";
  return `${d.severity.toUpperCase()} ${d.code} ${d.path}${at}: ${d.message}`;
};

/** Loader codes (`APX1xx`, see docs/contracts/diagnostics.md). */
export const LOADER_CODES = {
  APX100: "the input is not valid UTF-8",
  APX101: "the YAML or JSON text has a syntax error",
  APX102: "a mapping has the same key twice",
  APX103: "an anchor or an alias is used",
  APX104: "the merge key `<<` is used",
  APX105: "an explicit tag is used",
  APX106: "a mapping key is not a string",
  APX107: "a number is not written in JSON number syntax, or is not finite or not a safe integer",
  APX108: "a string holds a lone surrogate",
  APX109: "the file is empty, or its root is not a mapping",
  APX110: "the file holds more than one YAML document",
  APX111: "the optional peer `yaml` is not installed",
} as const;
export type LoaderCode = keyof typeof LOADER_CODES;

/** Generator codes (`APX2xx`). */
export const GENERATOR_CODES = {
  APX200: "generating needs an optional peer that is not installed",
  APX201: "a schema is rejected by Ajv's secure meta-schema",
  APX202: "the validators or the types cannot be generated from a schema",
  APX203: "an optional peer is installed but cannot be loaded",
} as const;
