type Row = Record<string, unknown>;

/**
 * The one structured-clone helper for mock records (stores, sources, handlers all share it).
 * Moved verbatim from `store.ts` so `source.ts` can snapshot without an import cycle.
 */
export const clone = <T>(value: T): T => {
  const copied = structuredClone(value);
  // Node structuredClone(File) loses its name and becomes Blob. Preserve immutable file metadata
  // while retaining the native clone semantics for every other record value (cycles included).
  const seen = new WeakSet<object>();
  const restore = (source: unknown, target: unknown): unknown => {
    if (typeof File !== "undefined" && source instanceof File && target instanceof Blob)
      return new File([target], source.name, {
        type: source.type,
        lastModified: source.lastModified,
      });
    if (
      !source ||
      !target ||
      typeof source !== "object" ||
      typeof target !== "object" ||
      seen.has(source)
    )
      return target;
    seen.add(source);
    if (
      Array.isArray(source) ||
      Object.getPrototypeOf(source) === Object.prototype ||
      Object.getPrototypeOf(source) === null
    ) {
      for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(source))) {
        if (!descriptor.enumerable || !("value" in descriptor)) continue;
        const replacement = (target as Row)[key];
        (target as Row)[key] = restore(descriptor.value, replacement);
      }
    }
    return target;
  };
  return restore(value, copied) as T;
};
