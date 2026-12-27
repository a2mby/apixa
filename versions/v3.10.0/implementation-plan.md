# v3.10.0 — Implementation plan

Three passes, one pull request each. The owner decided on 2026-12-27 that development stays on v3.10.0, so the second pass, first
recorded as v4.0.0, is part of this milestone.

| Pass | Issue                                                     | Work                                                    |
| ---- | --------------------------------------------------------- | ------------------------------------------------------- |
| 1    | [#233](https://github.com/a2mby/apixa/issues/233), merged | ADR 014 R3, contract views, first audit                 |
| 2    | [#235](https://github.com/a2mby/apixa/issues/235), merged | Second audit, size, contract exports, generated servers |
| 3    | [#237](https://github.com/a2mby/apixa/issues/237)         | One behavior, no `edition`                              |

## First pass (#233)

1. [x] **Edition.** `edition: "next"`, `schema.entity`, the [migration guide](../../docs/guides/migrations/from-3.0.0.md), a `doctor` line.
2. [x] **R2 review.** Fixes below.
3. [x] **Size.** Measured; duplicate guards removed; no budget changed.
4. [x] **Contract.** Views, exporter diagnostics, backend generators.
5. [x] **Audit.** Fixes below.
6. [x] **Verification and documents.**

### Defects found and fixed

| Priority | Defect                                                                                                                                                                  |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | After a change of `ApixaProvider identity`, a running or retried write of the previous user could be sent with the next user's token, or write to the next user's cache |
| P0       | A failed presigned response exposed schema issues, which can quote its body                                                                                             |
| P1       | `safeToRetry: false` did not stop the retry that a hook or the auth plugin requests after a `401`                                                                       |
| P1       | A mutation retried by TanStack Query sent a new idempotency key with each attempt                                                                                       |
| P1       | A failed response labelled JSON that is not JSON lost its status: no retry, no token refresh, and `exists()` failed on a `404`                                          |
| P1       | Generated Laravel and FastAPI code did not parse for a contract with status ranges                                                                                      |
| P2       | `apixa export` dropped multipart, presigned, custom query and `auth` settings without a word                                                                            |
| P2       | A generated write without a request body asked for one                                                                                                                  |
| P2       | An `operationId` named like a member of every object (`toString`) generated a config that did not compile                                                               |
| P2       | A timeout above 2^31 - 1 ms failed at once                                                                                                                              |

An id with a lone surrogate was a plain `URIError` (P3). It is fixed in the third pass.
A `useMutation(operationMutationOptions(...))` built by hand belongs to whoever is signed in when it is called (documented).

### Beyond the approved design

Two things need an explicit yes from the owner. Under `edition: "next"`, `schema.input` also checks a body that request middleware
replaced, as `schema.body` always did; ADR 014 does not list it. And the reserved words of the contract specification (Appendix)
gained six names that every object has.

### Size

| Bundle (gzip)              | v3.9.0  | Now     | Budget  |
| -------------------------- | ------- | ------- | ------- |
| `apixa`, one resource      | 57.9 KB | 58.1 KB | 58.5 KB |
| `apixa/lite`, one resource | 41.2 KB | 41.4 KB | 42.0 KB |
| `apixa`, one error guard   | 0.5 KB  | 0.5 KB  | 1.2 KB  |
| `apixa/react`, one query   | 63.6 KB | 64.0 KB | 64.1 KB |

`apixa/lite` under 20 KB is not reachable with one engine: without any error text it would still be about 33 KB. The proposal for the
owner is to accept 42 KB as its ceiling.

Runtime, median of one local run: building a client with 50 resources takes 3.75 ms (3.44 before) and 1,000 creates with auth
and retry 11.2 ms (10.8 before). 1,000 reads, validation, key transforms and mocks are within 2%.

## Second pass (#235)

### Findings of the second pass

| ID   | Priority | Finding                                                                                                                  | Since           | State                                                   |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------ | --------------- | ------------------------------------------------------- |
| A-1  | P2       | `apixa/validation` did not read the shorthand in `schema.entity`, and mistook a table of errors per status for an object | v3.1.0, v3.10.0 | Fixed                                                   |
| A-2  | P2       | `z.email()` and `z.ipv6()` could not be exported, even with `.max()`: the profile refuses the pattern Zod writes         | v3.3.0          | Fixed (`APX320`)                                        |
| A-3  | P2       | A schema with `.meta({ id })`, or one that refers to itself, could not be exported                                       | v3.3.0          | Fixed                                                   |
| A-4  | P2       | The generated Express, FastAPI and Laravel servers parse but do not follow the contract when they run                    | v3.7.0          | FastAPI dates fixed. The command prints the other steps |
| A-5  | P2       | `apixa export` could not load a file whose relative imports have no extension                                            | v3.3.0          | Fixed (Node 22.15 or later)                             |
| A-6  | P3       | A result of `onError` with the wrong shape was a raw `TypeError` when no request existed yet                             | v3.0.0          | Fixed                                                   |
| A-7  | P3       | A resource named `valueOf` or `hasOwnProperty` made `generate` stop with an internal error                               | v3.7.0          | Fixed for resources. A schema of that name is `APX202`  |
| A-8  | P3       | `apixa generate api.ts` did not say that the file has to be exported first, and very deep nesting had an unclear message | v3.7.0          | Fixed                                                   |
| A-9  | P3       | Three claims of v3.10.0 had no test: presigned events hide response data, a replaced raw body, and R-5 in both editions  | v3.10.0         | Tests added                                             |
| A-10 | P3       | An id with a lone surrogate is a plain `URIError`                                                                        | v3.0.0          | Fixed in the third pass                                 |
| A-11 | P3       | Test tools (Vitest 3, Faker 9, jsdom 26) have advisories, most fixed only by a new major. The package itself has none    | —               | In-range updates made. The majors are deferred          |

No open P0 or P1 defect is known.

### Size after the second pass

Gzip bytes of `pnpm check:size`, which bundles a small app.

| Bundle                     | Original budget | v3.10.0 | Now    | Change |
| -------------------------- | --------------- | ------- | ------ | ------ |
| `apixa`, one resource      | 57,900          | 59,478  | 57,260 | -3.7 % |
| `apixa/lite`, one resource | 20 KB (target)  | 42,368  | 40,615 | -4.1 % |
| `apixa`, one error guard   | 1,200           | 524     | 524    | 0      |
| `apixa/react`, one query   | 63,300          | 65,569  | 63,232 | -3.6 % |

The budgets are the original ones again. `apixa/lite` had no measured budget before v3.9.0; its ceiling is lowered from 43,000 to
41,000. `apixa/contract` grew from 1.9 to 2.9 KB, because the code that describes a client moved there out of every other bundle.

**`apixa/lite` under 20 KB is not met.** What one `getAll` needs, by source folder (share of the minified code applied to the gzip size):

| Part                                           | Bytes  |
| ---------------------------------------------- | ------ |
| Request pipeline and retry                     | 10,200 |
| Checks of the configuration                    | 6,500  |
| Resource client, settings, auth                | 7,000  |
| Pagination                                     | 3,700  |
| Paths, queries, headers, bodies, multipart     | 3,600  |
| `fetch`, redirects, reading a body             | 2,000  |
| Operations, errors, schemas, transfers, others | 7,600  |

Without every configuration check, pagination and all error text it would still be above 20 KB. Going lower needs a second engine or
fewer features, and ADR 014 rules out the first.

### The six reserved names

No name is refused. The generator adds `_` in TypeScript; the wire and the contract keep the name.

| Name                   | As an operation without `_`         | Decision |
| ---------------------- | ----------------------------------- | -------- |
| `toString`             | Runs, but does not compile (TS2322) | Keep `_` |
| `toLocaleString`       | Runs, but does not compile (TS2322) | Keep `_` |
| `valueOf`              | Runs, but does not compile (TS2322) | Keep `_` |
| `hasOwnProperty`       | Runs, but does not compile (TS2322) | Keep `_` |
| `isPrototypeOf`        | Runs, but does not compile (TS2322) | Keep `_` |
| `propertyIsEnumerable` | Runs, but does not compile (TS2322) | Keep `_` |

TypeScript compares an operation of that name with the member every object inherits. One list for all kinds of names keeps the
algorithm of NAM-6 simple, and changing it after a release is a MAJOR change (NAM-8).

## Third pass (#237)

1. [x] **`edition` removed.** Every Tier 3 change of ADR 014 is the only behavior in Core, React, Mocking, Contract and the types.
2. [x] **Tests** of the old behavior changed to the new one. No test was dropped without a reason: the comparisons "without the edition"
       and the `doctor` report on editions have nothing left to check.
3. [x] **Documents**: [what differs from `3.0.0`](../../docs/guides/migrations/from-3.0.0.md), and one milestone record.

| ID  | Priority | Finding                                                                                                          | Since   | State |
| --- | -------- | ---------------------------------------------------------------------------------------------------------------- | ------- | ----- |
| B-1 | P2       | `getBy()` with its own path template accepted `..`, so a value could move the request to another path of the API | v3.0.0  | Fixed |
| B-2 | P2       | `verifyContract()` reported `failed` instead of `ignored`, because Core refuses the row first                    | v3.10.0 | Fixed |
| B-3 | P3       | A-10: half of a surrogate pair was a plain `URIError`, thrown by `getBy()` before it returned a promise          | v3.0.0  | Fixed |

**Order of the query key.** ADR 014 puts the resource before `queryKey`. As the only behavior that would make each handwritten
`invalidateQueries({ queryKey: ["users"] })` match nothing, without an error. The resource now follows `queryKey`: such a prefix still
matches, and two resources still never share an entry. A complete handwritten key (`["users", "list"]`) has to change either way.

## Decisions for the owner

| Topic                                   | State                                                                                              | Recommendation                                                                                       |
| --------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `edition`                               | **Decided 2026-12-27:** removed                                                                    | —                                                                                                    |
| Resource after `queryKey` in cache keys | Implemented in the third pass, differs from ADR 014                                                | Keep. The alternative is the order of the ADR, and a guide that says every handwritten prefix breaks |
| Bodies that middleware replaces         | `schema.input` and `schema.body` both check them. A transforming schema must accept its own output | Keep                                                                                                 |
| How much `apixa export` covers          | No field-test system exports whole, see the [scope](./scope.md)                                    | Widen the profile next: a parameter in a resource path (5 of 20 systems), then paginated lists       |
| ADR 013, D-1 to D-4                     | Core reports every issue. Generated validators stop at the first                                   | D-1 no Core change, D-2 yes, D-3 never, D-4 20                                                       |
| Q-8, files in contracts                 | `APX315` names each body that is left out                                                          | A later MINOR of the profile                                                                         |
| R-5                                     | Implemented and tested                                                                             | Record the approval                                                                                  |
| `apixa/lite`                            | 39.5 KB against a target of 20 KB, see the table above                                             | Hold the budget; lower it only by removing features                                                  |

## Open weaknesses

- **The request pipeline is one file of about 2,000 lines.** Each new option adds a branch there. It is well tested, but hard to change.
- **`apixa/lite` is twice its target.** Validation of the configuration and pagination cannot be left out today.
- **`apixa export` covers part of a definition**, and generated servers need manual steps.
- **Generated Laravel code is never run in CI**, only parsed.
- **Firefox, WebKit, Bun, Deno and React Native are not tested.** React is the only framework integration.
- **The test tools have nine advisories** (none in the package); most need a new major.
- **Lookups cannot know a backend's word for "every value".** `findFirst({ query: { state: "all" } })` fails unless the operation sets
  `verify: false`.
- **In a browser, hooks do not follow `Retry-After` by default**, because TanStack Query owns the retries and does not read it.
- **`createResourceKeys` with an object that is no Apixa resource** builds keys without the resource, and says nothing.
- **No one but the author has reviewed this milestone.**
