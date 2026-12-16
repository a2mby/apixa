# v3.1.0 — Implementation plan

Decision record: [ADR 010](../../docs/decisions/010-two-way-openapi-contracts.md). Each work package has
its own issue, branch and pull request. Add behavioral regression tests before each change, use a fake
or injectable `Transport`, and keep every change additive.

## Ordered steps

1. [#176](https://github.com/a2mby/apixa/issues/176): record ADR 010, open this folder. No code.
2. [#177](https://github.com/a2mby/apixa/issues/177): revise the specification points that ADR 010
   decides now (FMT-1, FMT-2). Mark SCH-20, `APX081` and RSP-9 superseded; write their replacements only
   after the designs they depend on are approved. Documentation only.
3. [#178](https://github.com/a2mby/apixa/issues/178): design ADR for per-status error schemas. Stop for
   owner approval, then implement in Core. This comes first (ADR 010, decision 3).
4. [#179](https://github.com/a2mby/apixa/issues/179): design ADR for the Core API description. Stop for
   owner approval, then implement. The public name is proposed in the ADR and approved by the owner.
5. [#180](https://github.com/a2mby/apixa/issues/180): design ADR for the bounded all-errors option, with
   the amendment text for ADR 009 decision 4. Stop for owner approval, then implement.
6. [#171](https://github.com/a2mby/apixa/issues/171) to [#173](https://github.com/a2mby/apixa/issues/173):
   only after the owner confirms Q-9. Until then they stay open and out of this plan's order.

The three design ADRs are independent and can be written in parallel; their implementations follow the
order above. The owner decides whether and when this milestone publishes; the number of any later
milestone is decided with the owner.

## Design boundaries

- Additive only. Existing configuration, types and error behavior stay as they are.
- A built-in client keeps its frozen shape. The API description is obtained through an explicit accessor
  proposed in its ADR, not by changing what a client exposes.
- The description is plain, serializable data and never carries a transport, a token provider, middleware
  or a secret.
- All-errors stays bounded by a cap on issues; the ADR decides where the cap lives (see the touch areas).
- Q-6 is already answered for Core: `schema.body` on an operation overrides the derived `create`,
  `update` and `patch` body type (`tests/core/schema-types.test.ts`). It is operation-level only, because
  a resource `schema` rejects `body`. The ADR for the exporter and generator uses this, and does not need
  a Core change for it.

## Expected touch areas

Design steps: `docs/decisions/`, `docs/story.md`, `docs/contracts/`. Implementation steps, once each ADR
is approved: `packages/core/src/{types,operation,request,errors}/`, `src/` for any approved export, `tests/core/`,
`docs/conventions.md` and the guides. Each issue records its narrower file and test list. The
100-issue cap that ADR 009 and ADR 010 call "the adapter's cap" exists today only in the unpublished
spike (`tests/contract-spike/support/standard-schema-adapter.ts`, `maxIssues: 100`), not in Core or
`packages/validation`; the all-errors ADR must say where the cap lives in shipped code.

## Non-steps

No exporter, reader, generator, CLI, `packages/contract`, new package, new dependency, template change or
release. No Core change before its ADR is approved.
