/**
 * Development-only diagnostics. A warning never changes behavior and never throws: it is printed
 * once per cause with `console.warn`, and only where `process.env.NODE_ENV` exists and is not
 * `"production"` (a browser or edge runtime without `process` stays silent).
 */
const printed = new Set<string>();

function isDevelopment(): boolean {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env?.NODE_ENV;
  return env !== undefined && env !== "production";
}

/** Print `message` once for `cause` (the same cause never prints twice per process). */
export function warnOnce(cause: string, message: string): void {
  if (printed.has(cause) || !isDevelopment()) return;
  printed.add(cause);
  console.warn(`[apixa] ${message}`);
}
