import { ConfigError } from "../errors/index.js";

export function typeName(value: unknown): string {
  return Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
}

/** `value` is left out, or one of `choices`. */
export function assertChoice(label: string, value: unknown, choices: readonly string[]): void {
  if (value === undefined || choices.includes(value as string)) return;
  const names = choices.map((choice) => `"${choice}"`);
  const last = names.pop();
  throw new ConfigError(
    `${label} must be ${names.join(", ")} or ${last} (got ${JSON.stringify(value)}).`,
  );
}
