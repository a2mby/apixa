import type { FileViolation } from "../types/errors.js";
import { ApiError } from "./api-error.js";

/** Most violations one error carries; the rest are dropped (the first ones are the useful ones). */
export const MAX_VIOLATIONS = 20;

type ValidationErrorOptions = NonNullable<ConstructorParameters<typeof ApiError>[1]> & {
  /** Broken file rules. Locations and numbers only: never contents or file names. */
  violations?: readonly FileViolation[];
};

export class ValidationError extends ApiError {
  /** Broken file rules (empty for other validation failures such as a missing path parameter). */
  readonly violations: readonly FileViolation[];

  constructor(message = "Response validation failed", options?: ValidationErrorOptions) {
    const { violations, ...rest } = options ?? {};
    super(message, { code: "VALIDATION", retryable: false, ...rest });
    this.name = "ValidationError";
    this.violations = Object.freeze((violations ?? []).slice(0, MAX_VIOLATIONS));
  }
}

/** What a response-limit violation says. Numbers only: never the body. */
function describeResponseViolation(violation: FileViolation): string {
  if (violation.code === "RESPONSE_TOO_LARGE") {
    const seen = violation.actual !== undefined ? `, at least ${violation.actual} bytes` : "";
    return `the body is larger than maxResponseSize (${violation.limit} bytes${seen})`;
  }
  return "the Content-Type is not accepted by responseAccept";
}

/**
 * A file-rule or response-limit failure: the message lists codes and locations (or, for a response,
 * the limit that was hit), never values. The class and `violations` are the same for both; a body
 * over `maxResponseSize` has the code `RESPONSE_TOO_LARGE`, everything else `VALIDATION`.
 */
export function fileValidationError(
  violations: readonly FileViolation[],
  options?: NonNullable<ConstructorParameters<typeof ApiError>[1]>,
): ValidationError {
  const shown = violations.slice(0, MAX_VIOLATIONS);
  if (
    shown.length > 0 &&
    shown.every((v) => v.code === "RESPONSE_TOO_LARGE" || v.code === "RESPONSE_TYPE_NOT_ALLOWED")
  ) {
    return new ValidationError(
      `Response validation failed: ${shown.map(describeResponseViolation).join("; ")}`,
      {
        ...options,
        ...(shown.every((v) => v.code === "RESPONSE_TOO_LARGE")
          ? { code: "RESPONSE_TOO_LARGE" as const }
          : {}),
        violations: shown,
      },
    );
  }
  const list = shown.map((v) => `${v.code} at ${v.path}`).join(", ");
  return new ValidationError(
    `File validation failed (${violations.length > shown.length ? `${shown.length}+` : shown.length} violation${shown.length === 1 ? "" : "s"}): ${list}`,
    { ...options, violations: shown },
  );
}
