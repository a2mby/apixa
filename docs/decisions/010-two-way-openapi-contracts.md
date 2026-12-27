# 010 — Two-way OpenAPI contracts: `defineApi()` exports, a contract imports

Status: **accepted direction (owner answers of 2026-12-16); nothing implemented.** This record changes the order and the
direction of the work that [ADR 009](./009-universal-api-contracts.md) started. It does not reopen the profile decisions of
ADR 009. Where this record and ADR 009 differ, this record wins; the places are listed under "What this changes".
Items marked **proposed** were recommended but not yet confirmed by the owner. On 2026-12-19 the owner approved D3 (the public commands start with `validate` and `generate`) and Q-9 (PRE-1 and PRE-2 fixed, PRE-3 pinned); both are implemented in [v3.7.0](../../versions/v3.7.0/) (`apixa validate`, `apixa generate` with `-b laravel|express|fastapi`, and gate G-5).

## Context

ADR 009 and the Phase 2 specification ([`docs/contracts/`](../contracts/README.md)) assumed one direction: an authored
`.apixa.yaml` contract is the source of truth, and a generator turns it into a typed `defineApi()` client plus validators.

The owner's intent is wider: a frontend developer defines an API once with `defineApi()`; Apixa compiles that definition
to a strict, standard OpenAPI document; and Apixa's CLI drives existing third-party generators from that document to
produce backends (for example PHP/Laravel) and clients in other languages. A contract file must also be readable, so an
existing OpenAPI document can produce an Apixa client. OpenAPI is the shared language between both directions.

## Evidence gathered before deciding (2026-12-16)

The main risk of the export direction is turning a `defineApi()` definition into JSON Schema. Findings:

- **Schemas can be exported through Standard JSON Schema.** The Standard Schema project defines `StandardJSONSchemaV1`:
  `schema["~standard"].jsonSchema.input({ target })` and `.output({ target })`, with `"draft-2020-12"`, `"draft-07"` and
  `"openapi-3.0"` as named targets. Its implementer table lists Zod v4.2+, ArkType v2.1.28, Valibot v1.2 (through
  `@valibot/to-json-schema` v1.5+) and others.
- **Probed against the repository's own Zod (4.6.7):** `jsonSchema.input` and `.output` work with target
  `draft-2020-12`, the exact dialect the profile accepts. The input and output views differ (a defaulted field is
  optional on input and required on output; output sets `additionalProperties: false`). `readOnly` and `writeOnly`
  set through `.meta()` are carried into the JSON Schema. A `Date` and a `.transform()` throw (`Date cannot be represented
in JSON Schema`), so the export must report those as diagnostics instead of guessing.
- **Not probed here:** any library other than Zod. Valibot and ArkType were probed later the same day; see the addendum
  below.
- **Core cannot describe itself yet.** `defineApi()` returns a frozen client. `inspectSettings(resource)` exists, but the
  fields read return resolved settings (request, retry, response, validation, serialization), not paths, operations
  or schemas, and no accessor returns the definition. The exporter needs Core to expose a description of the API.
  That is a Core change.

Conclusion: the export direction is feasible for libraries that implement Standard JSON Schema, and it needs one new Core
capability. Schemas from libraries without a converter fail the export with a diagnostic; they are never skipped.

### Addendum: Valibot, ArkType and the body-type override (2026-12-16, after the first probe)

**Valibot and ArkType, probed** with the same cases as Zod, in a scratch directory outside the repository (no dependency was
added to it): an object with a `readOnly` and a `writeOnly` property and a defaulted field, a `Date`, and a `.transform()`,
each read through `~standard.jsonSchema.input` and `.output` with target `draft-2020-12`. Versions: Zod 4.6.7, Valibot 1.6.0
with `@valibot/to-json-schema` 1.8.1, ArkType 3.0.10 and 2.1.28.

