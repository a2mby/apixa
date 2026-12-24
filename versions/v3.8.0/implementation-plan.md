# v3.8.0 — Implementation plan

Six steps, one pull request (owner's assignment, #229).

## Ordered steps

1. [x] **Security.** `packages/core/src/api/validate.ts`, `packages/core/src/mock/source.ts`; `reader/profile.ts` (references,
       overridden parameters) and `node/generate.ts` (`selfContained`).
2. [x] **Crashes.** The planner stops after reader errors; `reader/typing.ts` reports untyped schemas.
3. [x] **Reader rules.** `reader/checks.ts` holds one table of fields and their types per OpenAPI object; `reader/profile.ts`
       holds the cross-field rules.
4. [x] **Names and one path.** `mangle()` in `reader/profile.ts`; `generate/plan.ts` writes the names; `validateContract()` runs
       the planner of `generate`, with the client name of the file or of `--name`.
5. [x] **Gates.** `scripts/verify-cli-consumer.mjs`, `verify-browser.mjs`, `verify-edge.mjs`, `scripts/lib/contract-scenario.mjs`, the
       acceptance fixture and its runtime and type tests.
6. [x] **Documentation.** `docs/contracts/`, `docs/public-api.md`, roadmap, story, changelog, pointers.

## Specification text changed, for the owner to confirm

| Rule       | Change                                                                                                                |
| ---------- | --------------------------------------------------------------------------------------------------------------------- |
| SCH-10     | An untyped schema is reported by the reader as `APX085`; the text reserved an `APX2xx` generator code                 |
| Appendix A | `contractExtensions` and `contractDialects` added to the list that Q-18 froze: the sidecar declares both since v3.5.0 |
| NAM-4      | `<name>Names` joins the names derived from the contract name                                                          |
| SCH-4      | A `discriminator.mapping` value follows the reference rule, and a pointer into data is not a schema reference         |

The independent review of #230 recommends accepting all four. The owner has not confirmed them yet.

## Design decisions locked here

- **`validate` takes the client name `generate` takes** (the file name or `--name`), because NAM-4 forbids collisions with names
  made from it. A fixed name reported collisions that do not exist and missed real ones.
- **`validate` never runs a generator tool.** Failures of the tools are `APX2xx` and belong to `generate`.
- **The peer range stays `typescript >=5.4.0`.** With `^5`, npm refuses to install `apixa` in a TypeScript 7 project, also for
  users who never generate (measured with npm on an optional peer). `APX203` names the limit instead.
- **`APX085` for an untyped schema.** The specification reserved `APX2xx` for it because it expected the generator to report it.
  The reader reports it, so it takes a reader code. `APX202` is the backstop for a schema a generator tool still refuses.
- **The reader mirrors Ajv strict mode without loading it**, so `validate` still needs no optional peer. A test compares both.
- **`<name>Names`** is written only when a name was changed, so a contract whose names are identifiers generates what it did.
- **A resource path with `//` is not reported.** The rule is a SHOULD, and an operation can never use such a path.
- **A property that also matches a pattern is accepted.** It is valid JSON Schema, and checking it means running the contract's
  regular expressions, which can take exponential time. The generator turns Ajv's check off as well.
- **References that lead out of the contract are errors; example data is not.** `openapi-typescript` follows both, so the
  generator hands it a copy without the second kind.

## Non-steps

No new package or dependency; no change to Core's request path; no rewrite of the spike; no version bump, tag or publish.
