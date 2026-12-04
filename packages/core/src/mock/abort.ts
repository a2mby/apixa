import { AbortError } from "../errors/index.js";

/**
 * Wait for `work` but give up when `signal` aborts. Only the caller stops waiting: `work` keeps
 * running for anyone else, and its rejection is always observed here so it can never go unhandled.
 */
export function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    work.catch(() => undefined);
    return Promise.reject(signal.reason ?? new AbortError());
  }
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason ?? new AbortError());
    signal.addEventListener("abort", abort, { once: true });
    work
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort))
      .catch(() => undefined);
  });
}
