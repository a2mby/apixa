# v3.8.0 — Implementation plan

Six steps, one pull request (owner's assignment, #229).

## Ordered steps

1. [x] **Security.** `packages/core/src/api/validate.ts`, `packages/core/src/mock/source.ts`; `reader/profile.ts` (references,
       overridden parameters) and `node/generate.ts` (`selfContained`).
2. [x] **Crashes.** The planner stops after reader errors; `reader/typing.ts` reports untyped schemas.
3. [x] **Reader rules.** `reader/checks.ts` holds one table of fields and their types per OpenAPI object; `reader/profile.ts`
       holds the cross-field rules.
4. [x] **Names and one path.** `mangle()` in `reader/profile.ts`; `generate/plan.ts` writes the names; `validateContract()` is what
       both commands run.
5. [x] **Gates.** `scripts/verify-cli-consumer.mjs`, `verify-browser.mjs`, `verify-edge.mjs`, `scripts/lib/contract-scenario.mjs`, the
       acceptance fixture and its runtime and type tests.
6. [x] **Documentation.** `docs/contracts/`, `docs/public-api.md`, roadmap, story, changelog, pointers.

## Design decisions locked here

- **`APX085` for an untyped schema.** The specification reserved `APX2xx` for it because it expected the generator to report it.
  The reader reports it, so it takes a reader code. `APX202` is the backstop for a schema a generator tool still refuses.
- **The reader mirrors Ajv strict mode without loading it**, so `validate` still needs no optional peer. A test compares both.
- **`<name>Names`** is written only when a name was changed, so a contract whose names are identifiers generates what it did.
- **A resource path with `//` is not reported.** The rule is a SHOULD, and an operation can never use such a path.
- **References that lead out of the contract are errors; example data is not.** `openapi-typescript` follows both, so the
  generator hands it a copy without the second kind.

## Non-steps

No new package or dependency; no change to Core's request path; no rewrite of the spike; no version bump, tag or publish.