| Library               | How it exposes Standard JSON Schema                          | `readOnly` / `writeOnly` | `Date`                                          | `.transform()` output view                     |
| --------------------- | ------------------------------------------------------------ | ------------------------ | ----------------------------------------------- | ---------------------------------------------- |
| Zod 4.6.7             | on the schema                                                | carried (`.meta()`)      | throws                                          | throws                                         |
| Valibot 1.6.0 + 1.8.1 | **not on the schema**; wrap it with `toStandardJsonSchema()` | carried (`v.metadata()`) | throws                                          | throws                                         |
| ArkType 3.0.10        | on the schema                                                | carried (`.configure()`) | **silently becomes `{}` (any value), no error** | **silently becomes an empty schema, no error** |
| ArkType 2.1.28        | on the schema                                                | carried (`.configure()`) | throws                                          | **silently becomes an empty schema, no error** |

What follows for the exporter:

- It cannot rely on an error to find a schema it cannot represent. An ArkType `Date` (3.0.10) or `.pipe()` output yields a
  schema that accepts anything. The exporter must detect an unconstrained result and report it as a diagnostic, never emit
  it, because the contract would then promise nothing about that value.
- Valibot is supported only through the converter's wrapper, so the exporter takes a schema that already exposes
  `~standard.jsonSchema`, or fails with a diagnostic that names the wrapper.
- The input and output views are not the same across libraries. For a defaulted field, Zod and ArkType make it optional on
  input and required on output; Valibot's output view leaves it optional. Export behavior is therefore pinned by a test per
  library, and the first release's verified list is what those tests cover (Zod, Valibot through its wrapper, ArkType).
- Not probed: nested and composed schemas, unions, recursion and every other Standard JSON Schema implementer. They are
  covered by the tests of the export milestone, not decided here.

**Can a schema override the derived `create` and `update` body type? Yes, at operation level.** `operations.<name>.schema.body`
replaces the body type that Core derives from the entity, for `create`, `update` and `patch`
(`packages/core/src/types/inference.ts`, `WithSchemaBody`; pinned in `tests/core/schema-types.test.ts`). The limits: it is
operation-level only (a resource `schema` rejects `body`: "Declare schema.body on the operation"), a function operation is
unchanged, and `createMany`'s body is derived separately (`CreateOf<…>[]`) and was **not** confirmed to follow the override;
that is checked when the exporter and generator are designed. A generated client can therefore emit a per-operation
`schema.body` for the request view of a `readOnly` / `writeOnly` schema without a Core change.

## Decision

1. **Direction: both, with OpenAPI as the interchange format.** `defineApi()` exports OpenAPI; a contract (an OpenAPI
   document under the Apixa profile) imports as a typed client. The **export is built first**.
2. **The round trip is a release gate.** `defineApi()` to OpenAPI to generated client must be type-equal to the original
   for the supported subset.
3. **Core changes come first** (additive, so a minor version), each with its own ADR, issue and review:
   - per-status error schemas (**Q-5**: add them, do not keep the single union);
   - a way for a built client to describe its definition (paths, operations, schemas, settings) as data;
   - a bounded, opt-in "all validation errors" option with a simple call shape (**Q-7**, below);
   - the security prerequisites PRE-1 to PRE-3 (issues #171 to #173): **approved 2026-12-19**: fix PRE-1 and PRE-2 and pin PRE-3
     with tests (**Q-9**), step 1 of [v3.7.0](../../versions/v3.7.0/).
4. **`readOnly` / `writeOnly` are supported (Q-6).** Request and response views are derived from one schema. Standard JSON
   Schema `input` and `output` are complementary to, not a replacement for, the two keywords. SCH-20 and `APX081` of the
   Phase 2 specification are replaced when the specification is revised. Open design points: nested and composed
   schemas, `required` lists (**proposed:** follow OpenAPI), and whether Core lets a schema override the type it derives
   for `create` and `update` bodies (to be checked before the generator is written).
5. **The long-term goal is full OpenAPI coverage, in profile steps.** The first release keeps the restricted profile and
   rejects what it cannot yet handle; each later MINOR profile step widens it (**proposed**). Multipart and files (Q-8),
   header parameters, non-default parameter styles, multiple content types and OpenAPI 3.2 (Q-10) are on that path.
6. **Show all errors (Q-7).** Validation can report every error, not only the first, through one simple, opt-in setting
   bounded by the adapter's existing issue cap. This **amends ADR 009 decision 4** (`allErrors` as a development-only,
   build-refused option). The exact setting is designed in its own ADR.
