# Versions

Each folder under `versions/` freezes the coding contract for one milestone.

## How it works

1. Living direction lives in [`docs/`](../docs/) (`context`, `architecture`, `roadmap`, `conventions`, ADRs).
2. When a milestone starts, create `versions/vX.Y.Z/` with the four files below.
3. Implement against that folder until acceptance criteria pass.
4. Do **not** create empty future version folders. Describe later work in [`docs/roadmap.md`](../docs/roadmap.md) until that milestone begins.

## Required files per version

| File                     | Purpose                                           |
| ------------------------ | ------------------------------------------------- |
| `context.md`             | Frozen subset of project context for this release |
| `scope.md`               | Explicit in / out                                 |
| `implementation-plan.md` | Ordered smallest-path plan                        |
| `acceptance-criteria.md` | Checklist that gates “done”                       |

## Current

**[v4.0.0](./v4.0.0/)** — in development: an audit of v3.10.0, the original size budgets, exports of real definitions, generated servers that run, and the evidence for the open decisions; owner approval pending; not released. The folder records the work toward v4 and bumps no version.

Previous: [v3.10.0](./v3.10.0/) — ADR 014 R3 (`edition: "next"`), a review of R2, contract views and an audit of the packages; implemented in one pull request; merged; owner approval pending; not released. The number is the next free one, not a release decision.

Previous: [v3.9.0](./v3.9.0/) — ADR 014 R2: all Tier 2 options (auth refresh, retry safety, read-only `POST`, response limits, identity and sensitive queries, schemas and wire formats), `apixa/lite` with plugins, `apixa/contract` and `apixa doctor`; implemented in one pull request; merged; owner approval pending; not released, and no npm release before v4 is implemented and audited (owner).

Previous: [v3.8.0](./v3.8.0/) — contract correctness: the reader and generator behind `apixa validate` and `apixa generate` follow every rule of the approved specification (all 23 gaps closed), and gates G-1, G-2 and G-3 run in CI; G-1 to G-6 are met; owner approval of the specification changes, public API and packaging recorded 2026-12-24; not released.

Previous: [v3.7.0](./v3.7.0/) — roadmap step 8: gate G-5 (PRE-1 to PRE-3), then `apixa validate` and `apixa generate` as public commands, with `-b laravel|express|fastapi` running a pinned OpenAPI Generator; no Django; all five steps implemented in one pull request (owner, 2026-12-20); G-5 met; owner sign-off not inferred; not released.

Previous: [v3.6.0](./v3.6.0/) — ADR 014 R1, the 15 safe consistency fixes (retry decided by HTTP status, error shape, development warnings, types, a path check, docs and a size check); all five steps implemented and every Tier 1 finding is a test; owner sign-off not inferred; not released.

Previous: [v3.4.0](./v3.4.0/) — the interoperability gate G-4: a pinned CI job where the official OpenAPI validator, Redocly, YAML loaders and the Python and PHP/Laravel generators check what Apixa writes; merged.

Previous: [v3.3.0](./v3.3.0/) — the public `apixa export <file>` command: the published `apixa` gains a `bin` that exports a `defineApi()` client as OpenAPI; merged, not released.

Previous: [v3.2.0](./v3.2.0/) — two-way OpenAPI contracts: export, import and an internal command layer in the private `@apixa/contract` package; merged, nothing public until v3.3.0.

Previous: [v3.1.0](./v3.1.0/) — Core prerequisites for two-way OpenAPI contracts; per-status error schemas and `describeApi` are in Core, its decisions are not all signed off.

Previous: [v3.0.0](./v3.0.0/) — coordinated Core architecture overhaul; stable `3.0.0` is published on npm.

Previous in-progress work: [v1.9.0](./v1.9.0/) — live pagination and DX fixes; not completed or shipped.

## Milestone status

A merged milestone is not an npm release. "Owner sign-off" is recorded only when the owner states it;
an unchecked frozen box is not inferred as passed.

