# v4.0.0 — Acceptance criteria

A box is checked only with evidence. Owner sign-off is not inferred. Runs are local, on 2026-12-27 (macOS), unless stated.

- [x] The test suite passes on Node 22 and Node 24 (4,453 tests in 283 files), and so do the type checks, the architecture, public API
      and format checks, and the 35 tests of the AI rules.
- [x] The size budgets from before v3.9.0 hold: 57,260 of 57,900 and 63,232 of 63,300 bytes. No check of the configuration was removed.
- [ ] `apixa/lite` under 20 KB. **Not met:** 40,615 bytes. See the plan.
- [x] `verify:consumers`, `verify:browser` (Chromium, Next.js) and `verify:edge` (workerd, Vercel Edge Runtime) pass from clean clones.
      Firefox, WebKit, Bun, Deno and React Native are not tested.
- [x] `verify:interop` passes: 267 checks. The generated Express and FastAPI servers run and serve one Apixa client.
- [ ] The generated Laravel server in CI. **Not met:** run by hand only.
- [x] The four templates build against the packed package.
- [x] No public export of `apixa@3.0.0` was removed.
- [x] 240,000 random cases behave as in v3.10.0 (configuration, pages, bodies, live and mocked calls, React keys).
- [x] Every P2 finding is fixed and tested, or, for A-4, documented in the command's output. No P0 or P1 defect is known.
- [x] The published package has no known vulnerable dependency (`pnpm audit --prod`). Nine advisories remain in test tools; most need a new major.
- [ ] A review by someone other than the author.
- [ ] Owner approval, and the decisions listed in the plan.