7. **Standard output, no special file name (A6).** An exported or authored contract is a standard OpenAPI document in
   plain `.yaml` (`.yml` accepted). `.apixa.yaml` is dropped as the required name. Because the extension no longer marks
   a contract, the CLI takes explicit paths or a configured folder, and FMT-1 and FMT-2 of the specification change.
8. **Type tool (Q-11).** `openapi-typescript` stays, behind one internal wrapper. TypeScript 7 compatibility is checked in
   WP-6; on failure, try `json-schema-to-typescript` or `@hey-api/openapi-ts` before writing an emitter.
9. **Other languages (D4, Q-12).** Apixa does not write other-language generators. Its CLI wraps existing generators for
   backends and clients, and the interoperability gate G-4 checks, with pinned versions, Python (client) and
   PHP/Laravel (server and client) next to the validators already planned. Rust and Go are not part of M1.
10. **Layout (A5).** The language-neutral parts (reader, canonical form, diagnostics, planner) live in one new private
    workspace, `packages/contract`; TypeScript-specific emission sits in a clearly separate folder inside it, so a later
    target does not require restructuring. The published package stays `apixa` (ADR 005). A wider repository restructure
    needs its own ADR.
11. **Dependencies (B2).** The YAML parser, Ajv and the generator wrappers are optional peers while the CLI is a secondary
    entry point. If the CLI becomes a primary feature, promote them to dependencies when the entry points are approved
    (WP-7). They never become Core dependencies. **Public names (B1)** are proposed by the implementer at WP-7 and approved
    by the owner; none is chosen here.
12. **Process decisions.** One issue per work package (A2); follow the plan's order inside each milestone (A3); keep
    `tests/contract-spike/` until gate G-3 passes, then remove it (A4); the structural-only machine-readable schema
    (O-6) is deferred, tracked as a backlog issue and not dropped.

### Decision register

