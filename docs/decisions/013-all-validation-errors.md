# 013 — All validation errors

Status: **proposed, awaiting owner approval; nothing implemented.** Design ADR for issue
[#180](https://github.com/a2mby/apixa/issues/180), the third Core prerequisite of
[ADR 010](./010-two-way-openapi-contracts.md) (Q-7: a bounded, opt-in "show all validation errors" option with a simple call
shape; it amends [ADR 009](./009-universal-api-contracts.md) decision 4). Part of milestone
[v3.1.0](../../versions/v3.1.0/). **This ADR finds that the premise of the issue is mostly not true for Core, and proposes
no Core change in the first release.** The owner decides.

## Context

### What the issue assumed

ADR 009 decision 4 made Ajv's `allErrors` a development-only option and defaulted validation to the first error. Issue #180
and the v3.1.0 acceptance criteria then assumed that Core reports only the first error by default and needs an opt-in to
report all of them.

### What Core does (probed on 2026-12-16)

- **Core reports every issue the validator returns.** `validateSync` and `validateAsync`
  (`packages/core/src/schema/validate.ts`) call `schema["~standard"].validate(value)` and, on failure, throw a
  `SchemaValidationError` with all the returned issues. Core stops nowhere.
- **Zod 4.6.7, Valibot 1.6.0 and ArkType 3.0.10 each return both issues** for an object with two invalid fields. First-error
  behavior is not their default.
- **Core already has a shipped cap, but on what it keeps, not on the work.** `SchemaValidationError.issues` keeps at most
  `MAX_VIOLATIONS = 20` (`packages/core/src/errors/validation-error.ts`). The earlier claim in the v3.1.0 plan that the cap
  "exists only in the spike" was wrong. The spike's adapter caps at `maxIssues: 100`
  (`tests/contract-spike/support/standard-schema-adapter.ts`), a different number in a different layer.
- **Core cannot make a validator report more.** A Standard Schema validator is a precompiled object. Core's declared
  `validate` type accepts `options.libraryOptions`, but Core never passes any, and no `allErrors` key is standard: it would
  mean something only to a library that defines it.
- **First-error is a property of one kind of validator: the Ajv ones the future generator will emit.** Ajv's `allErrors` is a
  compile-time flag. The spike measured why it is off by default (`tests/contract-spike/README.md`, "Ajv security"):

| hostile payload                                    | `allErrors: true`             | `allErrors: false` |
| -------------------------------------------------- | ----------------------------- | ------------------ |
| 100k invalid array items                           | 25.7 ms, 300000 errors, 55 MB | 0.2 ms, 1 error    |
| `uniqueItems` over 4k objects, root already failed | 229 ms (quadratic)            | 0 ms               |

Capping the issue **list** does not cap that work or memory: Ajv has already done it. Only a bound on the payload does.
Core already has one for responses: `maxResponseSize`, per operation.

## Decision (proposed)

### 1. No Core change in the first release

Core already reports all issues up to its cap, for every library. A Core switch that claims to "show all errors" would either
do nothing for Zod, Valibot and ArkType (they already do) or change nothing for any validator Core does not control. The
issue's Stage 2 is therefore **not needed** for Core. What changes is the wording of the criteria (section 5).

### 2. The option belongs to the generated validators

The contract generator (the import milestone) compiles Ajv validators into Standard Schema objects. The option is a
**generation setting** with a simple shape, `allErrors`, and it controls only validators Apixa itself generates:

- `allErrors: false` (default): first error, as ADR 009 decision 4.
- `allErrors: true`: all errors, **request side only** (the `body` and `query` validators): the data the application builds
  and sends. Response and error validators stay first-error, because their input is untrusted.
- Refused for production builds, as today? Open (D-2).

The cap stays what Core already enforces on the error (20). The adapter should not collect more than that (a lower
`maxIssues` than the spike's 100), so no work is spent on issues that are then dropped from the error.

### 3. A per-call switch is possible later, and is not proposed now

Standard Schema lets a caller pass `options.libraryOptions` to `validate`. Core could carry a setting
(`settings.validation` or a call option) to that argument, and Apixa's generated adapter could hold a first-error and an
all-errors variant and choose by `libraryOptions.allErrors`. Third-party validators would ignore it. That is a Core API
addition on every call shape, and ADR 014's consistency work is moving call shapes at the same time. Deferred (D-1).

### 4. Amendment to ADR 009 decision 4

Decision 4 changes from "`allErrors` is a development-only option refused for production builds" to: **first-error is the
default of generated validators; request-side all-errors is an opt-in generation setting; response and error validators are
always first-error; Core keeps its issue cap.** ADR 010 already records that decision 4 is amended; this ADR is what it
amends to, once approved. ADR 009 itself is not edited here (its open-question list is pinned by a test).

### 5. Corrections to the milestone documents (made in this pull request)

- `versions/v3.1.0/acceptance-criteria.md`: "the default stays first-error" is replaced by what is true of Core.
- `versions/v3.1.0/implementation-plan.md`: the cap exists in Core (20) and in the spike (100).
- `versions/v3.1.0/scope.md`: the all-errors row says the stage-2 Core change may not be needed.

## Consequences

- No Core change and no new public name for this work package; the v3.1.0 milestone shrinks by one implementation step.
- A contract user can opt into richer request errors during development without weakening the response path.
- The "bounded" in Q-7 means bounded in what is reported and, for requests only, in what is accepted into the validator; for
  responses the bound is `maxResponseSize`, not the cap.
- If the owner wants one call shape for all libraries (D-1), it is a Core API change and needs its own design.

## Open questions for the owner

- **D-1.** No Core change (proposed), or a Core pass-through of `libraryOptions` per client or per call now?
- **D-2.** Is request-side `allErrors: true` allowed in a production build (proposed: yes, because the data is the
  application's own), or refused outside development as in ADR 009?
- **D-3.** Should response and error validators ever be allowed `allErrors` (proposed: never, in 1.x)?
- **D-4.** What lower cap should the generated adapter use (proposed: 20, to match `MAX_VIOLATIONS`)?

State of the code on 2026-12-27: Core reports every issue its validator returns and prints at most 20. Generated validators
always stop at the first issue, so the cap of 100 in the generated adapter has no effect today. None of the four blocks v4:
each proposal keeps what the code does now, and D-2 can be added later without a breaking change.

## Stage 2 (after approval)

If D-1 is "no Core change": none for Core. The work moves to the import milestone (WP-5): the `allErrors` generation setting,
the lower `maxIssues`, and tests that pin each phase's behavior.

If D-1 is the pass-through: Core touches `packages/core/src/schema/validate.ts` (pass `libraryOptions`), the call-option and
settings types, `docs/guides/features/schemas.md` and `docs/conventions.md`; tests with a fake validator that records the
options it receives, and with Zod to show the option is ignored.
