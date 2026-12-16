import { diagnostic, type Diagnostic, type Segment } from "./diagnostics.js";

export interface Parsed {
  value?: unknown;
  diagnostics: Diagnostic[];
}

const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const JSON_NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;

/** Shared checks on a decoded string: well-formed Unicode (FMT-14). */
export const hasLoneSurrogate = (text: string): boolean => LONE_SURROGATE.test(text);
export const isJsonNumberSyntax = (text: string): boolean => JSON_NUMBER.test(text);

/** Checks a parsed number: finite, and an integer inside ±(2^53−1) (FMT-13). */
export function numberProblem(source: string, value: number): string | undefined {
  if (!Number.isFinite(value)) return `the number ${source} is not finite`;
  if (/^-?\d+$/.test(source) && !Number.isSafeInteger(value))
    return `the integer ${source} lies outside ±(2^53−1)`;
  return undefined;
}

/**
 * A strict JSON parser (RFC 8259): it keeps `JSON.parse`'s data model but rejects what `JSON.parse` silently
 * accepts: duplicate member names (FMT-19), lone surrogates (FMT-14), and numbers that are not finite or not safe
 * integers (FMT-13). Every diagnostic carries a pointer and a line and column.
 */
export function parseJson(text: string): Parsed {
  const diagnostics: Diagnostic[] = [];
  let i = 0;
  let line = 1;
  let column = 1;
  const stop = new Error("stop");

  const here = () => ({ line, column });
  const fail = (code: string, message: string, segments: readonly Segment[], at = here()) => {
    diagnostics.push(diagnostic(code, message, segments, at));
  };
  const advance = (n = 1) => {
    for (let k = 0; k < n; k++) {
      if (text[i] === "\n") {
        line++;
        column = 1;
      } else column++;
      i++;
    }
  };
  const skip = () => {
    while (i < text.length && " \t\n\r".includes(text[i]!)) advance();
  };
  const syntax = (message: string, segments: readonly Segment[]): never => {
    fail("APX101", message, segments);
    throw stop;
  };

  function string(segments: readonly Segment[]): string {
    const start = here();
    advance(); // opening quote
    let out = "";
    while (i < text.length) {
      const ch = text[i]!;
      if (ch === '"') {
        advance();
        if (hasLoneSurrogate(out))
          fail("APX108", "the string holds a lone surrogate (FMT-14)", segments, start);
        return out;
      }
      if (ch < " ") return syntax("a control character inside a string must be escaped", segments);
      if (ch === "\\") {
        advance();
        const esc = text[i];
        const simple: Record<string, string> = {
          '"': '"',
          "\\": "\\",
          "/": "/",
          b: "\b",
          f: "\f",
          n: "\n",
          r: "\r",
          t: "\t",
        };
        if (esc !== undefined && esc in simple) {
          out += simple[esc];
          advance();
        } else if (esc === "u") {
          const hex = text.slice(i + 1, i + 5);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) return syntax("an invalid \\u escape", segments);
          out += String.fromCharCode(parseInt(hex, 16));
          advance(5);
        } else return syntax("an invalid escape sequence", segments);
      } else {
        out += ch;
        advance();
      }
    }
    return syntax("an unterminated string", segments);
  }

  function value(segments: readonly Segment[]): unknown {
    skip();
    const ch = text[i];
    if (ch === "{") return object(segments);
    if (ch === "[") return array(segments);
    if (ch === '"') return string(segments);
    if (text.startsWith("true", i)) return (advance(4), true);
    if (text.startsWith("false", i)) return (advance(5), false);
    if (text.startsWith("null", i)) return (advance(4), null);
    const at = here();
    const match = /^-?[0-9][0-9.eE+-]*/.exec(text.slice(i));
    if (!match)
      return syntax(`unexpected ${ch === undefined ? "end of input" : `"${ch}"`}`, segments);
    const source = match[0];
    if (!isJsonNumberSyntax(source)) return syntax(`"${source}" is not a JSON number`, segments);
    advance(source.length);
    const number = Number(source);
    const problem = numberProblem(source, number);
    if (problem) fail("APX107", `${problem} (FMT-13)`, segments, at);
    return number;
  }

  function array(segments: readonly Segment[]): unknown[] {
    advance();
    const out: unknown[] = [];
    skip();
    if (text[i] === "]") return (advance(), out);
    for (;;) {
      out.push(value([...segments, out.length]));
      skip();
      if (text[i] === ",") advance();
      else if (text[i] === "]") return (advance(), out);
      else return syntax('expected "," or "]"', segments);
    }
  }

  function object(segments: readonly Segment[]): Record<string, unknown> {
    advance();
    const out = Object.create(null) as Record<string, unknown>;
    skip();
    if (text[i] === "}") return (advance(), out);
    for (;;) {
      skip();
      if (text[i] !== '"') return syntax("expected a member name", segments);
      const at = here();
      const key = string(segments);
      if (Object.hasOwn(out, key))
        fail("APX102", `the member "${key}" appears twice (FMT-19)`, [...segments, key], at);
      skip();
      if (text[i] !== ":") return syntax('expected ":"', segments);
      advance();
      out[key] = value([...segments, key]);
      skip();
      if (text[i] === ",") advance();
      else if (text[i] === "}") return (advance(), out);
      else return syntax('expected "," or "}"', segments);
    }
  }

  try {
    const result = value([]);
    skip();
    if (i < text.length) syntax("unexpected content after the JSON value", []);
    return { value: result, diagnostics };
  } catch (error) {
    if (error === stop) return { diagnostics };
    throw error;
  }
}
