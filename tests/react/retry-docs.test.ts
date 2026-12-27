import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("React README retry contract (TAN-004)", () => {
  it("documents observer, prefetch, and Core budgets and does not retry a non-idempotent create", async () => {
    const readme = await readFile(
      new URL("../../packages/react/README.md", import.meta.url),
      "utf8",
    );
    const retries = readme.slice(
      readme.indexOf("## Cancellation, retries, and errors"),
      readme.indexOf("## Mutations: `useResourceMutation`"),
    );

    expect(retries.length).toBeGreaterThan(0);
    expect(retries).toContain("3 retries");
    expect(retries).toContain("retries 0 times");
    expect(retries).toContain("`prefetchQuery` and `fetchQuery`");
    expect(retries).toContain("set `retry: false` when `retry` is left unset");
    expect(retries).toContain("A hook call has one owner of retries");
    expect(retries).toContain("makes 4 HTTP attempts, whatever Core's `count` is");
    expect(retries).toContain("Mutations retry only when you set `retry`");
    expect(retries).toContain("A create without Core `idempotency` would send another POST");

    const heading = readme.indexOf("## Mutations: `useResourceMutation`");
    const open = readme.indexOf("```tsx", heading);
    const example = readme.slice(open, readme.indexOf("```", open + 5));
    expect(example).toContain("onSuccess: (user) => toast(user.name)");
    expect(example).not.toMatch(/\bretry\b/);
  });
});
