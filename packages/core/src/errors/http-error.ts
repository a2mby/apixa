import type { StandardSchemaIssue } from "../types/standard-schema.js";
import { ApiError } from "./api-error.js";

export class HttpError<D = unknown> extends ApiError {
  declare data?: D;
  /** Edition "next": why the body did not match `schema.error`. `data` is then the unvalidated body. */
  declare readonly bodyIssues?: readonly StandardSchemaIssue[];

  constructor(
    message: string,
    options: NonNullable<ConstructorParameters<typeof ApiError>[1]> & {
      status: number;
      data?: D;
      bodyIssues?: readonly StandardSchemaIssue[];
    },
  ) {
    super(message, { code: "HTTP", retryable: false, ...options });
    this.name = "HttpError";
    if (options.bodyIssues) this.bodyIssues = options.bodyIssues;
  }
}
