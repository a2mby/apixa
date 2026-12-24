# v3.9.0 — Context

Frozen milestone context. Living direction: [`docs/context.md`](../../docs/context.md). The design is
[ADR 014](../../docs/decisions/014-consistency-redesign-proposal.md), Tier 2 of clusters C1 to C12. Opened by
[#231](https://github.com/a2mby/apixa/issues/231). R1 (Tier 1) was [v3.6.0](../v3.6.0/).

## Goal

Every Tier 2 finding of ADR 014 is an additive option or entry point of Apixa 3.x, with a test that names the finding.

## Why now

The owner approved R2 on 2026-12-19 and asked for all of it in one coordinated cycle after v3.8.0 was merged.

## Success

- A client that sets none of the new options behaves as it did in v3.8.0, except for the changes listed in the plan.
- Each finding has a test in `tests/` that names its F number.
- What is not finished is listed in the plan, not left out.

## Principles

- Security and correctness defects come before convenience options.
- The new options reuse the existing layers, middleware and pipeline. Core is not redesigned.
- One public npm package.

## Not a release

The owner decided that no npm release happens until Apixa v4 is implemented and independently audited. Nothing here is
versioned, tagged or published.
