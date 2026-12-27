# 014 — Consistency redesign: one meaning per word, one error family, one call shape

Status: **proposed (owner answers of 2026-12-16: additive only, within 3.x); R1 approved on 2026-12-17 and started in [`versions/v3.6.0/`](../../versions/v3.6.0/) (decisions R-1, R-2 and R-4); R2 and R3 approved on 2026-12-19 with R-3 (`edition` is the mechanism); R2 is implemented in [`versions/v3.9.0/`](../../versions/v3.9.0/), not released; R3 is implemented in [`versions/v3.10.0/`](../../versions/v3.10.0/) without a switch, not released; R-5 is implemented as proposed; its approval is not recorded.** It was
sequenced **after** the two-way OpenAPI contract work of [ADR 010](./010-two-way-openapi-contracts.md), which is merged: see
[`docs/roadmap.md`](../roadmap.md) steps 5 to 7. Nothing here changes what ADR 010 or [`versions/v3.1.0/`](../../versions/v3.1.0/)
decided. Items that need an owner ruling are listed under "Decisions for the owner". Implementation steps start only after the
owner approves the design of their tier, the same rule the v3.1.0 steps follow.

> **Changed on 2026-12-27 ([#237](https://github.com/a2mby/apixa/issues/237)):** the owner withdrew R-3. There are no editions: every Tier 3 change is the only behaviour, `edition` is an
> unknown option, and development continues as v3.10.0. "How it stays additive" and each "edition next" below are history.
> The published `apixa@3.0.0` differs, see [the changes since it](../guides/migrations/from-3.0.0.md).
>
> Two details differ from the text below. The resource identity comes **after** `queryKey`, not before it (C6), so a hand-written prefix
> such as `invalidateQueries({ queryKey: ["users"] })` still matches. And `schema.input` checks a body that request middleware replaced.

## Context

A field test built 20 backends and 20 frontends (Express, Fastify, Hono and `node:http`; React, Next.js, Vue, Svelte, Preact, Angular,
vanilla TypeScript and a Node CLI) against the published `apixa@3.0.0`. It produced 56 reproducible findings (50 flaws and 6 documented
defaults that still caused problems), each with a probe that fails or passes without a backend. The evidence lives outside this
repository, in the local folder `~/Desktop/apixa-field-test/` (`REPORT.md`, `FINDINGS.jsonl`, `probes/`, `bench/`); the `F-nnn` ids below
refer to `FINDINGS.jsonl`. It is not committed here. If the owner wants the probes to be the acceptance suite, they would move into
`tests/` through their own issue.

The findings are not 56 problems. They share 12 root causes, listed first. The most important are a fragmented error model,
options that inherit unevenly, no single call shape, one word with several meanings, and types that disagree with runtime.
Core's good parts are unchanged by this record: it keeps native `Promise<T>`, stays free of React and TanStack Query, and keeps custom
endpoints ahead of conventions.

## Diagnosis: 56 findings, 12 root causes

Most findings are not 56 problems. They are the same few design habits showing up in different places.

| #   | Root cause                                                                                                                                                                                                                                            | Example from the field test       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| C1  | **The error model is fragmented.** Failures are `HttpError`, `SchemaValidationError`, `MockError`, `ValidationError`, platform `TypeError`, each with a different shape, and a body-schema mismatch changes behaviour (skips retry).                  | F-006, F-058, F-036, F-065        |
| C2  | **Options inherit unevenly.** `retry`, `headers`, `timeout` inherit root to operation. `schema.error`, `maxResponseSize` and the request-transform target do not, or apply to more than you meant.                                                    | F-002, F-024, F-027               |
| C3  | **There is no single call shape.** Builtins are positional, declarative ops take bodies and `params` differently, function ops own their signature, a custom op named `update` silently inherits the builtin shape, DELETE defaults to having a body. | F-004, F-005, F-007, F-022, F-062 |
| C4  | **One word, several meanings.** `schema.response` means "each row" on a resource and "the whole page" on a paginated operation; an omitted `query` is valid in types but not at runtime; list `query` is untyped.                                     | F-042, F-045, F-017, F-012        |
| C5  | **Read/write is derived from the HTTP verb**, so a POST that only reads (GraphQL, RPC, search) is a write, and the auth-refresh recipe depends on the retry policy by verb.                                                                           | F-043, F-008, F-009               |
| C6  | **Cache identity is the caller's job.** The key does not contain the resource, tenant or user, so collisions and cross-user bleed are silent.                                                                                                         | F-054, F-056, F-035               |
| C7  | **Types and runtime disagree.** Inference flips under `strict: false`, a typed pagination constant widens `getAll`, inline `defineApis` hooks lose contextual types.                                                                                  | F-047, F-014, F-044               |
| C8  | **Lookups are not honest.** `getBy`/`findFirst` return the first row even if it does not match; `exists` knows only 404.                                                                                                                              | F-011, F-020, F-064               |
| C9  | **Wire reality has no declarative escape hatch.** Body envelopes, cookies/credentials, partial-failure bulk, 304, reset-header rate limits, colon custom methods.                                                                                     | F-018, F-019, F-034, F-025        |
| C10 | **Limits are opt-in everywhere.** No root `maxResponseSize`, `..` paths accepted.                                                                                                                                                                     | F-038, F-060                      |
| C11 | **`defineApi` is monolithic.** 50.8 KB gzip for one `getAll`, mock and transfer code included.                                                                                                                                                        | F-061                             |
| C12 | **Docs and diagnostics lag the code.**                                                                                                                                                                                                                | F-049 to F-052                    |

## Seven consistency laws

Every proposed change below is justified by one of these. They are also the review checklist for future features.

1. **One name, one meaning.** A config key means the same thing wherever it appears. If it needs two meanings, it needs two names.
2. **Every shared option inherits at every scope.** Root, resource and operation accept the same shareable set. A table in the docs is generated from code and tested.
3. **One call shape.** `op(input?, options?)`. `input` is the body or the filter; `options` carries `params`, `query`, `headers`, `signal`, and so on. No operation takes its path parameters or options positionally.
4. **Types equal runtime.** If TypeScript lets you omit it, the runtime accepts it. If inference cannot be trusted (non-strict config), it says so at compile time.
5. **One error family.** Everything Apixa throws extends `ApiError`, has `code`, `retryable`, `operation`, and a safe `toJSON()`. Body validation never changes the class or the retry decision.
6. **Semantics are declared, never inferred from names or verbs alone.** Read vs write, retry safety and replay safety are explicit properties with sensible defaults.
7. **Safe by default, loud on ambiguity.** Ambiguous input is rejected or warned about in development. Resource limits exist unless disabled.

## How it stays additive: editions

Laws 1 to 3 cannot all be satisfied without changing some defaults (for example DELETE having no body). Additive-only means those changes must be opt-in. The mechanism, borrowed from Rust:

```ts
defineApi({
  baseURL,
  edition: "next",          // 3.x preview of the consistent behaviour; omitted = today's behaviour
  resources: { ... },
});
```

- Omitted `edition` behaves exactly like 3.0.0. No existing client changes.
- `edition: "next"` switches every **Tier 3** item below on at once. It is a single switch, not 30 flags, so teams adopt it as a unit and `apixa doctor` can verify it.
- A later major release (not part of this proposal, number open) could make `"next"` the default and keep `edition: "3"` for the old behaviour.

Each change is tiered:

- **Tier 1, no opt-in.** Bug-class or safety corrections, development warnings, docs. The only behaviour changes are ones the docs already promise. Called out in the changelog.
- **Tier 2, new option.** New keys and entry points. Old defaults untouched.
- **Tier 3, `edition: "next"`.** A default or meaning changes, but only for clients that opt in.

## The changes

### C1. One error family (laws 5, 7)

Problems: a non-matching `schema.error` turns a 502 into `SchemaValidationError` and skips retry (F-006); mock 404 is `MockError` while live is `HttpError` (F-058); `NetworkError` says "fetch failed" (F-036); errors carry three always-undefined fields (F-065); oversize is a generic `ValidationError` (F-039); error bodies keep wire casing (F-028).

- **Tier 1:** retry is decided from the HTTP status before any body validation. A mismatched error body no longer prevents a retry.
- **Tier 1:** define `advancedTransfer`, `transfer`, `cause` only when set; add `toJSON()` that omits empties and secrets.
- **Tier 1:** `NetworkError` message includes `resource.operation` and attempt (`items.getAll: network request failed (attempt 3/3)`). The URL stays redacted.
- **Tier 2:** export `RESPONSE_TOO_LARGE` as an `ApiError` code and document it.
- **Tier 3:** a body that fails `schema.error` throws `HttpError` (status intact) with `.bodyIssues`, instead of `SchemaValidationError`. `error.data` is the raw body when unmatched.
- **Tier 3:** `MockError` for a missing record extends `HttpError` (status 404) so `isHttpError(e) && e.status === 404` works live and mocked.
- **Tier 3:** `transforms.response` applies to error bodies.

```ts
// today with schema.error and a gateway 502 {error:"bad gateway"}: SchemaValidationError, 1 attempt
// edition next: HttpError { status: 502, data: {error:"bad gateway"}, bodyIssues: [...] }, 3 attempts
```

Acceptance (field test): `probes/recheck.ts` line F-006 prints `HttpError` and 3 attempts under both configs.

### C2. Every shared option inherits at every scope (law 2)

- **Tier 2:** accept `schema.error`, `maxResponseSize`, `responseAccept` at root and resource level (inherit to operations, `false` disables). F-002, F-038.
- **Tier 2:** `schema.error` is ignored (not a `ConfigError`) for operations whose `responseType` is not JSON. F-024.
- **Tier 2:** `transforms.request` accepts `{ query: ..., body: ... }` targets besides today's single config. F-027.
- **Tier 1:** a generated "option x scope" table in the docs, produced from the same validator that rejects unknown keys. A test fails if code and table differ.

### C3. One call shape (law 3)

- **Tier 1:** a custom operation whose name equals a builtin and that has no `:id` in its path logs a development warning ("`update` reuses the builtin signature `(id, body)`; rename or set `signature: 'declared'`"). F-007.
- **Tier 2:** `signature: "declared"` on an operation derives its arguments from its own `path` and `hasBody`, never from a builtin of the same name. F-007, F-022.
- **Tier 3:** `signature: "declared"` is the default; `DELETE` and `GET` default to `hasBody: false`. F-004.
- **Tier 3:** derived create/update bodies omit keys that appear as path parameters, and `createMany`/`update`/`patch` take their input type from a single declared create input (`schema.input`). F-005, F-062.
- **Tier 3:** "no content" is `undefined` for every operation and every `emptyResponse`; `nullable()` schemas accept it. F-053.
- **Tier 2:** `fileFields` accepts names that are not on the stored entity when `schema.input` declares them. F-031.

```ts
// proposed, edition next
cart: { path: "/cart/items", operations: {
  remove: { method: "DELETE", path: "/:productId" },   // remove({ params: { productId } }) : no body argument
}}
```

### C4. One word, one meaning (law 1, 4)

- **Tier 2:** `schema.item` on paginated operations validates each row; `schema.response` keeps validating the whole result. F-042.
- **Tier 3:** at resource level the key is `schema.entity`; `schema.response` there becomes an alias that warns. One meaning of `response` everywhere: what the call returns.
- **Tier 2:** `paginationConfig` accepts an `extras` shape so keys like `facets` are typed. F-063.
- **Tier 2:** a resource-level `list: { unwrap, parse }` declaration that applies to every collection-returning builtin (getAll, getMany, findFirst, getBy). F-012.
- **Tier 1:** an omitted `query` validates as `{}` when `schema.query` has only optional fields (matches the types). F-045.
- **Tier 2:** `schema.query: "infer"` derives allowed filter keys from the entity; unknown keys are a type error. F-017, F-015 (a per-call `select` projection skips the entity schema).

### C5. Read, write and retry safety are declared (law 6)

- **Tier 2:** `readOnly: true` on any operation (including POST) makes it a read: `useResourceQuery` accepts it, the hooks cache it, GET-only rules do not apply. F-043. Default stays verb-derived.
- **Tier 2:** `safeToRetry: true | false` and `safeToReplay` per operation, defaulting from today's verb table. `retry()` after a 401 is allowed for every method (a rejected request had no side effect), unless the operation declares `safeToRetry: false` (corrected after the R2 review: a declaration is never overridden). F-008, F-009.
- **Tier 2:** a first-party auth hook that owns single-flight refresh:

```ts
defineApi({
  auth: {
    token: () => session.access,
    refresh: async () => {
      /* call your refresh endpoint, store tokens */
    },
    on401: "refresh-once-and-retry", // coalesces concurrent 401s, skips if the token already rotated
  },
});
```

F-010. It compiles down to the existing `onAttempt`/`onAttemptResponse` hooks, so Core gains no new transport concept.

### C6. Cache identity is part of the key (law 7)

- **Tier 1:** a development warning when two different resources use the same `queryKey`. F-054.
- **Tier 3:** generated keys include the resource identity. Existing explicit `queryKey` values still work; they are prefixed. F-054.
- **Tier 2:** `ApixaProvider identity={userOrTenantId}` clears or re-scopes the cache when it changes. F-056.
- **Tier 2:** hook option `sensitive: true` keeps a query out of `dehydrate()` and out of devtools keys. F-035.
- **Tier 2:** nested resources accept `params` in the `query:` shorthand (it is the same call as `operation` plus `args`). F-046.
- **Tier 2:** `prefetchResourceQuery(..., { throwOnError: true })` so server components can `notFound()`. F-048.
- **Tier 3:** hooks pass `retry: 0` to Core when TanStack owns retries (no 12-attempt multiplication). F-055.

### C7. Types equal runtime (law 4)

- **Tier 2:** `paginationConfig` is inferred with `const` generics so a widened `ResourcePagination` still produces the right result type, or fails to compile when the strategy literal is lost. F-014.
- **Tier 1:** a named diagnostic when `strict` is off ("Apixa needs strictNullChecks; inference is incorrect without it"), surfaced through a `ConfigTypeError`. F-047.
- **Tier 1:** type `settings.middleware` in `defineApis` contextually. F-044.
- **Tier 1:** `TransferObserver` returns `unknown`. F-029.
- **Tier 1:** config type errors name the offending key first. F-003.
- **Tier 2:** `response: false` is accepted as shorthand for disabling every response hook. F-001.

### C8. Honest lookups (law 6, 7)

- **Tier 3:** `getBy(field, value)` and `findFirst` verify the returned row matches the filter fields; a mismatch is a `ResponseShapeError` (as `getMany` already does for ids). Opt out per operation with `verify: false`. F-011.
- **Tier 2:** `getBy` accepts only the configured template form; the call-site template is removed from the docs and rejected with a message in development. F-020.
- **Tier 2:** `exists: { falseOn: [404, 410] }`. F-064.
- **Tier 2:** `apixa/contract` exports `verifyContract(api)`: runs `getBy`/`findFirst`/`getMany` and reports backends that ignore filters.

### C9. Declarative escape hatches for wire reality (law 6)

- **Tier 2:** `request: { envelope: "data" }` wraps bodies after body validation (counterpart of `response.unwrap`). F-018, F-019.
- **Tier 2:** `credentials: "include" | "same-origin" | "omit"` at root/operation, implemented by wrapping the fetch transport. Cookie and CSRF recipe in the docs. F-034.
- **Tier 2:** `bulk: { itemsPath, statusPath, okStatuses }` maps 207/partial-failure responses to a typed per-item result. F-025.
- **Tier 2:** `notModified: "result"` returns `{ status: 304, data: undefined }` through `full: true`. F-032.
- **Tier 2:** `retry.delayFrom(response)` for `X-RateLimit-Reset` style limits; document the existing async `onAttemptResponse` recipe in the meantime. F-033.
- **Tier 2:** a literal-colon path escape (`\:batchDelete`) with a no-slash join (`join: "append"`). F-021.
- **Tier 2:** `idempotency` and sparse-field recipes added to the docs.

### C10. Safe limits (law 7)

- **Tier 2:** root `maxResponseSize`. **Tier 3:** default 10 MB for JSON and text (set `maxResponseSize: false` to disable). F-038.
- **Tier 1:** reject `..` segments in definition paths at construction. F-060.

### C11. A small core (law 7, plus the bundle number)

- **Tier 2:** new entry `apixa/lite`: `defineApi` without the mock engine, advanced transfers, file validation and framework presets. Target under 20 KB gzip for one `getAll`. `apixa` keeps today's behaviour; capabilities become importable plugins (`apixa/plugins/mock`, `/transfers`, `/presets/strapi`).
- **Tier 1:** a size-limit check in CI for `apixa`, `apixa/lite`, `apixa/react` using the field-test bundle variants.

### C12. Docs and diagnostics

- **Tier 1:** fix `conventions.md` (Page/CursorPage/OffsetPage, Node floor, ParseError row, stale `context.md`). F-049 to F-052.
- **Tier 1:** a recipes page covering the shapes we needed (Strapi, JSON:API, Laravel, NestJS, GitHub Link, JSON-RPC, ASP.NET), taken from the working field-test definitions. F-041 covered by the empty-array note.
- **Tier 2:** `npx apixa doctor`: strict mode, peers, duplicate query keys, missing `scope` with an `Authorization` header, edition status.

## How this fits the two-way contract milestone

The contract work (ADR 010) and this record touch the same Core surface, so the order matters.

| This record                                       | Contract step it touches                                                           | Rule                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C1 error family, `bodyIssues`, per-status bodies  | Step 1, [#178](https://github.com/a2mby/apixa/issues/178) per-status error schemas | One design. C1 Tier 3 is written **on top of** the #178 design ADR, never beside it. Tier 1 "retry by status" touches the same code as #178 and ships after it.                                                                                                                                                                                                                                  |
| C4 `schema.item`, `schema.entity`, `schema.input` | Steps 2 and 3, exporter and reader; Q-6 `readOnly`/`writeOnly` views               | `schema.input` is the request view Q-6 already needs; the exporter must emit the **same** per-operation request and response schemas whatever the `edition`. The Core API description ([#179](https://github.com/a2mby/apixa/issues/179)) must therefore expose the resolved meaning (entity schema vs result schema), not the spelling, so a later rename does not change an exported document. |
| C2 `schema.error` and limits at every scope       | Step 1                                                                             | Inherited `schema.error` is the natural carrier of per-status error schemas.                                                                                                                                                                                                                                                                                                                     |
| C9 body `envelope`, `bulk`                        | Step 2, the exporter                                                               | The exporter must either describe an `envelope` or report it as an unsupported feature; it must not silently export the unwrapped shape.                                                                                                                                                                                                                                                         |
| C5 `readOnly` POST, `safeToRetry`                 | Step 2                                                                             | An exported operation records the declared semantics, not the HTTP verb alone.                                                                                                                                                                                                                                                                                                                   |
| C7 types, C10 safe limits, C12 docs               | none                                                                               | Independent of the contract work.                                                                                                                                                                                                                                                                                                                                                                |
| C11 `apixa/lite`                                  | `packages/contract` (decision A5)                                                  | Independent; both are additions inside the single published `apixa` package.                                                                                                                                                                                                                                                                                                                     |

Because most of Tier 1 does not depend on the contract work, the owner may pull it forward. That is a decision, not the default.

## Phasing (after roadmap steps 1 to 4)

Version numbers are open, in line with the owner's rule that later numbering is decided with the owner. The steps are named R1 to R3.

| Step   | Contents                                                                                                                                                                                                                    | Opt-in needed |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| **R1** | All Tier 1: retry decided by status, error shape and messages, development warnings (query-key collisions, `strict: false`, builtin-named custom operations), path check, diagnostics, docs fixes, a size-limit check in CI | none          |
| **R2** | Tier 2 options and entries: inheritance gaps, `schema.item`, `readOnly`, `safeToRetry`, `auth`, `credentials`, `envelope`, `bulk`, `apixa/lite`, `apixa doctor`                                                             | per feature   |
| **R3** | `edition: "next"` (all Tier 3) with a migration guide and a `doctor` report                                                                                                                                                 | `edition`     |

R1 removes the silent failures first with no API change; R2 adds the missing capabilities; R3 delivers consistency as one switch.

## Definition of done: the field test is the test suite

Each change turns a reproduction in `probes/` from "flaw reproduces" to "flaw gone". Today `npx tsc -p probes` is green only while every flaw reproduces. For each shipped change, delete the matching `@ts-expect-error` (type flaws) or flip the assertion in `probes/recheck.ts` (runtime flaws). A change is done when that probe flips and `npx tsx scripts/verify-all.ts` still reports 267/267 under both the default and `edition: "next"` configs. The 20 `api.ts` files double as the compatibility corpus: they must compile and pass unchanged without `edition`, and a second copy with `edition: "next"` must pass after the codemod.

## Risks and open questions

- **Tier 1 retry-by-status is a behaviour change** for clients that relied on a mismatched error schema aborting retries. `schemas.md` says schema failures are not retried. See the decisions below.
- **`edition` is a new concept.** It is worth it only if Tier 3 stays small and each item is independently explainable; otherwise it can be split into plain options at the cost of more config.
- **`readOnly` on POST** weakens the guarantee that the React layer derives read/write from the method. It must be an explicit, documented opt-in per operation.
- **Resource identity in keys** invalidates persisted caches, so it is edition-gated.
- **`apixa/lite` must stay a re-export of the same engine** with fewer registered capabilities, not a fork. Its "under 20 KB gzip" size is a target, not a measurement.
- **Not covered:** GraphQL documents, WebSocket operations and OpenAPI import beyond ADR 010. They are separate roadmap items.

## Decisions for the owner (R-1, R-2 and R-4 approved on 2026-12-17; R-3 on 2026-12-19; R-5 implemented as proposed, **approval not recorded**)

| #   | Decision                                                                                                           | Recommendation                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| R-1 | Does R1 start only after steps 1 to 4, or may the Tier 1 items independent of the contract work be pulled forward? | **Approved 2026-12-17:** R1 starts now; roadmap steps 1 to 4 are merged.                              |
| R-2 | Is retry-by-status a 3.x fix with a changelog note, or edition-gated?                                              | **Approved 2026-12-17:** a 3.x fix with a changelog note, not edition-gated.                          |
| R-3 | Is `edition` accepted as the mechanism for Tier 3, or should Tier 3 become individual options?                     | **Withdrawn 2026-12-27** (approved 2026-12-19): no edition, Tier 3 is the only behaviour.             |
| R-4 | Do the field-test probes move into `tests/` as the acceptance suite?                                               | **Approved 2026-12-17:** the probes become tests, one issue per tier.                                 |
| R-5 | Does #179's Core API description expose resolved semantics (entity vs result schema)?                              | Yes. `describeApi()` does it: `schema.entity` for a builtin, `schema.response` for a declared result. |

## Consequences

If accepted, Apixa keeps today's behaviour for every existing client and gains a defined path to a consistent surface. The cost is a
long tail of options and one new concept (`edition`) to document and test in both modes.

## Appendix: every finding mapped to a change

| Finding | Sev    | Change | Tier | Title                                                                                                          |
| ------- | ------ | ------ | ---- | -------------------------------------------------------------------------------------------------------------- |
| F-001   | low    | C7     | 2    | docs say `false` disables an inherited `response` hook, but `response: false` does not type-check              |
| F-002   | medium | C2     | 2    | `schema.error` cannot be set at the root, unlike every other shared option                                     |
| F-003   | medium | C7     | 1    | Config type errors point at the whole object and read as "Property apixa config error is missing"              |
| F-004   | medium | C3     | 3    | Declarative DELETE operations default to `hasBody: true`, so `removeItem({ params })` is a type error asking f |
| F-005   | medium | C3     | 3    | Entity-derived write bodies make `createMany` demand server-owned fields (slug, createdAt) unless it is overri |
| F-006   | high   | C1     | 1    | A resource `schema.error` that does not match a 5xx/429 body turns the failure into SchemaValidationError and  |
| F-007   | medium | C3     | 2    | A custom operation named like a builtin (`update`) silently keeps the builtin positional signature `(id, body, |
| F-008   | high   | C5     | 2    | The documented 401 refresh recipe (`onAttemptResponse` + `retry()`) silently does nothing for POST/PATCH       |
| F-009   | medium | C5     | 2    | `onError` ctx.replay is `undefined` for a plain POST with no explanation; defined for GET or for writes with ` |
| F-010   | medium | C5     | 2    | No built-in single-flight token refresh; the hand-written version has a race that produces 2 refreshes for 5 c |
| F-011   | medium | C8     | 3    | `getBy`/`findFirst` return the first row even when it does not match the requested field, while `getMany` veri |
| F-012   | medium | C4     | 2    | A resource whose list endpoint is an envelope breaks getMany/findFirst/getBy by default, with misleading error |
| F-014   | high   | C7     | 2    | Sharing a pagination config constant typed `ResourcePagination` makes `getAll` typed as a plain array while th |
| F-015   | low    | C4     | 2    | Sparse fieldsets (`fields=id,title`) cannot be typed: the entity schema rejects the response and there is no p |
| F-017   | medium | C4     | 2    | List `query` is untyped (`Record<string, unknown>`) unless every operation declares `schema.query`, so filter/ |
| F-018   | medium | C9     | 2    | Wrapping the request body in `onRequest` (`{data: body}`) cannot be combined with `schema.body`: middleware ed |
| F-019   | medium | C9     | 2    | No declarative request-body envelope (`{data: body}`), only response `unwrap`                                  |
| F-020   | high   | C8     | 2    | Documented `getBy("/path/:x", value)` call form is a type error, and at runtime becomes a bogus query key that |
| F-021   | low    | C9     | 2    | Google AIP-136 custom methods (`POST /cards:batchDelete`) cannot be declared: `:name` is always a path paramet |
| F-022   | low    | C3     | 2    | Re-declaring a builtin name with a custom envelope (createMany -> {cards:[...]}) fails with ResponseShapeError |
| F-024   | low    | C2     | 2    | A resource-level `schema.error` makes every non-JSON operation (text/blob download) throw ConfigError at const |
| F-025   | medium | C9     | 2    | Bulk endpoints with partial failure (207 Multi-Status, {results:[{status}]}) are not modelled: createMany thro |
| F-027   | medium | C2     | 2    | `transforms.request` rewrites query keys as well as body keys, with no body-only switch; a PascalCase body wit |
| F-028   | medium | C1     | 3    | `transforms.response` is not applied to error bodies, so `HttpError.data` and `schema.error` use wire casing w |
| F-029   | low    | C7     | 1    | `onTransfer`/TransferObserver is typed `=> void / Promise<void>`, so a concise arrow that returns a value (`e  |
| F-031   | low    | C3     | 2    | `fileFields` needs the upload field names on the entity type, so the entity must declare `file`/`attachments`  |
| F-032   | low    | C9     | 2    | A 304 Not Modified (caller-supplied If-None-Match) is an error, and with schema.error it surfaces as SchemaVal |
| F-033   | low    | C9     | 2    | Rate limits that signal reset via X-RateLimit-Reset (no Retry-After) are not honoured by `retry`, but an async |
| F-034   | medium | C9     | 2    | Cookie-session APIs have no documented path: there is no `credentials` option and `createFetchTransport(fetchI |
| F-035   | medium | C6     | 2    | Query values (SSN, MRN) and every fetched row end up in the TanStack key / `dehydrate()` output by default, wi |
| F-036   | low    | C1     | 1    | NetworkError message is just "fetch failed": no method, URL (path), operation or attempt count                 |
| F-038   | medium | C10    | 2    | No default response size limit: a 17.7 MB JSON body is fully buffered unless every operation opts into maxResp |
| F-039   | low    | C1     | 2    | Oversized responses throw the generic ValidationError; the distinguishing code (`violations[0].code === "RESPO |
| F-041   | low    | C12    | 1    | Default query serialisation omits empty arrays, so a filter UI that sends `status: []` silently means "no filt |
| F-042   | medium | C4     | 2    | `schema.response` means "each item" on a resource but "the whole page object" on a paginated operation         |
| F-043   | high   | C5     | 2    | A read that must be sent as POST (JSON-RPC, GraphQL, search-by-body) cannot be classified as a read, so `useRe |
| F-044   | medium | C7     | 1    | `defineApis(defs, { settings: { middleware: { onAttempt: [({ request }) => ... ] } } })` fails to type-check:  |
| F-045   | medium | C4     | 1    | `schema.query` made of all-optional fields still rejects a call with no `query`, although TypeScript allows om |
| F-046   | medium | C6     | 2    | Resources with path params cannot use the hook `query:` shorthand: every nested-resource read must be spelled  |
| F-047   | high   | C7     | 1    | Under `strict: false` (what `next build` writes into a new tsconfig) apixa infers the WRONG result type: a pla |
| F-048   | medium | C6     | 2    | SSR guard pattern: `prefetchResourceQuery` follows TanStack prefetch semantics and never throws, so a 404/401  |
| F-049   | medium | C12    | 1    | conventions.md tells users to import `Page`, `CursorPage`, `OffsetPage` from `apixa`; v3 removed them          |
| F-050   | low    | C12    | 1    | conventions.md says `Node: >=18`; the package and public-api.md require Node >=22                              |
| F-051   | low    | C12    | 1    | `ParseError` is thrown by pagination validation (pagination.md) but is not in the errors guide table, although |
| F-052   | low    | C12    | 1    | context.md still lists "Optional schema validation (planned)" and `versions/ (v0.1.0 ... v1.8.1)` although sch |
| F-053   | low    | C3     | 3    | A 204 resolves as `null` without a response schema but as `undefined` with one, and `z.nullable()` therefore r |
| F-054   | high   | C6     | 1    | The query key does not contain the resource: two resources given the same `queryKey` share one cache entry (do |
| F-055   | medium | C6     | 3    | Default TanStack retry (3) multiplies with Core retry (2): a failing GET makes 12 HTTP attempts and takes ~7s  |
| F-056   | medium | C6     | 2    | Without `scope`, a second user in the same QueryClient is served the first user's cached rows                  |
| F-058   | medium | C1     | 3    | Live and mocked clients differ in error class for a missing record (HttpError 404 vs MockError MOCK_NOT_FOUND) |
| F-060   | low    | C10    | 1    | A static operation path containing `..` (`/../../admin`) is sent verbatim, so the browser/URL parser normalise |
| F-061   | high   | C11    | 2    | `defineApi` is monolithic: the smallest client (one `getAll`) is 50.8 KB gzip, and the mock engine, multipart  |
| F-062   | low    | C3     | 3    | A nested resource still demands the parent key in the create body although the path param already carries it   |
| F-063   | low    | C4     | 2    | Extra keys the backend sends beside a standard page envelope (e.g. `facets`) survive at runtime but are not in |
| F-064   | low    | C8     | 2    | `exists()` maps only 404 to false: a backend that hides resources with 410 or 403 makes it throw               |
| F-065   | low    | C1     | 1    | Thrown errors carry nine own enumerable properties, three of them always undefined (advancedTransfer, transfer |

Totals: 56 findings -> Tier 1: 15, Tier 2: 33, Tier 3: 8. Tier 1 and 2 are fully additive; Tier 3 only applies to clients that set `edition: "next"`.
