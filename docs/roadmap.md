# Roadmap

Future work that does not have a version folder yet. Do not implement those items all at once.

Release and milestone status live only in [`versions/README.md`](../versions/README.md). A merged
milestone is not an npm release. How npm versions are chosen is in the
[versioning and release policy](./guides/contributing/publish-a-release.md).

## Not released separately: v1.9.0 — DX and bug fixes

**Spec:** [versions/v1.9.0/](../versions/v1.9.0/)

This milestone was not completed or published on its own. Its first item was live pagination.
When the folder was opened, `pagination` shaped only types for live resources. The runtime mapping
(apixa's own shape, a `laravel` preset, a field-path object, and a `parseList` escape hatch) shipped
in stable `apixa@3.0.0`, not as a separate v1.9.0 release. Current pagination behavior is in
[conventions](./conventions.md) and the [pagination guide](./guides/features/pagination.md).

## Started: two-way OpenAPI contracts — step 1 is [v3.1.0](../versions/v3.1.0/), steps 2 to 4 are [v3.2.0](../versions/v3.2.0/), the public command is [v3.3.0](../versions/v3.3.0/), its interoperability gate is [v3.4.0](../versions/v3.4.0/), extensions and dialects are [v3.5.0](../versions/v3.5.0/), the public `generate` and G-5 are [v3.7.0](../versions/v3.7.0/), contract correctness and G-1 to G-3 are [v3.8.0](../versions/v3.8.0/)

**Record:** [ADR 010](./decisions/010-two-way-openapi-contracts.md) · specification (implemented, not released): [docs/contracts/](./contracts/README.md)

`defineApi()` exports a strict OpenAPI 3.1 document; an OpenAPI contract imports as a typed client; the CLI wraps
existing generators for backends and other languages. The first milestone is capped at `3.1.0`. Step 1 is v3.1.0;
steps 2 to 4 are v3.2.0 (internal package), v3.3.0 (`apixa export`), v3.4.0 (the interoperability gate G-4), v3.5.0
(vendor extensions and dialects), v3.7.0 (`apixa validate` and `apixa generate`) and v3.8.0 (every rule of the
specification, G-1 to G-3). The owner approved the public API and packaging (G-6) on 2026-12-24, so every gate is met; none is released. `generate` on
TypeScript 7 is deferred (WP-6). Order:

1. **Core prerequisites** ([v3.1.0](../versions/v3.1.0/)) — per-status error schemas, an API description a built client
   can return, a bounded opt-in "all validation errors" option. The security fixes in issues #171 to #173 (gate G-5) were
   approved on 2026-12-19 and implemented as step 1 of [v3.7.0](../versions/v3.7.0/): gate G-5 is met.
2. **Export** — `defineApi()` to OpenAPI through Standard JSON Schema, with `readOnly` / `writeOnly` request and response views.
3. **Import** — the loader, reader and generator of the Phase 3 plan, re-scoped for plain `.yaml`, with the round trip as a release gate.
4. **CLI and external generators** — PHP/Laravel (server and client) and Python (client), pinned and tested, not owned by Apixa.

5. **Consistency, safe defaults and diagnostics** (R1; **approved 2026-12-17, started as [v3.6.0](../versions/v3.6.0/)**, [ADR 014](./decisions/014-consistency-redesign-proposal.md)) — everything that needs no opt-in: retry decided by HTTP status, one error shape and clearer messages, development warnings (query-key collisions, `strict: false`), a path check, docs fixes. Five steps, each its own pull request; all five are implemented, every Tier 1 finding is a test and no public option or entry point was added; owner sign-off is not inferred.
6. **Consistency, additive options** (R2; **approved 2026-12-19, implemented as [v3.9.0](../versions/v3.9.0/), not released**) — shared options accepted at every scope, `schema.item`, `readOnly` POST operations, `safeToRetry`, a first-party `auth` refresh helper, `credentials`, a body `envelope`, partial-failure `bulk`, `apixa/lite`, `apixa doctor`.
7. **Consistency, one behavior** (R3; **approved 2026-12-19, implemented as [v3.10.0](../versions/v3.10.0/), not released**) — the changes that alter a default or a meaning: call shape, `schema.entity`, error family, honest lookups, resource identity in keys. They began behind `edition: "next"`; the owner removed that switch on 2026-12-27, so they apply to every client. See [what differs from `3.0.0`](./guides/migrations/from-3.0.0.md).

8. **Public `generate` and backend generators** (proposed on 2026-12-18, **approved 2026-12-19, implemented as [v3.7.0](../versions/v3.7.0/), not released**; it finishes the public side of steps 3 and 4). `apixa generate <file>` reads OpenAPI as JSON or YAML (it detects the format itself), writes the typed Apixa client definition and a normalized OpenAPI file, and with `-b <backend>` also generates the backend's route layer from that file, for example `apixa generate openapi.yaml -b laravel`. Apixa writes no generator of its own: it builds the OpenAPI file and runs a pinned existing tool, as [ADR 010](./decisions/010-two-way-openapi-contracts.md) already says, and uses whatever that tool produces, controllers and models included, where the tool is the better product. The first three backends are **Laravel** (`php-laravel`, stable), **Express** (`nodejs-express-server`, beta, "alpha" in its own help text) and **FastAPI** (`python-fastapi`, beta). A beta tool is pinned to an exact version, prints a one-line beta notice and runs in the interoperability gate G-4 so that a breaking change shows there first. Django is not in the list because OpenAPI Generator 7.28.0 has no Django server generator and no other reliable tool is known; the owner decided on 2026-12-19 that v3.7.0 ships without it, and `-b django` says so. `validate` and the other external generators become public in the same step.

Steps 5 to 7 come from a 20-system field test against `apixa@3.0.0` (56 findings in 12 root causes). Step 5 is v3.6.0, step 6 is v3.9.0 and step 7 is v3.10.0. Steps 5 and 6 are additive, step 7 is not. Where they touch steps 1 to 3 (error schemas, the Core API description, `readOnly` views), they build on those designs and never run beside them; see ADR 014.

Development continues as 3.x milestones (v3.10.0, then v3.11.0 and so on). A milestone is no release, and a finished roadmap step does not mean that v4 is ready: when v4 begins is the owner's decision. What is weak today is listed in [v3.10.0](../versions/v3.10.0/implementation-plan.md#open-weaknesses).

Backlog kept on purpose: the structural-only machine-readable schema (O-6), multipart and files (Q-8), parameters in the path of a contract resource. OpenAPI 3.2 (Q-10) is not planned for v4 (owner).

## Shipped in v3.0.0 — Core architecture overhaul

**Spec:** [versions/v3.0.0/](../versions/v3.0.0/) · [umbrella issue #112](https://github.com/a2mby/apixa/issues/112) · [ADR-007](./decisions/ADR-007-apixa-v3-unified-api-contract.md)

Implemented and verified the approved breaking redesign across operations (13 builtins, derived HTTP
kinds, positional `(id, body, options?)` write calls and `{ params }`), unified `middleware` hook objects (`{ onRequest?, onAttempt?, onAttemptResponse?, onResponse?, onError? }`), query/body serialization,
response processing (`unwrap`, `parse`, `validate`, `source`, `schema.response`, `emptyResponse`), safe transforms, and `paginationConfig` / per-operation
`pagination`, preserving existing advanced capabilities. The prereleases `3.0.0-rc.0` and `3.0.0-rc.1` were published first. Publication status is in
[`versions/README.md`](../versions/README.md).

## Historical milestone notes

The sections below record what each past milestone set out to do. They are not current release
status. Starter templates were still postponed when v1.8.1 was written; they later shipped under
[`templates/`](../templates/README.md).

## Previous: v1.8.1 — Laravel Real-World Backend Playground

**Spec:** [versions/v1.8.1/](../versions/v1.8.1/)

Independent Laravel 13 backend environment (local PostgreSQL/MongoDB playground in gitignored `manual-testing/backends/laravel-backend/`; starter templates were still postponed at this milestone and later shipped under `templates/`): native PostgreSQL,
MongoDB documents, empty API routing, configurable built-in CORS, local storage, separate
development/test/E2E environments, multi-worker local serving and production configuration
guidance. The author owns all future APIs and business behavior. No SDK integration, Node
dependency, application scenarios, npm release or deployment. v1.8.0 is merged (PR #106), CI Node
22/24 green; no owner sign-off inferred.

HTTP operations remain blocked for manual testing until the author adds real endpoints. The
playground currently provides seeded data and models, not application APIs.

## Merged: v1.8.0 — File Lifecycle, Performance & Production Hardening

**Spec:** [versions/v1.8.0/](../versions/v1.8.0/) (merged in PR #106; owner decisions resolved; CI Node 22/24 green; owner final sign-off not inferred)

- Secure-by-default redirects for ordinary requests (owner-approved breaking security correction; optional `redirectOrigins`)
- Hardening, not a feature family: audit lifecycle, atomicity, memory/CPU, stream ownership, security, transfer-session races, error consistency, mock/live parity and runtime compatibility across v1.1.0–v1.7.0
- Fix only confirmed defects (regression test first); document limits; no remote-file deletion, no distributed-transaction promises
- Deterministic fault injection and measured memory/CPU thresholds; one consolidated production guide
- Owner gates G1–G4; no public API, package or dependency without approval; no release

## Completed: v1.7.0 — Large Files & Advanced Transfers

**Spec:** [versions/v1.7.0/](../versions/v1.7.0/) (implemented, verified, merged as PR #104 and owner-signed-off 2026-11-11)

- Explicit advanced strategies through existing API operations and Core request infrastructure;
  ordinary small-file uploads/downloads remain unchanged and require no new configuration
- Lazy File/Blob chunks, protocol-supported sessions/resume, bounded sequential/parallel transfer,
  caller-owned typed checkpoints, authoritative reconciliation and safe per-part recovery
- Honest aggregate progress, integrity evidence, shared cancellation/deadlines and explicit controls
- Presigned upload/download security with owner-reviewed origins, credential and redirect policy
- Tested backend-mediated S3-compatible recipe without mandatory SDKs; public adapters only if justified
- Audit/reuse existing large streamed downloads; range resume only on a proven gap and explicit approval
- D1–D18 and the precise API proposal owner-approved; implemented through one Core pipeline, no new package/client

## Implemented, owner sign-off open: v1.6.0 — Advanced Framework & Consumer Integration

**Spec:** [versions/v1.6.0/](../versions/v1.6.0/) (implemented and verified; owner sign-off open)

- Hook-level runtime coverage of uploads, downloads, progress, cancellation, errors, mocks and
  invalidation through `useResourceQuery`, `useResourceMutation` and `useResource`
- React 18 **and** 19 runtime verification against the packed package (closes the gap recorded since v1.3.0)
- Next.js SSR/hydration rules for Blob, File and stream values; fixes only for audit-proven defects
- A tracked, Chromium-driven Next example for upload, download, progress, cancellation and validation
- No new hooks, packages or dependencies unless the owner approves a proven need

## Completed: v1.5.0 — Advanced Mock File Storage

**Spec:** [versions/v1.5.0/](../versions/v1.5.0/) (completed and verified (`pnpm verify`); owner sign-off recorded 2026-11-09)

- Extend the existing per-client in-memory mock store; no-config behavior and UUID refs remain
- Optional logical disks, safe virtual paths and configurable naming; metadata/listing on existing handles
- Lazy runtime-neutral fixtures connected to datasets, with bytes separate from records
- Ownership-aware replacement/deletion/reset and atomic managed file/record commits
- Preserve uploads, downloads, validation, transfer events, typing and browser/Node/SSR/Edge support
- Driver interfaces, real storage providers and broad lifecycle policy engines remain deferred
- Batch 0 decisions are locked: explicit fixture markers, strict opt-in refs and transactional managed handlers

## Implemented, owner sign-off open: v1.4.0 — File Validation, Middleware & Safety

**Spec:** [versions/v1.4.0/](../versions/v1.4.0/) (implemented and verified; owner sign-off open)

- Opt-in file rules on the existing `fileFields` options: per-file and total size, file count, MIME
  `accept`/`reject`, extensions, filename checks; operation-level overrides, one documented precedence
- One validation step in the existing pipeline (after request middleware, before serialization,
  transport and mock execution); no new hooks, no new package, no schema dependency
- Safe, typed `ValidationError` (`violations` with codes and paths, never contents or names)
- Streams and downloads bounded by pull-based counting (no unbounded buffering, backpressure kept);
  `maxResponseSize` for binary responses
- Mock/live parity; a rejected mocked write leaves the virtual file store untouched
- Explicit trust boundary: client validation is developer experience; the backend must re-validate

## Implemented, owner sign-off open: v1.3.0 — File Transfer Progress, Streaming & Reliability

**Spec:** [versions/v1.3.0/](../versions/v1.3.0/) (implemented and verified; owner sign-off open)

- One opt-in, typed `onTransfer` event mechanism (start, progress, complete, error, abort, with
  retry `attempt`) on `RequestOptions` and operations; no second client or package
- Download progress for every `responseType`; `total` only from trustworthy `Content-Length`
- Upload progress only where the runtime can observe bytes; otherwise an honest "unsupported"
  signal, never a fabricated percentage
- Streaming bodies with backpressure; a `stream` result stays cancellable and time-limited after the
  operation resolves; interrupted transfers classified consistently; retry rules unchanged
- Typed through builtins, custom operations, `ctx.request()` and hooks; verified through React
  18/19, packed npm consumers, Chromium, Node, Next, Vercel Edge and workerd

## Implemented, owner sign-off open: v1.2.0 — File Downloads & Binary Responses

**Spec:** [versions/v1.2.0/](../versions/v1.2.0/)

- Operation-level `responseType` (declarative operations; per call still wins) that **infers** the
  result type: `Blob`, `ArrayBuffer`, `string`, `ReadableStream`; metadata `response` still wins
- Download metadata through the existing `{ full: true }` `ApiResponse`, plus a pure
  `parseContentDisposition` helper
- Binary-safe pipeline: no JSON parsing, key transforms or builtin shaping; failed downloads keep a
  readable `HttpError` body; truthful 204 values for explicit binary modes
- Mock downloads read the v1.1.0 virtual file store from `mock` handlers (headers synthesized,
  isolation and reset preserved)
- Verified through React 18/19, packed npm consumers, Chromium, Node, Next SSR, Vercel Edge and
  workerd. Implemented and verified (`pnpm verify`); owner sign-off open. One published `apixa` package.

## Implemented, owner sign-off open: v1.1.0 — Advanced File Handling, first release

**Spec:** [versions/v1.1.0/](../versions/v1.1.0/)

- Resource-level `fileFields` (shorthand or `{ name }`), checked against the entity; reads keep
  `string` / `string[]`, eligible writes accept `File | Blob`
- JSON by default; multipart chosen automatically when a body holds binary values; operation
  `dataFormat` override; documented bracket / repeated-name serialization
- Minimal in-memory mock file storage (bytes separate from records, string references on reads)
- Binary-safe pipeline, `SerializationError`, React type compatibility; no new packages
- Implemented, verified (`pnpm verify`) and merged; owner sign-off open. One published `apixa` package.

## Release candidate: v1.0.0 — Query/mutation DX and single-package distribution

**Spec:** [versions/v1.0.0/](../versions/v1.0.0/)

- Step 1 (#62): `useResourceQuery` is query-only; `useResourceMutation` runs every write (create /
  update / delete / builtins / custom); controller split into query + mutation controllers
- Query workstream: native v5 options/results, typed built-in and declared custom reads,
  query-options factory, cache controller, cancellation, App Router hydration, and consumer builds
- Resource-wide `useResourceMutation`, the `useResource` facade, and Core `kind` classification
- Final packaging: one `apixa` npm package, private modular workspaces, optional framework peers
  and isolated public subpaths (ADR 005). Vue and Angular remain future work.
- This milestone published `apixa@1.0.0-rc.0` only. A stable `1.0.0` was not declared.

## Shipped: v0.1.0–v0.11.0

| Version | Topic                                                                  |
| ------- | ---------------------------------------------------------------------- |
| v0.11.0 | `ParseError`, single retry decision per attempt, `useResourceMutation` |
| v0.10.0 | Fully customizable operations; sixteen builtins                        |
| v0.9.0  | Flat resource mock configuration (`mock: "<dataset-id>"`)              |
| v0.8.0  | Unified TanStack Query resource integration (`useResourceQuery`)       |
| v0.7.0  | Thin Core, raw bodies, query serialization, envelopes, retry hooks     |
| v0.6.0  | Cancellation, timeouts, retries, middleware reshape                    |
| v0.5.0  | Local datasets, `@apixa/mocking`, FastAPI backend removed              |
| v0.4.0  | Entity-only `defineApi<T>()` state typing; markers removed             |
| v0.3.0  | `type<T>()` markers (removed in v0.4.0)                                |
| v0.2.0  | Default-first resource CRUD and partial overrides                      |
| v0.1.0  | Opt-in operations foundation                                           |

## Planned: remaining file-handling phase

The nine-phase file program is complete except phase 2 (extended CRUD/custom serialization), which
has no separate version folder because existing CRUD/custom-operation coverage is audited rather
than claimed fully exhaustive. A dedicated React Hook Form adapter is a separate optional
milestone, not part of this roadmap's active line.

## Later: developer experience follow-ups

- ~~Optional schema validation hooks~~ — per-operation Standard Schema V1 `schema` and optional `apixa/validation` shipped in `apixa@3.0.0` (ADR-006)
- Operation `deprecated` / versioning metadata
- Dataset catalog codegen from `datasets/manifest.json` (tooling, not library surface)
- `crud<>()` preset
- Online dataset catalog (browse/download); local datasets only today

## Later: integrations and runtime

- Vue, Angular and other framework adapters (each with its own public subpath and optional peers)
- Browser and server convenience packages
- Secure server-only configuration (secrets must not leak to browser bundles)
- Ranged/resumable downloads (streamed downloads already exist)
- Additional transports extracted from Core
- OpenAPI import/export

## Later: platform

- Reusable resource definitions and API versioning
- A language-independent `.apixa.yaml` contract (specified, **not implemented**: [docs/contracts/](./contracts/README.md), plan in [phase-3-plan.md](./contracts/phase-3-plan.md))
- Observability and tracing
- CLI tooling and optional code generation
- Plugin ecosystem

## Dependency direction (all phases)

```text
integrations → core
core ↛ integrations
```

Core remains framework-agnostic. Caching and UI state management stay outside Core.
