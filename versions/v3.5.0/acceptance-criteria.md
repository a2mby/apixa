# v3.5.0 — Acceptance criteria

Only check a criterion when a run or a test is the evidence.

## Reader

- [x] A vendor extension is accepted at every extension location of the specification table, and the test's list equals the table. (`tests/contract/extensions.test.ts`)
- [x] An extension is refused at any other location, beside a `$ref`, inside `x-apixa`, and as `x-apixa-...` (also in contact, license, server variables, OAuth flows and schema annotations). (same file)
- [x] An execution-policy key, an unsafe key or a non-JSON value inside an extension is refused. (same file)
- [x] Both identifiers are accepted in `jsonSchemaDialect` and in a root schema's `$schema`; draft-07, 2019-09, `http:`, a trailing `#`, a different case, a relative reference and a non-string are `APX080`, and so is `$schema` in a subschema. (same file)

## Generator

- [x] The generated types, validators and every other file are byte-identical with and without extensions and dialect identifiers; only the api module's sidecar differs and it carries them by pointer. (same file; `scripts/verify-interop.mjs`, sections 4 and 5)
- [x] A contract without them generates exactly the committed output. (`tests/contract/generate.test.ts`)

## Gate G-4

- [x] The two expected failures (GAP-19, GAP-21) are enforcing checks in `scripts/verify-interop.mjs`, which passes locally. (local run, this pull request)
- [x] The CI job `interop` is green on the pull request (Python 3.12, Java 21, PHP 8.3, Node 24), which ticks clauses 4 and 5 of G-4: every clause of G-4 now runs green in CI. (pull request #199, run on commit 413bbfa)

## Constraints

- [x] No Core change, no new dependency, no change to the exporter's output, the spike or any public export. No version bump, tag or publish.

## Docs

- [x] The Phase 3 plan, the interoperability page, the public API page, the traceability note, the roadmap and the story say what changed and what is still not met.

## Sign-off

- [ ] G-5 (Core security prerequisites), D3, Q-8, Q-9 and Q-10: still proposed. Owner sign-off on this milestone is not inferred.
