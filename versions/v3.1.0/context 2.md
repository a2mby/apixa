# v3.1.0 — Context

Frozen milestone context. Living direction: [`docs/context.md`](../../docs/context.md). Decision record:
[ADR 010](../../docs/decisions/010-two-way-openapi-contracts.md) (owner answers of 2026-12-16).

## Goal

Give Core what the two-way OpenAPI contract work needs before any exporter, reader or generator is
written. ADR 010 makes the direction two-way: `defineApi()` exports a strict OpenAPI 3.1 document, and
an OpenAPI contract imports as a typed client. It also puts the Core changes first, as additive
(minor) changes, each with its own design ADR, issue and review:

- **Per-status error schemas** (Q-5). Core applies one `schema.error` to every non-2xx body. OpenAPI
  describes errors per status.
- **A Core API description.** A built client cannot describe its own definition as data, so an exporter
  has nothing to read.
- **A bounded, opt-in "all validation errors" option** (Q-7), which amends ADR 009 decision 4.

The security prerequisites PRE-1 to PRE-3 ([#171](https://github.com/a2mby/apixa/issues/171),
[#172](https://github.com/a2mby/apixa/issues/172), [#173](https://github.com/a2mby/apixa/issues/173)) are
**not part of this milestone yet**: ADR 010 proposes to fix PRE-1 and PRE-2 and pin PRE-3 (Q-9), and the
owner has not confirmed it.

## Success

Each of the three Core changes has an owner-approved design ADR and is implemented additively: every
existing `defineApi()` configuration keeps its behavior and its types. The contract specification no
longer contradicts ADR 010 where the decision is already made. Nothing in this milestone reads, writes or
generates a contract.

## Principles

- Core stays framework-agnostic and returns native promises (ADR 001). No schema library, YAML parser,
  Ajv or generator becomes a Core dependency.
- A change is additive. The owner capped the first milestone at `3.1.0` (decision A1). If a design cannot
  be additive, stop and ask the owner; do not exceed the cap.
- Design first: each Core change starts as an ADR that the owner approves, then is implemented.
- Do not silently invent behavior; unsupported input is reported, never dropped.
- Keep the repository honest: docs mark what is implemented and what is planned.

## Relationship to the later milestones

ADR 010 sequences four steps: Core prerequisites (this milestone), export, import, and the round-trip
gate with the CLI. Only this step has a version folder. The numbers of the later milestones are open and
are decided with the owner when each starts. The specification in
[`docs/contracts/`](../../docs/contracts/README.md) stays unimplemented and is not part of this
milestone's code.