| ID                 | Decision                                                                                                                                                                                                     | State                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| Direction          | Both directions; export first; round trip is a gate                                                                                                                                                          | Approved                        |
| A1                 | The first milestone is at most `3.1.0`. Numbering across the Core, export and import milestones is open                                                                                                      | Partly approved, see below      |
| A2, A3, A4, A5     | One issue per work package; plan order; keep the spike until G-3; one `packages/contract`                                                                                                                    | Approved                        |
| A6                 | Plain `.yaml`, `.yml` accepted; `.apixa` dropped                                                                                                                                                             | Approved                        |
| Q-5                | Per-status error schemas, Core change first                                                                                                                                                                  | Approved                        |
| Q-6                | Support `readOnly` / `writeOnly` as request and response views                                                                                                                                               | Approved, implemented (SCH-20)  |
| Q-7                | Bounded, opt-in all-errors, simple call shape                                                                                                                                                                | Approved, design open           |
| Q-11               | `openapi-typescript` behind a wrapper; fallbacks as above                                                                                                                                                    | Approved                        |
| Q-12               | Python and PHP/Laravel in G-4, client and server                                                                                                                                                             | Approved                        |
| D4                 | Apixa wraps existing generators; no generators of its own                                                                                                                                                    | Approved                        |
| O-6 follow-up      | Defer the structural-only schema; keep it tracked                                                                                                                                                            | Approved                        |
| B1, B2             | Names proposed at WP-7; optional peers, promotable                                                                                                                                                           | Approved                        |
| Q-9                | PRE-1 and PRE-2 fixed in Core, PRE-3 pinned with tests ([v3.7.0](../../versions/v3.7.0/) step 1)                                                                                                             | **Approved 2026-12-19**         |
| Q-8                | Recommended: revisit files after the first release                                                                                                                                                           | **Proposed**                    |
| Q-10               | v4 stays on OpenAPI 3.1; a 3.2 document is refused                                                                                                                                                           | **Approved** (#235, 2026-12-27) |
| C1, C2             | Recommended: an `rc` first; scheduled CI for pinned-version interoperability                                                                                                                                 | **Proposed**                    |
| D3                 | The public commands start with `validate` and `generate` ([v3.7.0](../../versions/v3.7.0/))                                                                                                                  | **Approved 2026-12-19**         |
| WP-6               | `generate` on TypeScript 7 is deferred: neither fallback of decision 8 replaces `openapi-typescript`; TypeScript 7 projects keep the rest                                                                    | **Approved 2026-12-24**         |
| WP-7, B1           | The public API and packaging of `apixa validate` and `apixa generate`, with `validate --name` and `APX203` ([v3.8.0](../../versions/v3.8.0/))                                                                | **Approved 2026-12-24**         |
| A4 (changed)       | The Phase 1 spike stays after G-3: other documents and tests use it as evidence                                                                                                                              | **Approved 2026-12-24**         |
| D1, D2, D5, H1, H2 | Recommended: pagination and envelope stay inert; export is now in scope; other roadmap items stay parked; consistency notes become issues after M1; new version folders start from a fresh branch off `main` | **Proposed**                    |

## Sequence (planned; headings only until a milestone starts)

1. **Core prerequisites.** Per-status error schemas, the API description, the all-errors option, the security fixes.
2. **Export.** `defineApi()` to a strict OpenAPI 3.1 document, with Q-6 views, through Standard JSON Schema.
3. **Import.** The reader and generator of the Phase 2 specification and Phase 3 plan, revised for plain `.yaml` and
   for what the exporter emits.
4. **Round-trip gate and the CLI.** The CLI wraps external generators for PHP/Laravel and Python.

Version folders are created through `ship-changes` when each milestone starts, never earlier.

## What this changes

- **ADR 009:** the contract-first-only direction (Context, "A build step is required") is widened to both directions;
  decision 4 (`allErrors`) is amended; decisions 5 (parameter styles) and 7 (multipart) become staged rather than
  permanent; Q-5, Q-6, Q-7, Q-11 and Q-12 are answered here.
- **Phase 2 specification:** stays the reference for the profile the exporter emits and the reader accepts. FMT-1, FMT-2,
  SCH-20 and `APX081`, RSP-9 and the "authoring file" wording need a revision before Phase 3 starts.
- **Phase 3 plan:** its work packages are re-scoped under "Import"; the ordering above replaces its ordering.

## Consequences

- Core grows (additively) before any generator ships, so the first contract release depends on Core work.
- The exporter supports only libraries that implement Standard JSON Schema, and rejects constructs OpenAPI cannot hold
  (`Date`, `.transform()`) with a diagnostic.
- The `.apixa` file name no longer marks a contract; discovery moves to explicit paths or configuration.
- Supporting third-party generators creates a support expectation; the documentation must say that Apixa checks them and
  does not own them.
- Version numbering is not settled: the owner set `3.1.0` as the ceiling for the first milestone; the numbers of the
  following milestones are decided when each starts.

## Open questions

- A1 numbering beyond the first milestone.
- Whether Core lets a schema override the derived `create` and `update` body type: **answered** in the addendum (yes, at
  operation level); only `createMany` remains to be confirmed before the generator.
- Which libraries beyond Zod are verified for export: Valibot (through its wrapper) and ArkType were probed, see the
  addendum; the verified list is fixed by the export milestone's tests.
- The shape of the Core API description and of the all-errors setting (their own ADRs).
- The `proposed` rows of the register.
