# v3.10.0 — Implementation plan

One branch, one pull request ([#233](https://github.com/a2mby/apixa/issues/233)), commits grouped by batch.

1. [x] **Edition.** `edition: "next"`, `schema.entity`, the [migration guide](../../docs/guides/migrations/edition-next.md), a `doctor` line.
2. [x] **R2 review.** Fixes below.
3. [x] **Size.** Measured; duplicate guards removed; no budget changed.
4. [x] **Contract.** Views, exporter diagnostics, backend generators.
5. [x] **Audit.** Fixes below.
6. [x] **Verification and documents.**

## Defects found and fixed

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

Known and deferred (P3): an id with a lone surrogate is a plain `URIError`.
A `useMutation(operationMutationOptions(...))` built by hand belongs to whoever is signed in when it is called (documented).

## Beyond the approved design

Two things need an explicit yes from the owner. Under `edition: "next"`, `schema.input` also checks a body that request middleware
replaced, as `schema.body` always did; ADR 014 does not list it. And the reserved words of the contract specification (Appendix)
gained six names that every object has.

## Size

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
