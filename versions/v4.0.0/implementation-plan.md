# v4.0.0 — Implementation plan

One branch, one pull request ([#235](https://github.com/a2mby/apixa/issues/235)), commits grouped by batch.

1. [x] **Audit** of v3.10.0. Findings below.
2. [x] **Size.** Shared code, original budgets.
3. [x] **Contract** and generated servers.
4. [x] **Decisions.** Evidence below.
5. [x] **Verification and documents.** See the [acceptance criteria](./acceptance-criteria.md).

## Findings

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
| A-10 | P3       | An id with a lone surrogate is a plain `URIError`                                                                        | v3.0.0          | Deferred                                                |
| A-11 | P3       | Test tools (Vitest 3, Faker 9, jsdom 26) have advisories, most fixed only by a new major. The package itself has none    | —               | In-range updates made. The majors are deferred          |

No open P0 or P1 defect is known.

## Size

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

## Decisions for the owner

| Topic                           | Evidence                                                                                                                                                                      | Recommendation                                                                                                   | Alternatives                                      |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `edition` in v4                 | `"next"` closes the eight Tier 3 findings. In the 20-system test 265 of 267 checks pass unchanged and the other 2 assert old behaviour. Query keys and some signatures change | Make its behaviour the default of v4, and keep the old one as `edition: "3"` for one major, as ADR 014 describes | Keep it opt-in; or remove the old behaviour in v4 |
| Bodies that middleware replaces | Tested in both editions. `schema.input` checks them only with the edition. A transforming schema must accept its own output                                                   | Keep                                                                                                             | Check with `schema.body` only                     |
| How much `apixa export` covers  | No field-test system exports whole, see the [scope](./scope.md). Paginated lists and parameters in a resource path are the main causes                                        | Say in the v4 documents that export covers part of a definition, and widen the profile in later MINOR versions   | Widen the profile before v4                       |
| ADR 013, D-1 to D-4             | Core reports every issue. Generated validators stop at the first                                                                                                              | D-1 no Core change, D-2 yes, D-3 never, D-4 20. None blocks v4                                                   | See the ADR                                       |
| Q-8, files in contracts         | `APX315` names each body that is left out                                                                                                                                     | After v4: a new MINOR of the profile can add it                                                                  | Design it before v4                               |
| R-5                             | Implemented and tested in both editions                                                                                                                                       | Record the approval                                                                                              | —                                                 |
| Parameters in a resource path   | 5 of the 20 field-test systems use one                                                                                                                                        | Allow them in a MINOR of the profile after v4                                                                    | Allow them before v4; or keep the rule            |
| `apixa/lite`                    | Table above                                                                                                                                                                   | Hold 41,000 bytes, below the 42 KB the owner accepted for now, until features are removed                        | Remove features from lite; or a second engine     |

## The six reserved names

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
