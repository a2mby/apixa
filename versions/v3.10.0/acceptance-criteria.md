# v3.10.0 — Acceptance criteria

A box is checked only with evidence. Owner sign-off is not inferred. Runs are local, on 2026-12-27 (macOS) after the third pass, unless stated.
A checked list closes this milestone. It does not say that Apixa v4 is ready.

- [x] Every Tier 3 finding of ADR 014 has a test that names its F number, and no option switches it (`tests/consistency/`).
- [x] The 20-system field test, written for `3.0.0`, passes 265 of 267 checks. The other two assert the old behavior: `state: "all"` in a
      lookup needs `verify: false`, and one check expects no response limit.
- [x] Its 20 frontends: 19 build and one has none. One type error is intended (F-062): a create body no longer has the id of the path.
- [x] Each difference from the published `3.0.0` is in [the guide](../../docs/guides/migrations/from-3.0.0.md). No public export or entry
      point of `3.0.0` was removed.
- [x] The test suite passes on Node 22 and Node 24 (4,429 tests in 284 files), and so do the type checks, the architecture, public API and
      format checks, and the tests of the AI rules.
- [x] The size budgets from before v3.9.0 hold: 55.7 of 56.5 KB for `apixa` and 61.6 of 61.8 KB for `apixa/react`.
- [ ] `apixa/lite` under 20 KB. **Not met:** 39.5 KB.
- [x] `verify:consumers`, `verify:browser` (Chromium, Next.js) and `verify:edge` (workerd, Vercel Edge Runtime) pass from clean clones.
      Firefox, WebKit, Bun, Deno and React Native are not tested.
- [x] `verify:interop` passes: 267 checks. The generated Express and FastAPI servers run and serve one Apixa client.
- [ ] The generated Laravel server in CI. **Not met:** run by hand only, in the second pass.
- [x] The four templates build against the packed package.
- [x] Every P0, P1 and P2 finding is fixed and tested, or, for A-4, documented in the command's output.
- [x] The published package has no known vulnerable dependency (`pnpm audit --prod`, second pass; no dependency changed since). Nine advisories remain in test tools.
- [ ] A review by someone other than the author.
- [ ] Owner approval, and the decisions listed in the [plan](./implementation-plan.md#decisions-for-the-owner).
