# v3.10.0 — Acceptance criteria

A box is checked only with evidence. Owner sign-off is not inferred. Runs are local, on 2026-12-25, unless stated.

- [x] Every Tier 3 finding of ADR 014 has a test that names its F number.
- [x] Without `edition` the 20-system field test passes with its original definitions: 267 of 267 checks.
- [x] With `edition: "next"` the only differences are intended: 265 of 267. A filter value that is no field value (`state: "all"`)
      needs `verify: false`, and one check asserts that no response limit exists.
- [x] The definitions of the 20 systems type-check as they are, and all of their frontends build. With `edition: "next"` one type
      error is intended: a derived create body no longer has the id of the path.
- [x] The test suite passes on Node 22 and Node 24 (4,386 tests); type checks, architecture, public API and size pass.
- [x] `verify:consumers` (React 18 and 19, TypeScript 5 and 7, optional peers, command line), `verify:browser` (Chromium, Next.js) and
      `verify:edge` (workerd, Vercel Edge Runtime) pass. Firefox, WebKit, Bun, Deno and React Native are not tested.
- [x] `verify:interop` passes: 254 checks. G-1 to G-6 stay met.
- [x] The four templates build against the packed package.
- [x] No budget of an existing entry was raised in this milestone.
- [ ] The size budgets from before v3.9.0 (57,900 and 63,300 bytes). **Not met:** 59,478 and 65,569 bytes.
- [ ] `apixa/lite` under 20 KB. **Not met:** 41.4 KB. See the plan for the proposal.
- [ ] No known critical or high defect is open. Known ones are fixed; an independent audit has not taken place.
- [ ] Owner approval.