| Version | Status                                                                                                          | Topic                                                     |
| ------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| v4.0.0  | In development, in one pull request; owner approval pending; not released                                       | Audit, size, contract exports and generated servers       |
| v3.10.0 | Merged; owner approval pending; not released                                                                    | ADR 014 R3, contract views and an audit before v4         |
| v3.9.0  | Merged; owner approval pending; not released                                                                    | ADR 014 R2: additive options, lite entry, doctor          |
| v3.8.0  | All six steps implemented in one pull request; G-1 to G-6 met; owner approval recorded 2026-12-24; not released | Contract correctness and production readiness             |
| v3.7.0  | All five steps implemented in one pull request; G-5 met; not released                                           | Public `validate` and `generate`, backend generators, G-5 |
| v3.6.0  | Started; all five steps implemented, milestone boxes met; owner sign-off not inferred; not released             | ADR 014 R1: safe consistency fixes                        |
| v3.5.0  | Started; extensions and dialects accepted, G-4 met (job green on #199); not released                            | Reader and generator for GAP-19 and GAP-21                |
| v3.4.0  | Started; gate G-4 runs in CI, clauses 4 and 5 closed by v3.5.0; not released                                    | Interoperability gate G-4                                 |
| v3.3.0  | Started; one public command (`apixa export`), not released; G-4 met since v3.5.0, G-5 since v3.7.0              | The public `apixa` bin                                    |
| v3.2.0  | Started; internal package only, no public name; not released                                                    | Two-way OpenAPI contracts: export, import, command layer  |
| v3.1.0  | Core changes merged (per-status errors, `describeApi`); owner sign-off not inferred; not released               | Core prerequisites for two-way OpenAPI contracts          |
| v3.0.0  | Stable `3.0.0` published on npm `latest` (after `3.0.0-rc.0` / `3.0.0-rc.1`)                                    | Coordinated Core architecture overhaul                    |
| v1.9.0  | Carried forward into v3 where applicable; not released separately                                               | DX and bug fixes, starting with live pagination           |
| v1.8.1  | Environment verified locally; PR CI and owner sign-off remain delivery gates                                    | Laravel/PostgreSQL/MongoDB playground                     |
| v1.8.0  | Merged as PR #106 (`b0cf6b4`); CI Node 22/24 green; owner final sign-off not inferred                           | File lifecycle, performance and production hardening      |
| v1.7.0  | Completed, verified, merged as PR #104; owner-signed-off 2026-11-11                                             | Large files and advanced transfers                        |
| v1.6.0  | Implemented and verified; merged as PR #102; owner sign-off open                                                | Advanced framework and consumer integration               |
| v1.5.0  | Completed and verified (`pnpm verify`); owner-signed-off 2026-11-09                                             | Advanced mock file storage                                |
| v1.4.0  | Merged and verified; owner sign-off open                                                                        | File validation, middleware and safety                    |
| v1.3.0  | Merged; owner sign-off open                                                                                     | Transfer progress, streaming and reliability              |
| v1.2.0  | Merged; owner sign-off open                                                                                     | Downloads and binary responses                            |
| v1.1.0  | Implemented, verified and merged; owner sign-off open                                                           | Advanced file handling, phase 1                           |
| v1.0.0  | Release candidate only — `apixa@1.0.0-rc.0` is published; stable `1.0.0` not declared                           | Query/mutation DX and single-package distribution         |
| v0.11.0 | Shipped — `ParseError`, single retry decision, `useResourceMutation`                                            | Harden v0.10.0                                            |
| v0.10.0 | Shipped — fully customizable operations, sixteen builtins                                                       | Operation customization                                   |
| v0.9.0  | Shipped — flat resource mock configuration                                                                      | Mock syntax                                               |
| v0.8.0  | Shipped — unified TanStack Query resource integration                                                           | React integration                                         |
| v0.7.0  | Shipped — thin Core, plugin seams, raw bodies and retry hooks                                                   | Core seams                                                |
| v0.6.0  | Shipped — abort, retries, timeouts, thin middleware                                                             | Reliability                                               |
| v0.5.0  | Shipped — local datasets and `@apixa/mocking`; backend removed                                                  | Mocking foundation                                        |
| v0.4.0  | Shipped — entity-only `defineApi<T>()` state typing                                                             | State typing                                              |
| v0.3.0  | Shipped — `type<T>()` markers (removed in v0.4.0)                                                               | Historical typing                                         |
| v0.2.0  | Shipped — default-first resource CRUD                                                                           | Default operations                                        |
| v0.1.0  | Shipped — opt-in operations foundation                                                                          | Foundation                                                |

## Later (roadmap only)

Schema hooks, Vue/Angular adapters, authenticated/provider storage, ranged downloads, OpenAPI and
other future work stay in [`docs/roadmap.md`](../docs/roadmap.md) until each milestone starts.
Do not create those folders in advance.
