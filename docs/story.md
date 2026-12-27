# Story

Project log. Newest entry first. Links and paths inside an entry stay as they were written, including paths that have since moved. Current guides are in [docs/README.md](./README.md).

## 2026-12-27 — v3.10.0: one behavior, no editions

The owner decided that Apixa has one architecture and one behavior, that development continues as v3.10.0, and that v4 does not begin without an explicit approval (#237). `edition: "next"` is gone after two days, before anyone outside could use it. What it switched on is now simply what Apixa does. This breaks clients written for `3.0.0`, and [the guide](./guides/migrations/from-3.0.0.md) lists each difference. The record that was opened as v4.0.0 is part of [`versions/v3.10.0/`](../versions/v3.10.0/) again.

Two choices changed on the way. The resource now follows `queryKey` in a cache key instead of standing before it. Behind the switch nobody noticed, but as the default it would have made every handwritten `invalidateQueries({ queryKey: ["users"] })` match nothing, silently. And `verifyContract()`, which looks for backends that ignore a filter, had stopped finding them: Core now refuses such a row first.

Looking at a small open point, an id with half of a surrogate pair, led to a real one. `getBy()` filled its own path template and skipped the check that refuses `..`, so a value could move the request to another path of the API. The published `3.0.0` has this too.

## 2026-12-27 — v3.10.0, second pass: running what we generate

The audit of v3.10.0 (#235) went past the tests that existed. The interoperability gate parsed the generated servers, and they did parse. Started for the first time, none of the three followed its own contract: Express reads only OpenAPI 3.0 with the package it asks for, a FastAPI model fails on any date that has a pattern, and Laravel renames `createdAt`. These are defects of OpenAPI Generator. Apixa does not edit another tool's output, so the command now prints what to change, and the gate runs Express and FastAPI against one Apixa client.

Exporting the 20 field-test systems showed the next gap. `z.email()` even with a maximum length, a schema with a name, one that refers to itself and an import without an extension each stopped `apixa export`. They work now. But no field-test system exports whole. Nine of the 20 do once the operations that the profile cannot describe are skipped (22 of 79, mostly paginated lists and function operations), and each result validates, generates and compiles. The other eleven are refused with a documented reason, most often a parameter in a resource path or a format without a maximum length. The record lists this as a decision for the owner.

The size budgets that v3.9.0 had raised are back at their old values, reached by sharing code and without removing a check. `apixa/lite` is 39.7 KB. Its target of 20 KB stays unmet, and [`versions/v3.10.0/`](../versions/v3.10.0/) shows where the bytes are.

## 2026-12-25 — v3.10.0: `edition: "next"`, and an audit before v4

ADR 014 R3 is one switch, `edition: "next"`, and it changes nothing for a client that does not set it: the 20 field-test systems pass unchanged. With it, 265 of 267 checks pass, and the other two assert the old behaviour. It is not the default; that is the owner's decision for v4.

The review of R2 found the most serious defects in the change of user. A write that Core or TanStack Query repeated after the switch could go out with the next user's token. Closing that took several rounds, because a retry, a function operation, a replaced client, an unmounted tree and a kept callback each reach the network by another way. The audit then found that a failed response labelled JSON that is not JSON lost its status, so a proxy's `502` page was never retried.

`readOnly` and `writeOnly` now give a contract two views, as the owner had approved (Q-6), and `apixa export` names what it cannot describe. All validation errors (ADR 013) still wait for the owner. `apixa/lite` is 41.4 KB; under 20 KB is not reachable with one engine, and [`versions/v3.10.0/`](../versions/v3.10.0/) proposes 42 KB as its ceiling.

## 2026-12-24 — v3.9.0: ADR 014 R2, every Tier 2 finding in one pull request

The owner asked for all of R2 in one coordinated cycle (#231), and decided that nothing is published to npm until Apixa v4 is implemented and independently audited. The 33 Tier 2 findings are closed, each with a test that names it.

Security and correctness came first. The documented token refresh did nothing for `POST` and `PATCH`; `auth` now does it once for all concurrent `401`s. `ApixaProvider identity` stops a second user from seeing the first user's cached rows, and `sensitive: true` keeps filter values out of query keys and out of `dehydrate()`. A review on the way found that a token could appear in the message of a header error, and that `auth: false` was ignored by the steps of an advanced transfer; both are fixed.

Most of the rest are options at a scope that lacked them. A few things change for a client that sets no new option; the plan of [`versions/v3.9.0/`](../versions/v3.9.0/) lists them. The contract profile is 1.1.0, because `readOnly`, `safeToRetry` and paths such as `/cards:batchDelete` now travel through export and import.

`apixa/lite` is the same engine with fewer capabilities: 41.2 KB gzipped for one `getAll`, against 57.9 KB for `apixa`. ADR 014 aimed at under 20 KB, and that is not met. What is left is the request pipeline, the config validation and pagination. Going lower would need a second engine, which the ADR rules out. The size budgets of `apixa` and `apixa/react` were raised by about 2 KB each for the new options.

## 2026-12-23 — v3.8.0: the contract reader follows the whole specification, and G-1 to G-3 run in CI

v3.7.0 made `apixa validate` and `apixa generate` public while the reader still differed from the approved specification in 17 listed places (#229). They are closed, so no rule is tagged as a future requirement. Two were crashes: a missing `responses` threw in the planner, and a schema without `type` passed `validate` and failed in Ajv. The reader now reports the second itself (`APX085`), with a check that is compared against Ajv strict mode in a test and loads nothing. `validate` runs the planner too, with the client name `generate` would use, so both report the same contract errors. Names that are not identifiers are mangled instead of refused, and the original stays on the wire and in the sidecar.

Security came first. `idKey: "__proto__"` is refused by the contract reader and by Core. A review of the change then found that generation could be led out of the contract: `openapi-typescript` follows a `$ref` in example data, an `externalValue` and a `discriminator.mapping`, so a contract could make it fetch a URL or read a local file. A test with a local server showed it, and shows now that no request is sent.

G-1 type-checks five generated clients from the packed tarball with TypeScript 5.5.4, 5.9.3 and 7.1.2. G-2 runs a generated client in Chromium under a CSP without `unsafe-eval`, in the Vercel Edge Runtime and in workerd. Measured on the way: the generated code compiles with TypeScript 7, but running `generate` needs TypeScript 5, because `openapi-typescript` 7.13.0 does. The two fallbacks ADR 010 names were tried and do not replace it, so that support is deferred and `APX203` names the cause.

On 2026-12-24 the owner approved the four specification changes (SCH-4, SCH-10, NAM-4, Appendix A), the public API and packaging, the deferral, and keeping the Phase 1 spike. That completes G-6: every gate is met. The release is a separate decision.

## 2026-12-20 — v3.7.0: gate G-5 is met, and `apixa validate` and `apixa generate` are public

The owner asked for all five steps of v3.7.0 in one pull request, with strict tests, under the one milestone number. Step 1 closes gate G-5. A resource, operation or `defineApis()` name `__proto__`, `constructor` or `prototype` is now a `ConfigError` (PRE-1), using the same three names Core already refused as option keys, now one set in `validate.ts`. A path-parameter value of `.` or `..`, or a percent-encoded form, is a `ValidationError` before any request, live or mocked (PRE-2). Literal substitution is pinned (PRE-3). The 22 PRE-1 and PRE-2 tests in `tests/core/security-prerequisites.test.ts` failed before the fix and pass after it. In step 2, generated clients import `apixa`, never `@apixa/core`; the adapter declares the Standard Schema shapes itself and imports nothing. In step 3, `validate` and `generate` are modules the bin and the internal command layer share. `generate` writes to `./generated` by default and adds `<name>.openapi.json`. That file is the contract without `x-apixa`, because `splitContract` keeps Apixa's own block, as the first test of the command showed. The generator and its five optional peers load through one dynamic import, and the architecture check now fails when the bin reaches them statically. In step 4, `-b laravel|express|fastapi` runs OpenAPI Generator pinned to 7.28.0, and `-b django` is a usage error. The first local G-4 run with the new Express and FastAPI section found that `python-fastapi` writes a status range as a bare Python dictionary key, the same limit as `php-laravel`. The command now warns for both, and the gate pins it as a second expected failure. In step 5, the packed tarball runs all three commands, type-checks two generated clients against the installed `apixa` alone, and drives `-b` through a fake `openapi-generator-cli` on `PATH`. Nothing is released; owner sign-off is not inferred.

## 2026-12-19 — The owner approves the rest of the roadmap, and v3.7.0 opens (nothing implemented)

Asked to complete the roadmap, the owner approved on 2026-12-19 what was still proposed: roadmap step 8 (the public `apixa generate`, with D3 of ADR 010), step 6 (R2, the Tier 2 options), step 7 (R3, Tier 3 behind `edition`, which also answers R-3) and the G-5 security fixes (Q-9: PRE-1 and PRE-2 fixed in Core, PRE-3 pinned, #171 to #173). `generate -b` ships with Laravel, Express and FastAPI and without Django. A run of `openapi-generator-cli list` at the pinned 7.28.0 confirmed `php-laravel`, `nodejs-express-server (beta)` and `python-fastapi (beta)`, and found no Django generator. [`versions/v3.7.0/`](../versions/v3.7.0/) is step 8 in five steps. G-5 comes first, because the public command reads contracts written by others. Then the generated files import `apixa` instead of the private `@apixa/core`, `validate` and `generate` become public with their tools as optional peers, `-b` runs the pinned generator on the contract without Apixa's extensions, and the packed-consumer check covers all of it. The milestone locks a few points. A `.` or `..` path-parameter value is refused, not encoded, because `%2e%2e` is a dot segment too. The unsafe resource and operation names are the set Core already refuses as option keys. The generator version is pinned in the command. R2 and R3 get their own folders when they start, because a milestone opens one folder at a time. R-5, Q-8 and Q-10 stay proposed, and G-1 to G-3 and G-6 stay open. Nothing was implemented.

## 2026-12-19 — v3.6.0: every Tier 1 finding is a test, and the milestone boxes are met

Two milestone boxes of v3.6.0 were open. Every one of the 15 Tier 1 findings of ADR 014 now has a test in `tests/` that names it. Three were missing. F-047 (list inference under `strict: false`) was proven only by the packed-consumer script, and now also compiles a probe against the source with and without `strictNullChecks`; it fails when the guard of step 2 is removed. F-051 checks that every exported error class has a row in the errors guide. F-052 checks that `docs/context.md` lists nothing implemented as planned and names the Current milestone of `versions/README.md`. It failed first, because section 11 still named v3.2.0 as active, and that section is fixed. The empty-array recipe test now names F-041. The other box is a recorded comparison: the public export snapshot has no diff since v3.6.0 opened, the option key sets have the same members, and the public types that changed are the three type fixes plus `ApiError.toJSON()`, which the scope asked for. What stays open is the owner's sign-off per step, and R-3, R-5, Tier 2, Tier 3, G-5, D3 and Q-8 to Q-10 stay proposed.

## 2026-12-19 — v3.6.0 step 4: a `..` segment in a definition path is a construction error

A resource or operation `path` with a `..` segment used to be sent as written, so the URL parser resolved it out of the `baseURL` prefix (F-060). `defineApi()` and `defineApis()` now throw a `ConfigError` that names the key and the path. The percent-encoded forms count as well, because URL parsers treat `%2e%2e` as `..`, and so does a `\` separator; dots inside a longer segment (`/v1..2`) are still legal. The probe line of the field test is the test, and it failed on `main` first. Path parameter values stay with G-5 (#172). Step 5 merged first (#221), so with this all five steps of v3.6.0 are implemented; the two milestone boxes and the owner's sign-off stay open.

## 2026-12-19 — Gate G-4 is met

The Phase 3 plan made G-4 conditional on one fact: the `Interoperability (G-4)` job passing on the pull request that merges v3.5.0. It passed on #199 (run 50113303093) and on all four runs on `main` since then (the job runs only on contract and Core changes and weekly), so the plan now records G-4 as met and cites both runs. The plan's status line also said the contract package had no `bin`. That was wrong after v3.3.0, so it now names `apixa export` as its one public door, which is still unreleased. G-1, G-2, G-3, G-5 and G-6 remain not met. G-5 waits on the owner's decision on PRE-1 to PRE-3 (Q-9), and G-6 needs the owner's approval of the public API and packaging. Nothing else changed.

## 2026-12-19 — v3.6.0 step 5: generated option table, doc fixes, recipes and a size budget

The option-by-scope table in `docs/guides/features/options-by-scope.md` is rendered from the key sets the validator uses to reject unknown keys. Those sets are now exported inside Core, not from the package, and a test fails when the page and the code differ. The four doc mismatches of the field test are fixed (F-049 to F-052): `conventions.md` no longer lists the removed `Page`, `CursorPage` and `OffsetPage` and states the Node floor of 22, the errors guide has a `ParseError` row, and `context.md` lists schema validation as implemented. A recipes page shows seven backend shapes from the field test, Strapi, JSON:API, a Laravel paginator, NestJS, a Link header, JSON-RPC and ASP.NET. Each is type-checked as a doc block and run against its wire shape. Writing them showed that `response.parse` receives the whole page for a list, so the Strapi flattening walks objects. `pnpm check:size` bundles three small apps from `dist/` and runs in CI. The budgets are the measured gzip size plus 5%: 53.8 KB for `defineApi` with one resource, 1.0 KB for one error guard, and 58.8 KB for `apixa/react` with peers external. `apixa/lite` is Tier 2 and has no budget. With this, steps 1 to 3 and 5 of v3.6.0 are implemented, and step 4 is #217. The probes F-049 and F-050 are tests (`tests/docs/conventions-facts.test.ts`), and the recipes page has the empty-array note that ADR 014 asks for (F-041). Two milestone boxes stay open, and so does the owner's sign-off: every Tier 1 probe as a test, and `check:api` changing only where a type was fixed. This step was started before step 4 merged, which the plan's order did not intend. The two share no code.

## 2026-12-18 — v3.6.0 step 3: four type and validation mismatches closed

`settings.middleware` in `defineApis` is contextually typed: the `options` parameter is `Options | ApisCollectionOptions`, because the `undefined` default of `Options` made the compiler type inline hooks from `undefined` (F-044). `TransferObserver` returns `unknown` (F-029). A `ConfigTypeError` has a property whose name carries the reason, so the compiler message starts with it, and the old property stays for code that reads it (F-003). An omitted `query` is validated as given and then as `{}` when `undefined` is rejected (F-045). That last one replaces the rule of the v3 schema work (#128), "the schema decides, no silent `{}`", which the owner agreed to on 2026-12-18 because ADR 014 asked for it; the old test is rewritten and the changelog says so. A config error nested inside an operation still reads as a structural error, because it is not a `ConfigTypeError`. Steps 4 and 5 are not started.

## 2026-12-18 — v3.6.0 step 2: development warnings, and `strict: false` fixed at its root

Two development warnings now exist, the first diagnostics in the codebase: a custom operation named like a builtin with its own path and no `:id` (it keeps the builtin call shape, F-007), and two resources sharing one `queryKey` in `apixa/react` (F-054). Both print once per cause with `console.warn`, only where `process.env.NODE_ENV` exists and is not `"production"`; the owner chose that over an `onWarning` option, which R1 forbids. The F-007 text does not mention `signature: 'declared'` because that is Tier 2 and does not exist. A resource gets a registered-symbol identity (name and path) so a client created again, such as on hot reload, is still the same resource. F-047 was planned as a `ConfigTypeError`, which would have failed the build of every `strict: false` project. Investigation found the cause: four pagination guards read `[Mode] extends [PagMode]`, which is true for `undefined` when `strictNullChecks` is off. One helper fixes them, nothing changes under `strict: true`, and a packed `strict: false` consumer is part of `verify:consumers`. Steps 3 to 5 are not started.

## 2026-12-18 — A public `generate` command and backend generators join the roadmap (proposed)

The owner asked for `apixa generate <file>`, which detects JSON or YAML OpenAPI by itself, and for `-b <backend>` to generate the backend's routes from the same contract, for the three most used backends. The owner also set the rule: Apixa writes no generator of its own and only routes pinned, reliable tools together; if a tool generates more than routes, its output is used. The roadmap has it as step 8, proposed, with no version folder and nothing implemented. The first three are Laravel (`php-laravel`, stable), Express (`nodejs-express-server`) and FastAPI (`python-fastapi`); the last two are beta, so they are pinned, labelled and covered by the interoperability gate. Django was asked for but OpenAPI Generator has no Django server generator and no other reliable tool is known, so it is not in the first three. This keeps ADR 010's rule that Apixa wraps existing generators, so no new ADR is needed. Open: which tool serves Django, and the exact option set for each backend.

## 2026-12-18 — v3.6.0 step 1: retry follows the status, errors serialize cleanly

The first of the five v3.6.0 steps is implemented. A failed response whose body does not match `schema.error` is retried by the same policy as any other failed response, because the retry decision now reads the status and never the body (F-006, decision R-2); the error is still a `SchemaValidationError`, so nothing that catches it changes, and the changelog tells users who depended on the old stop to use `shouldRetry`. `advancedTransfer`, `transfer` and `cause` exist only when set, and `ApiError.toJSON()` returns the fields that hold a value without the request, the response or a transfer checkpoint (F-065). A `NetworkError` from an operation says `items.getAll: network request failed (attempt 2/3): fetch failed`, with no URL (F-036). The field-test probes for F-006, F-036 and F-065 are tests now (R-4). Steps 2 to 5 are not started; R-3, R-5, Tier 2 and Tier 3 stay proposed.

## 2026-12-17 — ADR 014 R1 is approved and v3.6.0 opens (nothing implemented)

The owner answered three of the five open questions of ADR 014 on 2026-12-17: R-1 (the Tier 1 items start now, because roadmap steps 1 to 4 are merged), R-2 (retry decided from the HTTP status before any body validation is a 3.x fix with a changelog note, not edition-gated) and R-4 (the field-test probes become tests in this repository, one issue per tier). R-3 (the `edition` mechanism), R-5, Tier 2 and Tier 3 stay proposed. [`versions/v3.6.0/`](../versions/v3.6.0/) scopes R1 to its 15 Tier 1 items in five steps (errors and retry; development warnings; types and validation; paths; documentation and CI), each its own issue and pull request started from `main` after the previous one is merged. Where per-status error schemas (v3.1.0) already changed what a Tier 1 item describes, the item is re-checked against `main` and closed with a test instead of being implemented again. Path parameter dot segments (#172) are not part of it: they are G-5 and stay proposed. Nothing was implemented: no code, no package, no option, no release.

## 2026-12-17 — The reader and generator accept vendor extensions and both dialect identifiers (v3.5.0 opened)

The two gaps the interoperability gate had pinned as expected failures are closed in the private contract package, as approved on 2026-12-16 (Q-1 and Q-4). `inspectStructure` replaces the closed-world check: a key that begins `x-` is a vendor extension at every location of the specification's table (the document, `info`, servers, tags, `paths`, path items, operations, parameters, request bodies, media types, `responses`, responses, headers, `components`, security schemes, every schema), and an unknown key everywhere else, beside a `$ref`, inside `x-apixa`, and when it starts `x-apixa-`; the value is opaque but an execution-policy word, an unsafe key or a non-JSON value inside it is still refused. `jsonSchemaDialect` is a document key, and the two official identifiers are accepted in it and in a root schema's `$schema`; anything else, and a `$schema` in a subschema, is `APX080`. A new `splitContract` returns the contract without extensions and dialect identifiers, which is what every other rule, `openapi-typescript` and Ajv strict mode read, and the extensions and dialects it set aside by JSON Pointer; the generator carries them in `contractExtensions` and `contractDialects` only when there are some, so existing output is byte-identical and a contract with extensions generates the same types and validators as without them, tested file by file. A test reads the location table from the specification and fails if the two disagree. The gate's two expected failures are now enforcing checks that also run `generate` on a decorated contract and on each dialect. The Phase 1 spike is untouched and still pins its own behavior. Not done: exporting extensions from `defineApi()` (Core has nowhere to declare them), G-5, the proposed decisions (D3, Q-8, Q-9, Q-10) and a release; G-4 counts as met only when its CI job is green on the pull request.

## 2026-12-17 — The interoperability gate G-4 runs in CI (v3.4.0 opened)

The hand-run probes of the contract specification are now one script, `scripts/verify-interop.mjs`, and a separate CI job, `Interoperability (G-4)`, with every tool pinned and installed fresh into a temporary directory (nothing joins the repository's dependencies, the lockfile or `pnpm verify`). Its corpus is the three examples, the spike fixtures, the round-trip contract and documents exported by the built `apixa` bin from two clients in JSON and YAML. The official OpenAPI validator (0.9.0) and Redocly (2.95.0) accept every document with and without `x-apixa` and reject a negative control for the stated reason; PyYAML (YAML 1.1), `ruamel.yaml` (YAML 1.2), Apixa's strict loader and the JSON twin give the same data; and OpenAPI Generator 7.28.0, through Apixa's own `external` command, produces a Python client, a PHP client and a PHP Laravel server from an exported document and from the store example that compile, import and pass `php -l`. The gate found one defect and one limit. The exporter wrote `yes`, `no` and `on` unquoted in YAML, which PyYAML reads as booleans; it now quotes those strings. And `php-laravel` writes a status range such as `2XX` into a PHP identifier that does not parse, so a document for PHP Laravel stubs needs concrete success statuses in its overlay; the run pins that as an expected failure. A check also proves what a style linter asks for: an export made with a full overlay (title, licence, contact, security scheme, a summary per operation) passes Redocly's default ruleset with no error and no warning, and the same client with no overlay fails it, because the definition cannot know that metadata and the exporter does not invent it. Two clauses of G-4 are not met and stay unchecked: every outside tool accepts a vendor extension and both dialect identifiers, but Apixa's own reader rejects them (GAP-19 and GAP-21), so the run pins both as expected failures that fail the day the reader accepts them. Closing them changes which contracts Apixa accepts and is a separate outcome for the owner. Not done: G-5, the proposed decisions (D3, Q-8 to Q-10), a release, and a run of the real job in CI before this pull request.

## 2026-12-17 — `apixa export`: the first public door for two-way contracts (v3.3.0 opened)

The published `apixa` gains a `bin` with one command, `apixa export <file>`, which loads a TypeScript or JavaScript module, finds its `defineApi()` client and writes the OpenAPI 3.1 document the v3.2.0 exporter builds. The owner chose the design on 2026-12-17: TypeScript runs through Node's own type stripping (no loader, no dependency), the client is the default export or the export named `api` (`--export <name>` overrides), the output is `openapi.json` next to the input (`-o <path>`, `-o -` for stdout, `--format yaml` through the optional peer `yaml`), and it is one pull request with no release. The bin is one more entry of the existing build, so it shares its chunks, and Core, with a project's own `apixa`; a second bundled copy of Core would not recognise the client a project built. The packed-consumer check installs the tarball with Zod, runs the real bin on a real `api.ts` and sees a per-status error schema reach the document. It found one real defect while it was being written: the contract package declared `sideEffects: false`, so the bundler dropped the bin's start-up import and the command silently did nothing and exited 0. Only `export` is public; `validate`, `generate` and the external generators stay internal (D3 is still proposed), and nothing new is importable from `apixa`. Not done and stated so: a run of the packed bin on Node 22 (only Node 24 was available locally), the interoperability gate G-4, the Core security prerequisites G-5, and any release. Node's type stripping limits what an `api.ts` may contain: relative imports need their `.ts` extension, and enums and namespaces are refused; the command says so when it hits either.

## 2026-12-16 — A consistency redesign is planned after the two-way contract work (ADR 014, proposed, nothing implemented)

A field test built 20 backends with 20 frontends against the published `apixa@3.0.0` and found 56 reproducible problems that reduce to 12 root causes: a fragmented error model, options that inherit unevenly, no single call shape, one word with several meanings (`schema.response`), cache keys without the resource, and types that disagree with runtime (including under `strict: false`). [ADR 014](./decisions/014-consistency-redesign-proposal.md) proposes seven consistency laws and an additive path inside 3.x: safe fixes first, new options second, and an opt-in `edition: "next"` for the changes that alter a default. The owner chose additive-only and asked for it to follow the contract work, so the [roadmap](./roadmap.md) now lists it as steps 5 to 7 after the four contract steps, with no version folder. Where it touches per-status error schemas, the Core API description and `readOnly` views, it builds on those designs. Everything in it is proposed until the owner confirms.

## 2026-12-16 — Two-way contracts: export, import and an internal command layer (v3.2.0, private package)

Roadmap steps 2 to 4 are built, in a private and unpublished workspace package, `@apixa/contract`, in one pull request. It reads a contract strictly (JSON and YAML through the optional peer `yaml`, the conformance vectors LV-1 to LV-20, the RFC 8785 canonical form and the digests of the three examples), carries an RFC 6901 pointer on every diagnostic, and runs the Phase 1 reader and planner as production code with their regression cases. The generator now emits a per-status `schema.error` map instead of one union per resource, writes types (`openapi-typescript`), Ajv standalone validators bundled without `eval` and the `defineApi()` module, and the output is committed, type-checked and executed. The exporter turns `describeApi()` data into an OpenAPI 3.1 document that must pass the import profile, takes what Core does not know from an explicit overlay, and refuses, with a diagnostic, a function operation, a wire hazard, a paginated operation, a non-JSON response, file fields, a non-default query array format, a TypeScript-only schema, `readOnly`/`writeOnly`, a `Date` or transform, an unconstrained schema and a `false` error entry next to a wider one, which a contract cannot say. An internal command layer runs `validate`, `generate`, `export` and a wrapper around OpenAPI Generator (PHP Laravel, PHP, Python) that pins the version with `version-manager set` with an injectable executor and exit codes. The round trip is a gate: the original client and the client generated from its export give the same outcome in 15 scenarios, with equal call and result types at compile time. Nothing is public: no export from `apixa`, no `bin`, no release; the owner approves names later. Not done and stated so: the `allErrors` generation setting (ADR 013 is undecided, so generated validators report the first error), name mangling, vendor extensions and the other open gaps (the rule tags stay `F` and the spike pins stay), the `readOnly`/`writeOnly` views (no approved design), interoperability with the official validator and Redocly (G-4), the real PHP and Python generators (only the command line is tested), the Core security prerequisites (G-5) and the release candidate. A generated client cannot be exported again, because its validators are compiled code with no JSON Schema.

## 2026-12-16 — The contract specification takes the per-status error rule (RSP-9 to RSP-12)

With per-status error schemas and `describeApi` in Core, the specification's error rules are rewritten. RSP-9 now says a generated operation carries a `schema.error` status map with one entry per declared error status (exact, range, `default`), chosen exact first and never combined, so a `422` body shaped like a `404` body is no longer accepted. RSP-10 to RSP-12 follow: a bodiless error entry accepts only the empty body, `default` and the ranges are keys of the map and not union members, and a status the contract does not declare, with no `default`, is not validated and fails with a plain `HttpError`. The owner chose that last behavior on 2026-12-16 (the alternative was a generated `default` that keeps rejecting undeclared bodies); it relaxes the old RSP-11, so adding an error response for a new status is no longer a breaking contract change, while a new body shape for a status the contract already declares still is. The four rules are now future requirements: the Phase 1 spike still builds one union per resource, which a new test pins as GAP-23 (the rule counts are 43 `T`, 54 `F` and 23 gaps). `readOnly` and `writeOnly` (SCH-20, `APX081`) stay superseded with their replacement pending, because the request and response views have no approved design yet. No code changed.

## 2026-12-16 — `describeApi` is in Core (ADR 012 implemented, additive)

The second Core prerequisite of ADR 010 is implemented: `describeApi(client)` returns a frozen, versioned description of a client built by `defineApi()` or `defineApis()`, so an exporter can finally read what a definition declares. It carries the origin and path of `baseURL` (never credentials), each resource's path, id key, mocked flag, entity and error schemas and file field names, and each operation's method, full path template, path parameters, `hasBody`, response type, the `body`, `query`, `response`, entity and merged error schema references, pagination strategy and idempotency header name. The schemas are the caller's own objects, so `~standard.jsonSchema` can be called on them. A function operation is reported as opaque, with no guessed method, path or schema. Anything that reshapes the wire (`unwrap`, `parse`, `validate`, key transforms) is a flag, never a function. It carries no transport, middleware, header value, mock data or secret, which a test walks recursively. Success status, path parameter types, security and descriptions are not in Core and not added: the exporter is to take them from an overlay (ADR 012 D-2). The owner merged ADR 012 without answering D-1 to D-5 one by one, so they stand as proposed (`describeApi`, a client only). New public names: `describeApi` and the description types.

## 2026-12-16 — Per-status error schemas are in Core (ADR 011 implemented, additive)

The first Core prerequisite of ADR 010 is implemented. `schema.error` now accepts a validator (unchanged: it means `default`), a status map or `false`. A map has an exact status from `300` to `599` (`404` or `"404"`), a range (`"3XX"`, `"4XX"`, `"5XX"`) or `default` as keys, and a validator or `false` as values. For a failed response Core uses the first match (exact, range, `default`), never a union, so a `422` body shaped like a `404` body is a schema error instead of being accepted. A status with no entry is not validated and fails with a plain `HttpError`. An operation map merges over the resource's key by key; an operation validator or `false` replaces it. Bad keys, success statuses and non-validator values are a `ConfigError` when the client is built. A mismatch is still the error-phase `SchemaValidationError`, retry and the error classes are untouched, and `HttpError.data` is still not typed from the entries (ADR 011 D-3, deferred). The owner merged ADR 011 without answering D-1 to D-5 one by one, so they stand as proposed. The new public type is `ErrorSchemaMap`. The `RSP-9` replacement text in the contract specification is still to be written.

## 2026-12-16 — v3.1.0 opens: the Core prerequisites for two-way contracts, and what the probes found

The first step of ADR 010 now has a version folder, [`versions/v3.1.0/`](../versions/v3.1.0/), capped at `3.1.0` by the owner. It holds three Core changes that must come before any exporter or generator, each starting as a design ADR the owner approves before any code: per-status error schemas ([#178](https://github.com/a2mby/apixa/issues/178)), an API description a built client can return ([#179](https://github.com/a2mby/apixa/issues/179)) and a bounded opt-in all-errors option ([#180](https://github.com/a2mby/apixa/issues/180)). The security prerequisites #171 to #173 are listed as pending the owner's confirmation (Q-9), not as In. Two checks that ADR 010 had left open were run. Core already lets `operations.<name>.schema.body` replace the derived `create`, `update` and `patch` body type (operation-level only; `createMany` is not confirmed), so a request view of a `readOnly` / `writeOnly` schema needs no Core change. Valibot and ArkType were probed for Standard JSON Schema export: both carry `readOnly` and `writeOnly`, Valibot only through its converter's wrapper, and ArkType silently turns a `Date` (3.0.10) or a `.pipe()` output into a schema that accepts anything instead of failing like Zod and Valibot do, so the exporter must detect an unconstrained result itself. The Phase 2 specification is revised for ADR 010 in the same pull request: FMT-1 and FMT-2 for plain `.yaml`, with SCH-20, `APX081` and RSP-9 marked superseded and their replacement text left until the designs they depend on are approved. Nothing was implemented: no Core, package or dependency change.

## 2026-12-16 — The contract work becomes two-way: `defineApi()` exports OpenAPI first (ADR 010, nothing implemented)

The owner widened M1 from "a contract file generates a TypeScript client" to both directions with OpenAPI as the shared format: `defineApi()` compiles to a strict OpenAPI document, a contract imports as a typed client, and the CLI is meant to drive existing third-party generators for backends (PHP/Laravel) and other-language clients (Python) from the exported file. The export is built first and the round trip (`defineApi()` to OpenAPI to client, type-equal to the original) is a release gate. Core changes come before any generator: per-status error schemas (Q-5), a way for a built client to describe its definition as data, a bounded all-errors option (Q-7, amending ADR 009's development-only `allErrors`), and the security prerequisites #171 to #173 (proposed). `readOnly` and `writeOnly` are now supported as request and response views (Q-6) instead of rejected, the `.apixa` file name is dropped for plain `.yaml` (A6), and full OpenAPI coverage is the long-term goal, reached in profile steps. The main risk, turning a `defineApi()` definition into JSON Schema, was probed: the repository's Zod 4.6.7 exposes Standard JSON Schema (`~standard.jsonSchema.input` and `.output`, target `draft-2020-12`) and carries `readOnly` and `writeOnly`, while a `Date` or a `.transform()` throws, so the exporter must report those; Valibot and ArkType were not probed, and Core has no accessor that returns its definition. The milestone is capped at `3.1.0`; later numbering is open. The Phase 2 specification and Phase 3 plan stay as the reference for the profile and the import side and carry a banner pointing to ADR 010. No code, package, version folder or dependency was added.

## 2026-12-16 — The contract specification absorbs the owner's decisions (still unimplemented)

The owner approved the seven decisions the Phase 2 specification had left open (O-1 to O-7) and answered four of the twelve open questions of ADR 009 (Q-1 to Q-4), so `docs/contracts/` was corrected to say what is now decided instead of what was recommended. The canonical form is RFC 8785 exactly; `x-apixa.profile` is required; `envelope` and `pagination` stay inert metadata for the whole 1.x line; `APX1xx` and `APX2xx` are reserved for the loader and the generator; every diagnostic gets an RFC 6901 pointer; the machine-readable schema is deferred to Phase 3; and the specification may be stricter than the unpublished spike until profile 1.0.0 is released, after which a breaking validation change needs a MAJOR bump (the release boundary is defined). The answers: unknown vendor extensions are accepted and preserved as opaque metadata (and `x-apixa` stays closed); TypeScript names come from one deterministic mangling algorithm instead of identifier restrictions in the contract, with the Core safety words still rejected; no resource inference in 1.0; and both official dialect identifiers are accepted in `$schema` and `jsonSchemaDialect`, every other rejected. Q-5 to Q-12 stay open. Applying them needed six further choices, raised as Q-13 to Q-18 and decided the same day on the recommendations: execution-policy words are rejected inside an extension value too, the values of the inert `envelope` and `pagination` are validated (tightening them after release would be a MAJOR change), the prefix `x-apixa-` is reserved, "released" means the owner publishes the first conforming `apixa` version, names use the OpenAPI component-name characters, and the list of names that mangling avoids is frozen with the algorithm. The spike did not change: it now differs from the text in four more places, two of them in the other direction (it rejects what the text accepts), and all four are listed as gaps with a test that pins today's behavior. The rule matrix grew from 237 to 258 rules. A new `docs/contracts/phase-3-plan.md` replaces the pull-request-only Phase 3 proposal with work packages, six exit gates (automated generator typechecking, runtime integration tests, regression tests, interoperability verification, the Core prerequisites, documentation that matches the code) and the three Core security prerequisites as separate follow-ups. Nothing was implemented: no loader, parser, generator, CLI, Core change, package or dependency. The three examples did not change, and independent OpenAPI validators (a Python validator of the official schema and Redocly) accepted them again.

## 2026-12-14 — The `.apixa.yaml` contract format is specified (unimplemented)

M1 Phase 2 turned the Phase 1 architecture (ADR 009) into a versioned specification under `docs/contracts/`: the structure of a restricted OpenAPI 3.1 document, the `x-apixa` extension, the JSON Schema vocabulary, strict YAML 1.2 and canonical JSON, versioning and compatibility, a catalog of all 44 `APX` diagnostics, a supported-feature matrix, three examples, and a traceability matrix that ties each of its 237 rules to the spike's code, a test, a probe, or an explicitly future requirement. Nothing was implemented: no parser, compiler, generator, CLI, Core change, package or dependency, and `apixa@3.0.0` still does not read contracts. The spike is evidence, not a conforming reader, and the specification says where it is looser: 29 rules are future requirements, among them a missing `info.title`, wrong value types, `builtin` together with `name`, and a YAML loader that silently coerces `200:` next to `"200":`, `.inf`, integers above 2^53 and `!!set`. One of the findings changes a decision's wording: the spike's key-sorted JSON is not RFC 8785 for objects that mix integer-like keys with others (`edge.apixa.json` orders `404, 2XX`), so the specification defines the canonical form as RFC 8785 and asks the owner to approve it. Envelope and pagination stay inert metadata with their names reserved for the whole 1.x line, because executing them under the same names would change the meaning of contracts that already declare them. The three examples pass the spike's profile in secure mode with no diagnostic, plan, generate through Ajv strict mode and `openapi-typescript`, and typecheck against Core; independent OpenAPI tools (Redocly CLI and a Python validator) accept them, with and without `x-apixa`. Open for the owner: the seven decisions at the end of `docs/contracts/traceability.md`, and the twelve open questions of ADR 009.

## 2026-12-10 — Two agent workflows, and no agent merges

Eight overlapping agent skills became two primary workflows plus two specialized ones. `create-issues` investigates, verifies and files issues; `ship-changes` implements requested work or ships existing local changes as one issue, branch and pull request per independent outcome, then stops. `plan-change`, `check-structure`, `git-push`, `implement-version`, `start-version` and `apixa-workflow` were folded in or removed, along with every `gh pr merge` in the skills and generated provider files. The new always-on `apixa-delivery` rule makes merging the owner's job alone, `publish-library` stops on unmerged prerequisites instead of landing them, and `tests/ai/workflow-policy.test.mjs` fails if any agent-facing file gains a merge-capable operation.

## 2026-12-10 — Starter templates for vanilla, React, Next.js and Angular

With `3.0.0` stable on npm, the "postpone templates until the API is stable" condition was met, and `templates/` now holds four standalone starters: vanilla TypeScript (Vite), React (Vite), Next.js App Router (server prefetch and hydration), and Angular (Core through a signals service; `apixa/angular` stays planned). Each defines one mocked `todos` resource, runs without a backend, and was installed from npm, built against `apixa@3.0.0`, and clicked through in headless Chromium. The `apixa-examples` rule, the `check-structure` and `implement-version` skills and the living docs now treat templates as maintained instead of postponed.

## 2026-12-10 — One guide tree and no temporary handoffs in docs

`docs/guides/humans/*` moved to `docs/guides/*`, and `docs/README.md` became the single task-first map. The agent migration kit (`docs/guides/agents/`), the paste-in `external-context.md`, the point-in-time `docs/audits/` and the stale `use-cases.md` QA catalog were removed; the one useful agent checklist, adding a built-in dataset, was folded into the contributing guide, and `.ai/README.md` lost its one-off migration log. Older story entries, the changelog and frozen milestone folders keep their original paths as history.

## 2026-12-10 — Root config tidy and current release status

The tracked but empty `.vscode/settings.json` (already gitignored) and stale Python `backend/` entries in `.prettierignore` were removed. `versions/README.md` now records stable `3.0.0` as published on npm `latest`, and the core rule's package list names `validation`.

## 2026-12-09 — Preparing stable 3.0.0

A release-readiness audit of `27adb6c` (all Core, Mocking, Files, TanStack and integration work merged through #151) found no P0 or P1 defects: `pnpm verify` passed end to end and CI passed on Node 22 and 24. What remained was housekeeping, which this release PR does. The root `apixa` and the four implementation workspaces move from `3.0.0-rc.1` to `3.0.0`; `@apixa/internal-shared` stays private at `0.0.0`. The changelog gets one `3.0.0` entry measured against `2.0.0`, the last stable release, not against the prereleases. The audit also caught three changelog errors. `3.0.0-rc.1` was called unpublished, though it is on npm under `experimental`. The `defineMockApi` removal sat under Unreleased, though it shipped in rc.1. And the TanStack fixes #140–#144 had no entry at all. Install instructions pointed at `3.0.0-rc.0`, which lacks APIs the guides teach; they now say `npm install apixa`. The v3 scope now includes stable publication, but publication and owner approval stay unchecked until they happen. Branch protection without required checks, `ai:check` missing from CI, private package names in shipped JSDoc and the uncommitted website's stale claims were left for separate work.

## 2026-12-08 — Files: final production-readiness pass

The last Files phase before integration testing changed no behavior. It re-probed the real wire output and the real runtime behavior and wrote down what it found. Multipart array naming is now documented exactly, including what surprised the audit: an array is "all files" only if every item is a file (then `arrays` is ignored and the bare name repeats), one `null` or string switches the whole array to `name[]`, a one-file array equals a single file, an empty array has no multipart form (and with no other file the body is JSON), and the alias `docs[]` becomes `docs[][]` once the array holds anything but files; conventions differ between backends and Core does not pick one, so a caller-built `FormData` is the documented escape hatch. Upload progress is documented as bytes pulled from the body: on Node 24 an in-memory `Blob`, `File` or `FormData` is one chunk (one event at 100%), `complete` precedes the server's answer, and even a request answered with `413` reaches 100%. The memory section was the surprise: the v1.8.0 numbers came from a script removed in #124, and re-running its upload cases in fresh processes did not reproduce the raw-`Blob` (≈ 2 MiB) or "same with or without progress" `FormData` rows (the high-water readings also depend on case order), so the script was not restored and the figures became history. The guide now lists only what tests assert. Declared-name violation paths, a typed stored-file reference and per-call `dataFormat` stay deferred or declined as recorded. New golden wire tests read every part of `create`, `update`, `patch` and `createMany`; mutating the encoder fails them. Untested runtimes are named: Firefox, WebKit, Deno, Bun, React Native.

## 2026-12-07 — Files: transfer errors and contracts

Phase 3 of the Files audit closed four contract gaps without new features. A presigned call rebuilt its abort error after redaction, so a caller's abort reason that held the signed URL surfaced in `error.cause`, in `error.request.signal.reason`, in the `onTransfer` abort event and in a streamed download's error; presigned errors now carry no cause or reason, and a mid-read stream failure is generic, while ordinary requests keep the reason. `ctx.request({ dataFormat })` fell back silently on a typo; it is now a `ConfigError` (the audit also called `CallInput.dataFormat` dead code, which was wrong: `ctx.request` assigns it and the pipeline reads it). A response-limit `ValidationError` said "File validation failed"; it now describes the response, with the same class, code and `violations`. A string in a declared file field turned out to be an intentional, tested capability (the mock keeps the file behind a reference sent back) that the types deliberately do not offer: it is now one documented contract, with the types unchanged. Violation paths stay the keys as sent after a key transform, which an earlier test and `SerializationError.path` already define; showing declared names is deferred. The `toJSON` limitation in the earlier entry was worded too broadly and is corrected. Still open from the audit: file-array naming, upload progress granularity and the memory script reference.

## 2026-12-07 — Files: live and mocked requests share one encoding contract

The audit's second finding: a mocked resource accepted bodies the real request rejects (`BigInt`, cycles, an invalid `Date`, `NaN`, a `Map`, a `File` under `dataFormat: "json"`, raw bytes in a file field), so tests could pass against a mock and fail in production. The mock consumed the transformed body directly, while only `serializeBody` enforced the rules. `serializeBody` now resolves the encoding with one `planBody` and the multipart encoder became a walker with a pluggable output; `assertEncodable` runs the same plan and walkers with an empty output. The shared checkpoint in `runOperation` calls it for a mocked call, after the file rules and before anything is written, with the resolved `dataFormat` and `multipart`. Raw bytes in a file field now fail with one message that says to wrap them in a `Blob`, and a raw body is no longer stored as a mock record. Nested files stay refused by the mock: supporting them means redesigning ownership, replacement, seeding and reset in the mock file store. Observable changes are in `CHANGELOG.md`. Still open from the audit: `dataFormat` cleanup and optional file-array naming.

## 2026-12-07 — Files: bulk writes follow the single-record rules

A Files audit of `12b8142` found that almost the whole file feature (v1.1–v1.8) already exists in v3, and that the remaining work is correctness, backend compatibility and documentation, not a new subsystem. Two defects were specific to `createMany`. The multipart serializer sent a top-level array body through the generic value encoder, so `fileFields[name].name` aliases and `multipart.jsonFields`, which `create` honored, were skipped (`create` sent `profile_image`; `createMany` sent `items[0][avatar]`); each item now goes through the same field rules (`items[i][<alias>]`, one JSON part per `jsonFields` entry). And per-field `min` / `max` file counts were summed across all records, so `docs: { max: 1 }` rejected two records with one file each; they now count each record on its own and name it in the violation path (`$[1].docs`), while `fileLimits` still bound the whole request. Only the builtin `createMany` is read as a list of records; custom operations with array bodies keep their semantics. Observable changes for existing users are listed in `CHANGELOG.md`. Still open from the audit: mock/live serialization parity, a clear error for buffers in file fields, rejecting a per-call `dataFormat`, and optional file-array naming.

## 2026-12-04 — Numeric versioning policy

Adopted the [versioning and release policy](./guides/humans/contributing/publish-a-release.md)
for future stable releases. Release readiness now requires a numeric version. Existing
prerelease versions and npm dist-tags remain part of the v3 transition history.

## 2026-12-04 — Phase 4: consolidation of the mocking work

A review pass over the finished mocking work: public API, TypeScript experience, configuration, documentation, live/mock conformance and packaging. No architecture changed, no export was added or removed, and no version or release state was touched.

Found and fixed. `createResource<T>()` carried its entity for typing but not for validation, so mock rows or a `schema.response` that disagreed with `T` compiled silently (they were already rejected for `defineApi<ApiState>()`). `ValidateConfig` now hands the validators the entity from `defineApi<ApiState>()`, else the one `createResource` carries. `mock: { idKey }` repeats the resource `idKey`; runtime already rejected a disagreement, and the types now do too. Both are compile-time only.

Re-evaluated and left unchanged. A compile-time check of a custom `mock` handler's result against `schema.response`. A non-circular variant (a separate capture of `schema.response`) works for simple handlers, but rejects valid ones (the readonly `records` array for a mutable array schema), reports its errors on the whole `operations` object, and would need duplicating for the `apixa/validation` shorthand schemas. `ctx.body` / `ctx.query` stay `unknown` / `Record<string, unknown>` for the same reason: key transforms change their shape after `schema.body` / `schema.query` run. The workaround is annotating the handler's return with `z.input<typeof Schema>`; it is tested and documented.

Added. A Middleware guide; a test that type-checks the README and guide examples; a runtime live/mock conformance test for the 13 built-ins (failure classes, transport details and `resetMock` are intentional differences); a retired-symbols guard in `pnpm check:api`.

Measured. The tests typecheck needs about 5.2–5.5 GB: it passes with a 6 GB heap and aborts at 4 GB, so the 8 GB setting stays. Open for the owner: living docs still describe `3.0.0-rc.0` while the repository is at `3.0.0-rc.1`.

## 2026-12-04 — Handler-result compile-time check withdrawn

Verification found that the compile-time check added on 2026-12-05 (a custom `mock` handler's result checked against `schema.response`) could not compile valid code: `mock: () => ({ total: 1 })` beside `schema: { response: z.object({ total: z.number() }) }` failed with TS2615 / TS7023 (a circular type), because the check read the handler's return type while that handler was still being typed. A second contextual signature to capture the return type instead removed contextual typing of the handler's `ctx`. The check is removed from `inference.ts`; nothing else in the types changed. `schema.response` still sets the call's result type, and the runtime still validates the handler result. A future attempt needs a design in which the expected result type comes from the overlay's own handler signature, not from the config. The 2026-12-05 entry below stays as the record of what was tried.

## 2026-12-04 — Custom operations: `ctx.request()` kind mismatches reject

In a function operation, `ctx.request()` with a method that does not match the operation's `kind` used to throw synchronously, so `ctx.request(...).catch(...)` never saw it (`ctx.transfer()` already rejected). It now returns a rejected promise with the same `ConfigError`. No other behavior changed. Regression coverage was added for the handler context values, serialized concurrent custom writes, per-request transactions inside a function operation, error propagation, `ctx.transfer()` on a mocked resource (`MOCK_UNSUPPORTED`), the pagination contract of a handler result, and the compile-time shape of the handler context. `ctx.defaults` stays removed with `defineMockApi()`: declarative handlers use `ctx.store`, and function operations reach the store only through `ctx.request()`.

## 2026-12-05 — `defineMockApi()` removed: one way to define a resource

`defineMockApi()` and everything that existed only for it are removed from the v3 line (an intentional breaking removal, recorded in [`public-api.md`](./public-api.md#v300-breaking-removal-definemockapi) and the [v2 to v3 migration](./guides/humans/migrations/v2-to-v3.md#definemockapi-removed)): `defineMockApi`, `MockApiError`, `MockApiErrorCode`, `MockingErrors`, `InvalidSliceError`, the `MockApi*` configuration types, the adapter-only `Page` / `CursorPage` / `OffsetPage` / `PaginationConfig` / `PageParams` / `ResourceInput` / `MockSlice` types and the standalone `paginationConfig`. `defineApi()` with an inline `mock` (records, a provider, or a named dataset) is now the single API-definition system. `@apixa/mocking` keeps dataset infrastructure: the catalog, `loadDataset` and `listDatasetIds`, the dataset modules, `register`, the Node utilities, and the file fixture helpers. Every `apixa/mocking/*` subpath stays.

Why. ADR 003 moved the engine into Core but kept `defineMockApi()` as a "thin adapter", and that left two definition systems with different shapes: `type` against `path` plus `mock`, flat filters against `{ query }`, `MockApiError` against `MockError`, a separate `paginationConfig`, and function operations over `ctx.rows()` / `ctx.defaults` against declarative `mock` handlers over `ctx.store`. Each Core mock feature (handler contracts, response schemas, `slice`, shared pagination contracts, file storage, transactions) had to be mirrored through the adapter's translation layer, which could drift from the engine and had to be documented, typed and tested twice. Core already covers every capability, so keeping the adapter bought a second spelling of the same thing and a second public surface to keep compatible. Removing it makes Mocking what Core cannot own (data) and leaves execution, errors and files in Core.

Replacements. Errors are `MockError` (`isMockError`); an invalid `slice` is a `ConfigError` raised when the client is built; custom behavior is a declarative operation's `mock` handler. Core's inline features are unchanged: `mock`, `paginationConfig` / `pagination`, `slice`, `seed`, `fixtures` and `storage`. The guides, READMEs, architecture, context and ADR 003 (as a dated amendment; its original text is kept) are updated, the `ADAPT` group of `docs/use-cases.md` is retired with its IDs preserved, and the mocking guide's standalone section is replaced by a pointer to the migration. Older entries, ADR 003's original context, frozen `versions/` folders, audits and past `public-api.md` / changelog sections still mention `defineMockApi` as the historical records they are. The export snapshot and `curated-root-exports.json` must follow the source removal.

## 2026-12-05 — Custom operations: handler results checked against the contract

A custom operation's `mock` handler is now checked at compile time against the operation's own `schema.response` (its input shape), so `mock: () => ({ count: 1 })` against `{ total: number }` is a type error. There is no separate mock schema, and the runtime validation is unchanged. The check is deliberately conservative: it is skipped when a key transform, `response.parse`, a `validate` / `onResponse` hook the types can see, pagination or a non-JSON `responseType` can reshape the stored result, for empty results, and for results that are not fully typed. `ctx.store.list()` now accepts the any-of array form its runtime already supported, `ctx.records` is documented as a fresh copy on every access, and `handler.ts` reuses the shared `abortable` helper. The mocking guide gains a Custom operations section (declarative handlers, handler context, response contracts, standalone `rows()` / `defaults` / `fail()`, `ctx.request()` routing, and a comparison). The standalone `rows()` write-back is left as is: it replays rows through `create()` so duplicate ids, id generation and input validation keep applying, which `liveRows()` would skip.

## 2026-12-04 — Mocked resources reject presigned requests

A call that carries a `presigned` descriptor (a direct `{ presigned: { url } }` call option, or `ctx.request({ presigned })` inside a function operation) on a resource with `mock` now fails with `MOCK_UNSUPPORTED` before the store is touched. A presigned destination addresses a host outside the resource, which a store cannot simulate; its empty relative path was being read as the collection route, so a presigned `GET` answered with `getAll` and a presigned `POST` created a record. Mocked resources still never reach a transport, and live resources are unchanged. The existing option checks (operation policy, transport capability, no path or query options) run first. Advanced transfer operations were already rejected on mocked resources, so protocol steps never reach this guard.

## 2026-12-04 — Data-source lifecycle: shared initialization, reset recovery

Managed mock calls now wait for store initialization before taking the resource lock, so a burst of calls shares one load and one failure instead of retrying a failing provider once per queued call; a slow or hung load no longer holds the lock. `resetMock()` now rejects the waiters of a load still in flight and lets the next call start a fresh one, which is the recovery for a provider that never settles (no provider timeout or cancellation was added; providers take no signal). A call admitted before a reset is rejected instead of running against the new generation. The reset snapshot is published only after the last fallible step, together with the records and files, and the id counter no longer spreads the whole dataset into `Math.max`. Failures still retry on the next call and are not cached; a failed file load may call the provider again, and a reset that reseeds files re-runs fixture functions. This resolves the hung-provider limitation recorded on 2026-12-03.

## 2026-12-03 — Built-in operations: filtering, update and empty-dataset ids

Exact-match filters no longer let a missing field match the text `"undefined"`, `getBy` uses the same comparison as the list filters, and `id` / `id[]` are both applied when given together (with a custom `idKey`, `id` is an alias and the real field name still filters). `update` omits `undefined`-valued properties like `patch` does. Standalone `findFirst` takes a flat filter like `getAll` and `count`. The unused `MockStore.search()` helper is removed (`search` is not a v3 built-in). An empty dataset can no longer generate an id before one explicit id has set the strategy; this supersedes the earlier note that it generated numbers until then. Unknown query keys stay ordinary fields, and `getById` / `getBy` / `exists` / `getMany` keep ignoring `options.query`. `MockError` and `HttpError` stay separate.

## 2026-12-03 — Mock id generation made explicit

Mocked `create` / `createMany` generate ids only when every existing id is numeric (numbers stay numbers, numeric strings stay strings, the first record decides in a mixed dataset). Leading-zero ids such as `"001"` are not numeric. An empty dataset takes its strategy from the first explicit id and generates numbers until one is supplied. Non-numeric ids must be supplied: the error now says so and names the identity field, and `createMany` names the first record without one and inserts nothing. In `createMany`, generated ids now skip explicit ids appearing later in the same batch (before, `[{ name }, { id: 3 }]` collided). Ids beyond the safe-integer range are no longer treated as numeric, which avoids a generation loop that never advanced. No new options.

## 2026-12-03 — Mock engine correctness: filters, initialization, snapshot, commit boundary

`findFirst` and `count` now select rows through the same path as `getAll`, so `id` / `id[]` filters no longer get ignored. Store initialization is shared work that one call's cancellation or timeout cannot fail or restart: the provider runs once and later callers join it. Inline `mock` arrays are copied when `defineApi()` runs (still seeded lazily). The mock commit boundary now matches a server: `maxResponseSize` failures reject the call after the mutation committed, like response schemas and middleware already did; handler, store, file and cancellation failures still roll back. This reverses the earlier rule that a size failure discarded the write. `responseAccept` deliberately stays before commit until its semantics are reviewed. Deferred: hung-provider recovery (data-source lifecycle audit) and `search()` id filtering (Built-in Operations workstream).

## 2026-11-17 — Release candidate 3.0.0-rc.1 for experimental

Coordinated versions moved to `3.0.0-rc.1` so the advanced settings work can ship to the `experimental` npm dist-tag only; `latest` stays on `3.0.0-rc.0`.

## 2026-11-16 — Guides grouped into topic folders

How-tos now sit under `getting-started/`, `features/`, `migrations/`, and `contributing/` inside `docs/guides/humans/` and `docs/guides/agents/`. The consumer-migration pack is that migrations set: adopt, protocol, backend audit, capability gaps, copy-paste prompt, and policy. Living contracts stay at the `docs/` root. Map: [docs/README.md](./README.md).

## 2026-11-16 — ADR-008 freeze corrections

Protocol steps no longer inherit a resource error schema, entity schema, or custom response order. `settings.response.parse` infers like `response.parse`, and a builtin that sets `schema: { entity: false }` is not typed as the entity schema output. Same-scope response and query duplicates are type errors. `inspectSettings` keeps string unwrap paths. Resolved retry `methods` and `statusCodes` are copied.

## 2026-11-16 — Unified advanced settings

`settings` on `defineApis(..., { settings })`, `defineApi`, and each resource now feeds the existing layer resolver. Same-scope duplicates of `timeout`, `retry`, response hooks, middleware, and query options throw. A custom response `order` is opt-in; pagination and non-JSON responses keep the historical pipeline. Resource `schema.response` types and validates the entity, `schema.error` types HTTP error bodies, custom operations without a method are `GET`, and `validation.strict` is a TypeScript contract. See [ADR-008](./decisions/008-unified-advanced-settings.md).

## 2026-11-16 — Carry a resource entity with createResource

`createResource<T>()(definition)` returns the same resource object with `T` attached, so `defineApi()` can type that resource without `defineApi<ApiState>()`. Explicit `ApiState` still wins, and root → resource → operation inheritance is unchanged. Added under v3.0.0 at the owner's request; it was not in the written scope before this change.

## 2026-11-16 — One ship-changes issue per outcome, one pull request

`/ship-changes` now opens one issue for each outcome in the working tree and lands them together on one branch and one pull request. A shared file no longer collapses those outcomes into a single issue.

## 2026-11-16 — Ignore JetBrains .idea files

`/.idea` is gitignored beside `/.vscode`, so a JetBrains IDE session stays off the working-tree listing.

## 2026-11-16 — Per-operation schemas, pagination, and the v3 call contract

Landed Standard Schema validation on operations, the optional `apixa/validation` subpath, and the pagination and call-contract work already in the tree (`count` normalization, `getMany` batch identity, structured timeout and retry) under v3.0.0. Core stays validator-agnostic; Zod is an optional peer loaded only by `apixa/validation`. The committed Out line that deferred a Zod adapter now records this optional subpath as an owner-requested exception, not a required dependency.

## 2026-11-15 — Per-operation schemas, flat `ApiState`, and `apixa/validation`

Implemented ADR-006 (approved): Standard Schema V1 `schema` on operations, `SchemaValidationError`,
`ApiState` as a resource → entity map, and the optional `apixa/validation` subpath for Zod (plain-object
shapes read as `z.object`), as an owner-requested extension; the earlier "no Zod adapter" scope line was
updated. The implementation lives in a private workspace (`@apixa/validation`) because core must not import Zod.
Decisions made while implementing: missing body/query validate as `undefined`; pagination controls
bypass `schema.query`; mock-handler parameters are untyped (schema-derived typing exhausted the type
checker); advanced transfers honor body/response schemas. Only focused tests and targeted checks were run.
Full verification, manual testing and release are the owner's.

## 2026-11-15 — Pagination architecture

Added `paginationConfig` (with `pagination` as a resource-level alias), offset pagination, optional
metadata with honest navigation availability, shared live/mock logical-input validation and collision
detection, `buildRequest` / `parseList` adapters, navigation helpers, and the
[pagination guide](./guides/humans/features/pagination.md). Decisions: paginated operations decode the raw payload
(configured `response.unwrap` does not apply); the final contract is validated before response
middleware; navigation helpers take an explicit strategy because results carry no discriminant.

## 2026-11-14 — Align v3 documentation and READMEs with runtime

Updated `packages/{core,mocking,react}/README.md`, `CHANGELOG.md`, living docs, and human guides
under `v3.0.0` to match the implemented middleware hook objects, query serialization, response
pipeline, and pagination contracts, removing stale v2 signatures and pointing fixture links to
`tests/fixtures/` and `templates/README.md`.

## 2026-11-14 — Postpone templates and move verification fixtures into tests

Retired tracked `examples/`, reduced `templates/` to [templates/README.md](../templates/README.md) until
Apixa's API stabilizes, and moved reusable helpers, reliability/mocking tests, and the Next.js App
Router SSR fixture into `tests/` (`tests/helpers/`, `tests/fixtures/browser-next/`,
`tests/core/api-reliability.test.ts`, and `tests/mocking/mocking-demo.test.ts`). Removed obsolete
example runners and workspace entries so `pnpm verify` (including packed consumers, Chromium browser/SSR
checks, and both Edge runtimes) runs with zero template dependencies under `v3.0.0`.

## 2026-11-14 — Stabilize final v3 result contracts

Issue #121 completes pagination envelope checks and enforces final builtin shapes on live and
normalized mock responses without double shaping. Parser inference follows builtin results,
getBy values correlate with scalar entity fields, and migration guidance records the tightened
contracts. Local `pnpm verify` passes (1,699 Vitest tests, 21 AI tests, 62/62 type consumers,
browser/SSR and both Edge runtimes). The tarball dry run succeeds, but `verify:publish` is blocked
by unavailable npm authentication; Node 22/24 CI is pending. No merge or publication is authorized.

## 2026-11-14 — Align list metadata with strict collection responses

Restricted builtin list inference to array-shaped metadata, falling back to the entity array
for envelope metadata. Regression coverage protects unpaginated and explicitly disabled
pagination, array key transforms, and a single pagination envelope (PR #120).

## 2026-11-13 — v3.0.0-rc.0 middleware hook objects and pipeline parity audit

Finalized `middleware: { onRequest, onResponse, onError }` across client, resource, and operation
levels (deterministic `root -> resource -> operation` array composition, rejecting legacy array
syntax at compile and runtime), enforced strict array returns for unpaginated `getAll` (Bugbot #3),
and aligned live/mock response parsing, unwrapping, key transforms, and pagination behavior across
TypeScript, runtime, mocks, and HTTP.

## 2026-11-13 — v3.0.0-rc.0 Core architecture overhaul release candidate

Completed Phases 2–6 of [v3.0.0](../versions/v3.0.0/) ([#112](https://github.com/a2mby/apixa/issues/112))
and prepared `apixa@3.0.0-rc.0` without publishing to npm: consolidated the 13 built-in operations,
derived declarative HTTP kinds, updated `update`/`patch` to `{ body }`, standardized `{ params }`
and query/body serialization, unified `middleware[]`, implemented the explicit `response` pipeline
with `source` preservation, added bounded/excluded key transforms, aligned live/mock per-operation
`pagination`, migrated `apixa/react`, public types, `examples/frontends/query-ssr-next`, and all
packed/browser/edge/SSR consumer suites, and added the v2-to-v3 migration guide and changelog.

## 2026-11-13 — v3.0.0 operation classification and middleware

Declarative HTTP operations now derive their read/write classification from the method; custom
function operations still require an explicit kind. Client, resource and operation middleware use
arrays of hook objects in a single ordered pipeline, and existing transfer tests use that syntax.

## 2026-11-13 — v3.0.0 correctness regressions

Added failing-first coverage for the three confirmed Core bugs. Slice now uses native array
semantics and rejects pagination; invalid collection bodies raise `ResponseShapeError` with their
source response; request middleware runs before final query serialization for live and mock calls.
The configured Laravel backend also verified a middleware-modified pagination query over HTTP.

## 2026-11-13 — Opened v3.0.0 Core overhaul

Opened [v3.0.0](../versions/v3.0.0/) and [issue #112](https://github.com/a2mby/apixa/issues/112)
for the approved coordinated Core redesign. Existing v1.9.0 pagination work remains in progress
and will be carried forward where it fits the v3 contracts; no release or sign-off is implied.

## 2026-11-13 — v1.9.0: more pagination presets

Added `laravel-paginator` (page and cursor, checked against real `paginate()` / `cursorPaginate()` output of the playground backend), `strapi`, `payload` and `nestjs` presets next to `laravel`. Documented-shape tests cover each; Django REST and Spring are deliberately not presets (no page info in the body / 0-based).

## 2026-11-13 — v1.9.0: live pagination implemented

Added the object form of resource `pagination` (`preset: "laravel"`, `fields` + `params`, `parseList`) mapping a live backend's body to the page contract on `getAll`, with `ParseError` on missing fields and query-key renaming. The string form stays a type-only declaration for live resources. New `packages/core/src/api/pagination.ts`; tests in `tests/core/live-pagination.test.ts`; `pnpm verify` passed. The `nextjs-products` example still resolves published `apixa@2.0.0`, so it adopts the preset only after a release.

## 2026-11-13 — Opened v1.9.0: DX and bug fixes

Opened [`versions/v1.9.0/`](../versions/v1.9.0/) for developer-experience and bug fixes in the library. The first item comes from `examples/frontends/nextjs-products` against the Laravel backend: `pagination` shapes only types for live resources, so a real paginated body reached callers as a raw object. The contract adds a runtime mapping (apixa default shape, `laravel` preset, field-path object, `parseList`) with `ParseError` on missing fields. Contract and pointers only — no package implementation in this kickoff.

## 2026-11-12 — Release apixa 2.0.0

Bumped the single public package `apixa` from `1.0.0-rc.0` to `2.0.0` (private workspace manifests kept in step). The release is published first to the `experimental` dist-tag, then `latest` is pointed at 2.0.0 so `npm install apixa` resolves without a scope. Local `pnpm verify` and `verify:publish` checks gate the publish; CI gates the merged SHA.

## 2026-11-12 — Grouped examples and a direct Laravel launcher

Regrouped `examples/` by role: `backends/laravel-backend/`, `frontends/query-ssr-next/` (maintained)
and the local frontend playgrounds, plus empty tracked `templates/laravel`, `templates/next` and
`templates/react` placeholders. Updated the pnpm workspace globs, `.gitignore`, tracking rules,
verification scripts, docs and frozen milestone path references to the new locations. No example
code or SDK behavior changed.

Added `scripts/laravel/{macos,linux,win}` launchers and a shared helper. They check PHP, install
Composer dependencies when `vendor/` is missing, create `.env` and an app key when needed, then run
`php artisan serve --host=127.0.0.1 --port=8000 --no-reload` with optional `LARAVEL_HOST`,
`LARAVEL_PORT` and `LARAVEL_ENV` overrides. Database provisioning and migrations remain manual.

## 2026-11-12 — Documentation audit: one living structure

Removed two stale documentation sets: the 18-version `docs/apixa-backlog-versions/` catalog (several
proposals had shipped under v1.x numbering) and the v0.10-era `docs/study-guide.md`. The release
guide moved to `docs/guides/humans/publish-a-release.md`, and the owner-supplied
`publish-library` workflow became a canonical `.agents/skills/publish-library/` skill; publishing
now targets the `latest` dist-tag (`package.json`, `verify-publish-readiness.mjs`). Corrected
published-state claims (`apixa@1.0.0-rc.0` is live on npm `latest` and `next`), rewrote the
roadmap and version status tables around v1.8.1, and refreshed `README`, `docs/context.md`,
`docs/architecture.md`, `docs/external-context.md`, `docs/public-api.md`, `tests/README.md`,
`CONTRIBUTING.md` and the agent guides. No SDK behavior, public export or milestone contract changed.

## 2026-11-12 — Provider-independent AI configuration

Shared engineering rules now live under `.ai/rules/`, with seven reusable workflows in real `.agents/skills/` directories and four shared role definitions. Repository-local synchronization generates Cursor, Codex, Claude Code, Gemini CLI and OpenCode adapters while preserving native settings and hooks; conditional rule metadata is retained instead of flattened by the former generator. Automated migration and filesystem-safety checks accompany the adapters; runtime discovery evidence and provider limitations are recorded in `.ai/README.md`.

## 2026-11-11 — v1.8.1 Laravel/PostgreSQL environment verified locally

The independent Laravel 13.42.0 backend boots on PHP 8.4 with native PostgreSQL 16, empty API routing, configurable built-in CORS and private local storage. All three default migrations ran on the new development database; separate test/E2E connections, four HTTP workers, real health/preflight requests, storage cleanup, two default framework tests and a clean production dependency/cache setup were verified. `pnpm verify` passes unchanged (151 files / 1,600 tests, 62/62 type consumers, Chromium and both edge runtimes). No application behavior, SDK integration, package-version change or deployment was added; PR CI and owner sign-off remain delivery gates.

## 2026-11-11 — v1.8.1 Laravel backend playground kicked off

v1.8.0 is present on main through PR #106 (`b0cf6b4`), with Node 22/24 CI green. Issue #107 starts an independent Laravel 13/PostgreSQL environment under `examples/laravel-backend/`; this milestone provisions configuration and verifies real infrastructure only. The author retains all API design and backend behavior; no SDK changes, npm release or deployment are included.

## 2026-11-11 — v1.8.0 owner decisions resolved: secure redirects and final audit

The owner approved secure-by-default redirects (guidance-only for concurrency and session ids): the fetch transport now inspects
every redirect hop before sending, refuses cross-origin destinations before contacting them, follows an explicit
`redirectOrigins` origin with no headers, cookies or body, and fails closed in browsers, which hide redirect targets. The remaining
audit also fixed shared-object under-counting in file validation and a dataset-id path escape, and proved managed mock writes
atomic with 15 fault-injection tests. `pnpm verify` and Node 22 pass (151 files / 1,600 tests); CI and G4 sign-off are pending.

## 2026-11-11 — v1.8.0 file hardening implemented

Probed all 23 audit findings against real sockets, a fault-injectable session server and direct measurements:
four were confirmed defects and fixed test-first (abort could abort an already-completed upload, a renew/reconcile race
dropped parallel acknowledgments, checkpointing was quadratic in part count, mock path checks allocated per file) with
two files of production change and no public API change. The rest are pinned as non-issues, platform limits or
documented limitations (cached streams stay consumer-owned; custom headers follow cross-origin redirects, which needs
an owner decision), and a production guide states Apixa's guarantees versus backend responsibilities.
`pnpm verify` and Node 22 pass (146 files / 1,540 tests); CI and owner sign-off are pending.

## 2026-11-11 — v1.8.0 kicked off: file lifecycle and production hardening

v1.7.0 is merged (PR #104, squash `03fde16`, CI Node 22/24 green) and v1.8.0 starts as the final
Advanced File Handling phase. Stage 1 created `versions/v1.8.0/` with a static audit and a 23-item
provisional finding register (highest-impact candidates: redirects on ordinary requests,
abort versus completion, a renew/reconcile race, the manual mock-delete contract, quadratic
checkpoint work and multipart buffering under progress), decisions H1–H14, eight batches and owner
gates. Nothing is implemented; Batch 0 must reproduce each finding before any fix.

## 2026-11-11 — v1.7.0 signed off and merged

Node 22 and 24 CI passed on the final head of PR #104 (1,451 tests, 62/62 type consumers, Chromium,
Edge, workerd), and the owner explicitly signed off Large Files & Advanced Transfers with its
documented backend requirements and provider/range-download deferrals. Acceptance criteria are
checked off; the squash merge closes issue #103.

## 2026-11-10 — v1.7.0 prepared for remote verification

Prepared the complete Large Files & Advanced Transfers implementation for issue #103, including
chunk sessions, secure presigned requests, the S3 recipe and runtime/typing regression evidence.
Local verification passed; Node 22/24 remote CI and explicit final owner sign-off remain required
before squash merge, with backend requirements and provider/range-download deferrals retained.

## 2026-11-10 — v1.7.0 implementation: Large Files & Advanced Transfers

Implemented the owner-approved D1–D18 proposal under issue #103 through the single
`/implement-version` invocation. Explicit operation strategies use the existing request pipeline
for bounded Blob slicing, sequential/parallel scheduling, authoritative session reconciliation,
caller-owned checkpoints, SHA-256 chunk identity, safe part retries and lifecycle controls.
Ordinary uploads and downloads retain their existing defaults.

Added `createTransferControl` and specialized transfer types only to `apixa/core`; curated root
exports remain unchanged. Presigned steps isolate credentials and middleware with exact authorized
HTTPS origins and transport capability checks. The tracked Next example includes interruption and
resume plus an SDK-free backend-mediated S3 recipe. Core remains framework independent.

Regression evidence covers unsafe middleware replay, response-limit/caller-option forwarding,
checkpoint recovery, integrity, truthful progress and signed diagnostics/cache identities. See the
[v1.7.0 acceptance evidence](../versions/v1.7.0/acceptance-criteria.md) for final command results. `pnpm verify` passed in full, including 1,451 tests across 138 files,
62/62 packed type checks, React 18/19, Chromium/Next and both Edge runtimes. Node 22 independently
passed all 1,451 tests.
Resumption requires backend support; advanced upload completion must settle its response body.
A provider framework and range downloader remain deferred. Remote CI and final milestone owner
sign-off remain open. No commit, push, package-version change or publication was performed.

## 2026-11-10 — v1.7.0 kickoff: Large Files & Advanced Transfers

Created the [v1.7.0 contract](../versions/v1.7.0/) after auditing v1.1.0–v1.6.0 contracts,
public API, request/retry/security pipeline, serialization, streaming, validation, mocks and React
runtime evidence at `2cdf2e2`. Existing downloads/streams are reused. Missing session orchestration,
checkpoint reconciliation and delegated-origin security are planned through existing operations,
with bounded chunks/parallelism, per-part recovery, integrity and a backend-mediated S3 recipe.
D1–D18 record options, recommendations and trade-offs for owner review; progress, control/native
Promise, mixed read/write step binding, presigned credential/redirect policy and exports are explicit
implementation gates. Range downloads and a public provider adapter require concrete justification.

Stage 1 only: four contract files plus living pointers/roadmap/story; no production code, package
version changes, implementation command, future version folders, commit, push or publish. Broader
cleanup/performance/hardening remains v1.8.0 roadmap work; RHF/Zod remain excluded. v1.6.0 is
implemented, verified and merged, owner sign-off open; its later coverage evidence does not rewrite
older frozen checklists. v1.0.0 remains a release candidate. No fresh `pnpm verify` claim in this audit.

## 2026-11-10 — v1.6.0 framework and consumer integration implemented

Implemented [v1.6.0](../versions/v1.6.0/) through the existing three hooks, with no new public API. The audit confirmed and fixed three defects test-first: a binary value in a query identity (silent cache collision), a caller's `AbortSignal` replaced by TanStack's on reads, and binary/stream data entering `dehydrate`. Real React 18.3.1 and 19 hook scenarios now run against the packed package, and `examples/query-ssr-next` `/files` (rules, progress, cancellation) is driven in Chromium. `pnpm verify` passes (125 files / 1336 tests); owner sign-off remains open.

## 2026-11-09 — v1.6.0 kickoff: framework and consumer integration

Created the [v1.6.0](../versions/v1.6.0/) contract (Advanced File Handling, phase 7); no production code. The audit found React 18 still has no executed hook coverage, the maintained Next file scenarios are untracked (`examples/**` is ignored) while the tracked `query-ssr-next` has none, and unverified cache, stream and dehydration behavior for binary values. The plan is tests, documentation and small proven fixes through the existing three hooks, with an owner decision on the example's location and no new API unless proven.

## 2026-11-09 — v1.5.0 advanced mock file storage completed and approved

Completed v1.5.0: optional disks, safe paths and naming, lazy dataset fixtures, shared-reference cleanup and atomic managed writes extend the existing client-scoped mock store, with `defineMockApi` on the same Core pipeline. The owner signed off the milestone after `pnpm verify` passed (117 files / 1,279 tests, 62/62 packed type consumers, Chromium, Next SSR, Vercel Edge and workerd); issue #99 carries the change through squash merge. Earlier milestone sign-offs and coverage gaps remain open; no package versions are bumped, nothing is published and v1.6.0 is not started.

## 2026-11-09 — v1.5.0 advanced mock file storage implemented and verified

Implemented [v1.5.0](../versions/v1.5.0/) on [issue #99](https://github.com/a2mby/apixa/issues/99).
The existing client-scoped store now supports optional disks/paths/naming, explicit typed fixture
markers and lazy dataset fixtures, metadata filters, shared-reference ownership and fixture pins.
Managed record/file changes commit together after configured mock response checks; failures and
cancellation before commit roll back, reset invalidates pending generations, and finished handlers
reject late writes. External effects and response middleware after commit remain outside rollback.
`defineMockApi` now adapts to the existing Core mocked-client pipeline, preserving its calling
conventions and error mapping while sharing storage and reset behavior. No new engine, package,
dependency or storage driver. `pnpm verify` passes (117 test files / 1,279 tests, 62/62 packed type consumers, Chromium/Next SSR, Vercel Edge and workerd); owner sign-off remains pending.

The tracked shared runtime scenario exercises fixture seed → upload/replace → download → reset in
Node, Chromium, Next SSR (dev/production), Vercel Edge and workerd. No ignored local Next file is
claimed as delivered source. Previous owner sign-offs, React 18 runtime hook gaps and v1.4.0's local
Next scenario evidence remain outstanding; `1.0.0-rc.0` is not declared stable.

## 2026-11-09 — v1.5.0 kickoff: advanced mock file storage

Created the [v1.5.0 contract](../versions/v1.5.0/) after auditing the existing Core store,
`mockFiles` and handler handles, dataset loading, upload cleanup, downloads, validation and transfer
tests. The store already has UUID refs, metadata, resource/field listing and basic reset/rollback;
fixtures, disks/paths/naming and ownership/concurrency guarantees need extension. The contract
recommends one optional disk dimension, paths in metadata, unchanged refs, lazy per-resource fixtures
and coordinated managed commits. Storage drivers are deferred. Handler transaction semantics and
fixture-token/seed/ownership compatibility need explicit decisions before implementation.

Stage 1 only: no production code, dependency/package-version changes, future version folders,
commit, push or publish. v1.4.0 is merged and verified, not declared shipped: owner sign-off,
React 18 runtime hook coverage and delivered/browser evidence for its local Next validation scenario
remain open. Earlier owner sign-offs and the v1.0.0 release-candidate status remain unchanged.

## 2026-11-09 — v1.4.0 file validation, middleware and safety implemented

Implemented [v1.4.0](../versions/v1.4.0/). Opt-in file rules (size, count, MIME, extension, strict filenames) now sit on `fileFields` options with request-level `fileLimits` and per-operation overrides, and `maxResponseSize` / `responseAccept` bound binary responses. One checkpoint after request middleware, shared by live and mocked calls, rejects with the existing `ValidationError` (typed `violations`, no names or contents) before any request, mock write or transfer event; request streams and responses (an oversized failed-response body too, keeping its `HttpError` status) are bounded by the counting stream without buffering. `pnpm verify` passes (111 files / 1224 tests, 62/62 packed type consumers, Chromium, Edge, workerd); owner sign-off and a React 18 runtime hook test remain open.

## 2026-11-09 — v1.4.0 kickoff: file validation, middleware and safety

Created the [v1.4.0](../versions/v1.4.0/) contract (Advanced File Handling, phase 5); no production code. The audit of the v1.3.0 tree found no file limits anywhere, `ValidationError` unused for files, no pre-send checkpoint shared by live and mocked calls, unbounded stream and download reads, and client-controlled MIME/extension data. The plan adds opt-in rules to `fileFields`, one validation step in the existing pipeline, bounded counting for streams and responses, and an explicit statement that client validation is not security.

## 2026-11-09 — v1.3.0 file transfer progress, streaming and reliability implemented

Implemented [v1.3.0](../versions/v1.3.0/). An opt-in, typed `onTransfer` observer (call option or operation default) reports upload and download start / progress / complete / error / abort with the retry attempt, trustworthy totals only, and an explicit `unsupported` where the runtime cannot observe a transfer (workerd and browsers for sized uploads; browsers need HTTP/2 for stream bodies). The batch also fixed a stream that escaped its call's signal and timeout, sent stream request bodies without `duplex`, and made inline call-option callbacks contextually typed. No new package; `pnpm verify` passes. Owner sign-off and React 18 runtime transfer coverage remain open.

## 2026-11-09 — v1.3.0 kickoff: file transfer progress, streaming and reliability

Created the [v1.3.0](../versions/v1.3.0/) contract (Advanced File Handling, phase 4); no production code. The audit of the v1.1.0/v1.2.0 tree found no progress seam in `Transport`, a streamed response that escapes the caller signal and timeout once the operation resolves (`cleanup()` runs in `finally`), stream request bodies sent without `duplex`, and no classification of interrupted transfers. The plan locks an opt-in `onTransfer` design in a Batch 0 spike and promises honesty: no fabricated totals, percentages or acknowledgments.

## 2026-11-09 — React peer guard and npm type-consumer matrix land

The hook peer guard (`RequireTanStackQuery`), the packed-tarball type-consumer verification (`scripts/verify-type-consumers.mjs`, now part of `pnpm verify:consumers`) and the optional-peer install docs shipped as their own change, separate from the v1.1.0/v1.2.0 file-handling work. Missing `@tanstack/react-query` now yields a named error type instead of `any`.

## 2026-11-09 — v1.2.0 file downloads and binary responses implemented

Implemented [v1.2.0](../versions/v1.2.0/). Operations can declare `responseType`, and a literal
`responseType` (operation or call, also through `ctx.request`) now types the result as `Blob`,
`ArrayBuffer`, `string` or `ReadableStream`, with `defineApi<T>()` metadata still winning. Failed
downloads read their error body by content type, explicit text/binary 204s give typed empty values,
unknown `responseType` values throw `ConfigError`, and binary data skips key transforms and JSON
shaping. `parseContentDisposition` reads filenames; mocked operations read the v1.1.0 file store
through a read-only `files` handle and return coerced bodies with content headers. Abort, timeout
and retry behavior needed no change and is now covered by tests. Verified with the full gate (979
tests, 62 npm type-consumer checks, Chromium, Next SSR, Vercel Edge, workerd). Owner sign-off
open. A stray `apixa` self-dependency in the root `package.json` (and lockfile) broke the
architecture test and was removed.

## 2026-11-09 — v1.2.0 kickoff: file downloads and binary responses

Started [v1.2.0](../versions/v1.2.0/), phase 3 of Advanced File Handling. The audit found that
`responseType` (`blob`, `arrayBuffer`, `text`, `stream`) and `{ full: true }` already work per call
but are untyped, cannot be declared on an operation, read failed downloads as blobs, return `null`
for 204 whatever the type, and have no tests; mocks cannot serve uploaded files and nothing parses
`Content-Disposition`. The contract adds operation-level `responseType` with type inference,
truthful error and empty bodies, `parseContentDisposition`, and mock downloads from the existing
v1.1.0 store, with no new package and no separate download client. Contract only: v1.1.0 stays
implemented with owner sign-off open, and its work is not yet committed to `main`.

## 2026-11-09 — Remove the stale structure.txt snapshot

Deleted `structure.txt`, a hand-kept directory tree from an older layout that nothing referenced.
`docs/architecture.md` remains the single source map of the repository.

## 2026-11-09 — v1.1.0 release blocker: hooks typed `any` without TanStack

A real npm consumer of `1.0.0-rc.0` saw `useResource` / `useResourceQuery` return `any`
(`useResourceMutation` stayed typed). Cause: `@tanstack/react-query` is an optional peer, npm does
not install optional peers, and an unresolved import in declarations is an error type that makes
`any & UseQueryResult<…>` `any`. pnpm workspaces always had it, so every check passed. Fix: every
hook overload returns `RequireTanStackQuery<…>` (`packages/react/src/peer.ts`), which becomes a
named `ApixaMissingPeer_Install_tanstack_react_query` interface when TanStack does not resolve.
New `scripts/verify-type-consumers.mjs` installs the packed tarball with npm outside the workspace
and checks core-only, React 18/19 with and without TanStack, three TypeScript versions, two module
resolution modes, and skipLibCheck on/off. Documented limit: `skipLibCheck: true` hides the
unresolved-module error itself. Recorded in [v1.1.0](../versions/v1.1.0/).

## 2026-11-08 — v1.1.0 file handling implemented

Implemented [v1.1.0](../versions/v1.1.0/) after the owner expanded and finalized its scope. Core now
chooses JSON or multipart per request (multipart automatically when a body holds `File` / `Blob`;
`dataFormat` overrides; binary is never JSON-stringified), with a documented bracket / repeated-name
encoding, aliases, JSON-encoded fields, `SerializationError`, and `Content-Type` removal so the
transport sets the boundary. `fileFields` is entity-checked and derives `File | Blob` inputs for
`create` / `update` / `patch` / `upsert` / `createMany`. Mocked resources store uploaded bytes in a
per-client virtual file store (`mockFiles`) with string references in records, replacement and
cleanup, and all-or-nothing writes. The earlier plan to defer mock storage to a later phase was
reversed by the owner; advanced storage (disks, fixtures, lifecycle) stays planned. Full
`pnpm verify` passed (925 tests, packed consumers, Chromium, Vercel Edge, workerd). Nothing was
committed, pushed, published or version-bumped.

## 2026-11-08 — v1.1.0 audit and `fileFields` type contract

Audited Core before coding: `serializeBody` already passes `FormData`/`Blob` through but would
`JSON.stringify` a plain body holding a `File` into `{}`, `transformKeys` already leaves `File`/`Blob`
untouched, middleware sees the public body before serialization, and `FormData` is replayable across
retries. Added the type-level contract only: `fileFields` (array or `{ name }` object, checked against
the entity), derived `File | Blob` inputs for `create`/`update`/`patch`/`upsert`, and an
operation `dataFormat` (write operations only). Reads are unchanged. There is no runtime yet, so
`validate.ts` still rejects `fileFields` loudly. Design decisions are recorded in the v1.1.0
implementation plan; six remain open. Nothing was exported, committed, pushed or published.

## 2026-11-08 — Start v1.1.0: file-field foundation (Phase 1 of 9)

Kicked off [v1.1.0](../versions/v1.1.0/) — Advanced File Handling, Phase 1. The contract covers
resource-level `fileFields`, entity-checked names, derived `File | Blob` write inputs with `string` /
`string[]` reads, automatic multipart, an operation `dataFormat` override, and binary-safe
serialization/middleware. The nine-phase file roadmap is recorded in `docs/roadmap.md`; only this
folder was created. `v1.0.0` was checked first: only `apixa@1.0.0-rc.0` is published and there are
no tags, so it is not treated as stable and its folder is untouched. Eleven design decisions (D1–D11)
are open in the implementation plan. No library code, version bump, commit, push or publish.

## 2026-11-08 — One npm package, private modular implementations

The owner's final v1 decision supersedes the four-publication plan: only `apixa@1.0.0-rc.0`
will be published. Core, Mocking, React and shared helpers keep their source boundaries as private
workspace modules. One code-split runtime build and a separate canonical declaration emit preserve
identity and framework independence. All 14 `apixa` paths and their symbol snapshots remain unchanged.
The former scoped package paths are development identities, not public installation paths; errors
now recommend only `apixa/mocking/register` and `apixa/mocking/node`. Consumer, browser and Edge
checks use one tarball. Scope ownership no longer blocks this packaging. The final checkout fallback in the Node helper
recognizes both private and public build layouts. Verification passed 841 tests (76 files),
single-tarball consumers on Node 22/24, Chromium, workerd and Vercel Edge Runtime; npm dry-run
confirms `a2mby` can publish the root package. See
[ADR 005](./decisions/005-single-package-distribution.md). Nothing was published, committed or pushed.

## 2026-11-07 — Release-candidate hardening (Phase 3)

The four packages were verified as a release candidate and the audit found one real defect: thrown
errors exposed the outgoing `Authorization` header and request body to `console.log` and error
reporters. `ApiError.request` and `.response` are now non-enumerable (still readable). Verification
grew to match the claims: public exports are checked against declarations and a snapshot, the Next.js
example runs in real Chromium, and the packed facade runs in `workerd` and the Vercel Edge Runtime.
The architecture checker's failure detection is tested. The `@apixa` npm scope is owned by a different
npm user than the one logged in here, so publishing `@apixa/*` is blocked until that is resolved; see
[the release guide](./guides/humans/contributing/publish-a-release.md). Nothing was published.

## 2026-11-07 — `apixa` facade and `@apixa/react` (Phase 2)

`@apixa/tanstack-query` is now `@apixa/react` (it was never published under the old name), and the
root `apixa` package is a re-export facade over `@apixa/core`, `@apixa/mocking` and the optional
`@apixa/react`: a curated root plus `apixa/core`, `apixa/mocking*` and `apixa/react[/advanced]`. The
React package gained `ApixaProvider`, an Apixa `QueryClient` (TanStack's, with `staleTime`, `gcTime`,
`retry`, `networkMode` and `meta` shorthands), `ApixaHydrationBoundary` and `dehydrate`; `QueryClient`
and `dehydrate` also live in the React-free advanced entry so Server Components can prefetch. Its
two entries are now one code-split build, which gives them a single shared `QueryClient`. All four
packages are at `1.0.0-rc.0` with Node 22+; nothing has been published. Packed consumers cover a
root-only install without React, React 18 and 19, Vite, and Next.js production and development with
Server Component prefetch and hydration. The facade's declarations are built per entry because a
single multi-entry build made `apixa/core`'s types import `@apixa/react`.

## 2026-11-07 — Architecture contract and shared integration layer (Phase 1)

Four public packages (`apixa`, `@apixa/core`, `@apixa/mocking`, `@apixa/react`) and one private
shared layer are now the documented target ([ADR 004](./decisions/004-four-packages-and-private-shared-internals.md)).
Implemented: `@apixa/internal-shared` with the resource key algorithm and operation classification
moved out of the TanStack package (behavior unchanged, bundled into its output), a dead Core
declaration that named a Mocking module removed, and `pnpm check:architecture`, which checks
dependency direction, cycles, framework and Node leakage, private imports and built output with the
TypeScript module graph. Not done yet: the `apixa` facade, the `@apixa/react` rename, `ApixaProvider`
and `QueryClient`; the migration map is in [public-api.md](./public-api.md).

## 2026-11-07 — Unified npm package prepared

The root `apixa` manifest now builds a publishable Core entry and optional Mocking and React
subpaths from the existing packages. A packed consumer verifies the root can run without React or
unpublished `@apixa/*` installs, while the React path works when its peers are present. No npm
publication or version bump has occurred.

## 2026-11-07 — Mock handler types and cancellation verified

The v1.0.0 Mocking work now has compile-time coverage for `defineApis` handler records, nested path
parameters, and raw handler responses under response transforms. Cancellation tests found and fixed
a race that could start a handler after an async mock provider finished loading, even though the
request had already been aborted. The Core, Mocking, packed-consumer, and tracked example gates pass.

## 2026-11-07 — Custom declarative operations can define their own mock behavior

A custom declarative operation now takes an optional `mock` handler with typed `records`, a small
copy-safe `store`, path `params`, `query`, `body` and `signal`, so a mocked `getActive` or `archive`
does exactly what the author wrote instead of being unsupported. Without a handler the operation
still rejects with `MOCK_UNSUPPORTED`, and on a live resource the handler is ignored. The same
engine, client-scoped stores and request lifecycle serve it; no second operation registry exists.

## 2026-11-07 — Mocking stabilized for v1.0.0

A custom declarative operation on a mocked resource no longer runs a builtin because its path looks
like an id; it rejects with `MOCK_UNSUPPORTED`, mock writes refuse prototype-changing keys, and
`@apixa/mocking` takes Core as a peer dependency. `defineMockApi` now shares Core's `getAll`
contract (same filters, pages and `slice`), paginated reads copy only their page (100,000 rows: 169
ms to 0.04 ms), and each synthetic dataset has its own import path. `pnpm typecheck` now covers the
tracked example and CI runs the packed-consumer checks. See the CHANGELOG for the migration notes.

## 2026-11-07 — v1.0.0 Query hardening verified and recorded

`useResource` helper types now match runtime precedence for reserved names. New tests pin
idempotency across every retry layer, request-scoped SSR isolation, concurrency stress, and
infinite edge cases. The v1.0.0 scope, plan, and acceptance criteria now include the Query DX work;
seven acceptance items are checked, including runtime runs on the TanStack 5.90.1 peer minimum and
real-browser hydration. The full v1 release item stays open.

## 2026-11-07 — Stale fetches can no longer replace confirmed mutation data

A fetch sent before a write reached the server is now restarted when the write succeeds, instead of
landing afterwards and restoring old data on optimistic or inactive entries. Deterministic race and
manual-cache-takeover tests cover the behaviour, and the Query README documents the optimistic
ordering model. Part of the v1.0.0 Query hardening.

## 2026-11-06 — Query DX: prefetch, cache, infinite, optimistic, and mutation state

The three Query hooks now cover prefetching, typed cache access, cancellation, infinite lists, live
mutation state on each write function, and declarative optimistic updates that stay correct under
concurrent calls, with no new hooks and no custom cache or scheduler. Advanced server prefetch
helpers back the updated `query-ssr-next` example. This advances the v1.0.0 Query workstream.

## 2026-11-06 — Opt-in idempotency keys on Core writes

Write operations can declare `idempotency: true` or `{ header, generate }`, and Core then sends one
`Idempotency-Key` per call, reused across Core retries and an error-middleware replay. Reads reject
it at type and runtime level; `createIdempotencyKey` lets integrations reuse a key across their own
retries. This is an opt-in Core addition alongside the v1.0.0 Query workstream, not a scope item.

## 2026-11-06 — Expose Cursor commands to Claude and Codex, add `/ship-changes`

`.claude/commands`, `.claude/skills` and `.agents/skills` now symlink to `.cursor/`, so Claude Code and
Codex can use the same commands and skill. `/ship-changes` reads the working tree, opens one or more
issues, and lands each on `main`. The sync script no longer drops the `## graphify` section of
`AGENTS.md`.

## 2026-11-06 — Remove the `@apixa/mocking/data` entry points

`@apixa/mocking/data` and `@apixa/mocking/data/users-mock` were only compatibility re-exports of
`@apixa/mocking/datasets`, so both are gone. Records and entity types now come from `/datasets`;
`/register` and `/node` remain as internal tooling.

## 2026-11-06 — Explicit operation kinds and the final TanStack Query hooks

Core now requires `kind: "read" | "write"` on every custom operation, rejects `kind` on built-ins, and
validates kind against HTTP method at construction and per `ctx.request()`. `useResourceQuery`
exposes reads only, `useResourceMutation` writes only (no single-operation overload, no
`readOperations`), and `useResource` is a thin composition with top-level `mutations`. This advances
the v1.0.0 Query workstream; the breaking changes are listed in `CHANGELOG.md`.

## 2026-11-06 — Finalize `@apixa/mocking` entry points and mock-store memory

`@apixa/mocking/datasets` is now the canonical dataset entry: lazy `loadDataset(id)` plus eager
direct named imports (the six small synthetic sets). `/data` and `/data/users-mock` remain as
compatibility re-exports; `/node` and `register` are unchanged (register imports a lazy-only
`loader`, so it never loads records). `MockSource.immutable` lets a store reset from the
module-cached built-in dataset instead of keeping a private snapshot (~48% less heap per store in
`scripts/measure-mock-memory.mjs`); inline arrays and providers keep their snapshot. `slice` is
documented as a seed window — the full JSON is still imported. Added packed-consumer and
browser-bundle verification (`scripts/mocking-consumer.mjs`).

## 2026-11-06 — `defineMockApi` follows the `defineApi` structure

`defineMockApi({ resources: { … } })` is now the main form: resources live under `resources`, and
the operation-selection settings (`defaultOperations`, `readOnly`, `writeOnly`, `operationGroups`)
can be set on the root as shared defaults (resource wins; groups merge per group). Selection runs
through Core's own `expandOperations`, and the client type reuses Core's `KnownOpName` /
`MaybeOpName`, so a disabled method is absent from autocomplete and type checking. Handlers in
`operations` get a typed `ctx` and builtin arguments from the dataset with no annotations; custom
operations infer their arguments and return from the handler. HTTP-shaped operation objects are
rejected (no local meaning). The flat `{ users: "users-mock" }` form remains as a compatibility
shorthand. Core now exports `expandOperations`, `BUILTIN_CONVENTIONS`, `KnownOpName`, `MaybeOpName`.

## 2026-11-06 — Harden Query parity and explicit mocking register (#65)

Named mock datasets now load only after an explicit `@apixa/mocking/register` import (Core
`registerMockDatasetLoader`), instead of a dynamic Core import of the mocking package.
`@apixa/tanstack-query` tightens `useResource` / plain-signature / mutation-callback parity with
native TanStack, bumps the React Query peer floor to 5.90.1, and extends consumer verification
scripts and tests. Advances the in-progress v1.0.0 Query workstream.

## 2026-11-04 — Land v1.0.0 TanStack Query workstream (#63)

Shipped the Query workstream under `versions/v1.0.0/`: Core operation `kind` / metadata so
integrations can classify reads vs writes without verb heuristics; query-only
`useResourceQuery` (inherited reads, tracked re-render parity, signal-by-position); resource-wide
`useResourceMutation` plus the existing single-op form; `useResource` facade; advanced
`createResourceQueryOptions`; SSR Next example; and hardening tests. Full product v1 publish
remains open per acceptance criteria.

## 2026-11-04 — Add proposed backlog version catalog under docs/ (#60)

Checked in the planning-only tree at `docs/apixa-backlog-versions/` — eighteen proposed
milestones (`v0.12.0`–`v0.29.0`) with context/scope/plan/acceptance drafts, kept outside
`versions/` so none become an active coding contract until `/start-version`. Index at
`docs/apixa-backlog-versions/backlog/README.md`; roadmap links to it for later work. (The catalog
was removed on 2026-11-12 because several proposals shipped under v1.x numbering; git history keeps
the drafts.)

## 2026-11-04 — Complete the defineApi architecture: resources, defineApis, client-scoped mocking (#58)

Implemented Parts C–F of the defineApi architecture specification on top of #57.

- **Configuration:** Resources now live under `resources`. `defineApis()` reuses the same
  engine. Configuration is validated when the client is built, unknown keys are rejected at
  compile time and at runtime, and clients are frozen.
- **Mocking:** Removed global mock processors and the pathname-matched mock transport. Mocking
  is now a data-first, client-scoped execution branch backed by one `MockStore` that
  `defineMockApi` also uses. It supports dataset IDs, inline records, providers, and
  `{ data, idKey, seed }`. All 15 advertised datasets now resolve, each loaded lazily on its
  own. A mocked resource never falls back to the network.
- **HTTP lifecycle:** Added header providers, origin checks after middleware, a single
  timeout/retry/abort lifecycle, and hook-style middleware in three styles sharing one
  pipeline.
- **Transforms:** Added typed recursive key transforms (root, resource, and operation level) that throw on collisions.
- **Middleware:** Error middleware gets `replay()` for token-refresh flows, and operations with an unknown body type accept an omitted body.
- **Tests:** The suite grew from 247 to 443 tests.

## 2026-11-04 — Land defineApi operation and type refactor (#56)

Aligned `defineApi`'s generated methods with literal runtime resource configuration while keeping
the explicit metadata and inferred call forms. Consolidated builtin defaults and group membership,
renamed the public bulk methods to `createMany` / `deleteMany`, and made the four specialized
builtins execute independent requests. Added default/group/individual selection, cross-origin
operation-path protection, mock ID filtering, and TanStack support for partially disabled resources.

## 2026-11-04 — Land v0.11.0 harden leftovers (#54)

Closed the stacked post-v0.10 hardening that had to wait for a separate issue: `ParseError` on
malformed declared-JSON bodies, a single `decideRetry` per failed attempt, and
`useResourceMutation` for builtins/custom ops outside `useResourceQuery`. Froze
`versions/v0.11.0/` and added `docs/study-guide.md` (removed on 2026-11-12 as a stale v0.10-era
snapshot; see git history). Several acceptance items (mock store clone,
extended mock routes, `readOnly` / pagination typing, path validation, composed-builtin delegation)
had already shipped inside the v0.10.0 land via shared files — this issue documents that and lands
the remaining dedicated pieces.

## 2026-11-04 — Land v0.10.0 fully customizable resource operations (#52)

Shipped `operations` as config object, function, or `false` per key on both `defineApi` and
`@apixa/mocking`, with 11 always-on builtins (`getBySlug`, `patch`, `upsert`, `count`, `search`,
`bulkCreate`, `bulkDelete`, `getMany`, `exists`, `findFirst`, `getBy`) next to the original CRUD
five. Custom ops call as `api.resource.<name>()`; suggested-keys typing covers all 16 names.
Acceptance criteria for `versions/v0.10.0/` checked. Follow-up hardening (parse failures, mock
bridge gaps, TanStack coverage) stays for a separate v0.11.0 issue — some shared-file prep already
rode along in this tree and will be scoped there.

## 2026-11-02 — Revise v0.10.0 builtins to always-on; add `getBy` (#52)

Direction change, by direct user request: the 11 builtins added in v0.10.0 (10 originally scoped

- a new `getBy` general lookup) flip from opt-in-only to **always-on** for any resource with a
  `path` — the same default-first treatment the original 5 have had since v0.2.0. No `operations`
  entry is needed to call `api.users.count()`, `api.users.exists(id)`, etc.; `false` still removes
  one by name. Added `getBy(fieldOrPath, value)`: a `:placeholder` in the first argument
  interpolates, otherwise the value is appended as a path segment — a general escape hatch for a
  one-off custom field/key lookup without a preset convention. Mirrored on `@apixa/mocking`
  (`getBy` finds by any given field name against the in-memory store). Simplified Core's
  `inference.ts` (the old "referenced opt-in" branch collapses into the same always-on branch as the
  original 5). Updated `tests/core/default-operations.test.ts`, `tests/core/define-api.test.ts`,
  `tests/mocking/mock-api.test.ts` (now expect all 16 names), `examples/next/lib/api.ts`
  (simplified — builtins no longer need declaring), and all v0.10.0 planning docs + `docs/conventions.md`
  / `docs/context.md` / `docs/architecture.md` / `CHANGELOG.md` to match. `pnpm typecheck` and
  `pnpm test` (188 tests, 27 files) pass. Still uncommitted on `task/52-customizable-resource-operations`.

## 2026-11-02 — Implement v0.10.0 Fully customizable resource operations (#52)

Shipped `operations` accepting a config object, a function, or `false` per key on both
`defineApi` and `@apixa/mocking` resources. `false` removes a builtin (no-op if inactive); a
function runs through a bound `ctx.request()` / `ctx.rows()` + `ctx.defaults` helper instead of
reimplementing the pipeline, and is called exactly like a generated operation. `operations` now
suggests the 15 known names via `OperationsBag<V>` while still accepting arbitrary custom keys.
Added 10 opt-in builtins (`getBySlug`, `patch`, `upsert`, `count`, `search`, `bulkCreate`,
`bulkDelete`, `getMany`, `exists`, `findFirst`) — never auto-expanded; `exists` / `findFirst` /
`getMany` are composed over `getById` / `getAll`, not new backend routes. Mirrored the same
surface on `@apixa/mocking` (`mock: "<dataset-id>"` and `defineMockApi`); documented that the
generic mock REST store only simulates the wire shapes it already understood (plus `patch` /
`upsert` for free), the same honesty as an unimplemented real backend route. 33 new tests across
Core and mocking; `pnpm typecheck` and `pnpm test` (184 tests) pass. Implementation only — not yet
merged to `main`.

## 2026-11-02 — Start v0.10.0 Fully customizable resource operations

Opened [`versions/v0.10.0/`](../versions/v0.10.0/) to let `operations` accept a config object, a
function, or `false` per key — on both `defineApi` and `@apixa/mocking` resources — with custom and
built-in operations surfacing identically as `api.resource.<name>()`. Locks 10 new opt-in builtins
(`getBySlug`, `patch`, `upsert`, `count`, `search`, `bulkCreate`, `bulkDelete`, `getMany`, `exists`,
`findFirst`) and suggested-keys typing for `operations` autocomplete. Contract and pointers only — no
implementation in this kickoff.

## 2026-11-01 — Land v0.9.0 Flatten Core mock syntax

Shipped `mock: "<dataset-id>"` on `defineApi` resources (removed `mock: true` / `mockConfig`). Resource-level `pagination` sits next to `path` / `slice` / `mock`. Core `MockDatasetIds` lists known catalog ids for autocomplete without importing `@apixa/mocking`. `defineMockApi` accepts string shorthand. Next playground + docs/tests updated.

## 2026-11-01 — Start v0.9.0 Flatten Core mock syntax

Opened [`versions/v0.9.0/`](../versions/v0.9.0/) to collapse `mock: true` + `mockConfig` into `mock: "<dataset-id>"`, put `pagination` beside `path` / `slice` / `mock`, fill Core `MockDatasetIds` for autocomplete without importing `@apixa/mocking`, and add `defineMockApi` string shorthand. Contract and pointers only — no package implementation in this kickoff.

## 2026-10-30 — Land v0.8.0 Unified TanStack Query resource integration

Shipped `@apixa/tanstack-query` with primary `useResourceQuery` (list state + Promise CRUD/`getById` + invalidate + `mutations.*`). Internals: key factory, controller `queryOptions`/`mutationOptions`, invalidate-first cache with D1 callback order. Escape hatch `@apixa/tanstack-query/advanced`. Next playground migrated; tests under `tests/tanstack-query/`. Core remains React-free. Deferred: `patch-list`, optimistic helpers, infinite queries, auto custom ops.

## 2026-10-30 — Start v0.8.0 Unified TanStack Query resource integration

Opened [`versions/v0.8.0/`](../versions/v0.8.0/) for optional `@apixa/tanstack-query` with non-negotiable unified `useResourceQuery` DX. Locked D1–D5 in the implementation plan: callback composition order, mutation concurrency/pending semantics, inference from Apixa signatures, query-key identity (scope + list params), and invalidate-first v1 cache (defer `patch-list` / optimistic / infinite). Contract and pointers only — no package implementation in this kickoff.

## 2026-10-30 — Align mockApi getAll typing with defineApi lists (#45)

`defineMockApi` `getAll` is now strictly `T[]` or `Page<T>` (no `Page | T[]` fallback). Next `api` / `mockApi` users both return `User[]`; paginated `Page` stays on comments. Playground query uses `data ?? []` typed as `User[]` so TanStack defaults are not `never[]`.

## 2026-10-30 — Align Core builtin name with mocking: `getById` (#43)

Renamed `defineApi`’s builtin `getByID` → `getById` (conventions, `BuiltinOpName`, `ResourceClient`, docs, tests) so it matches `defineMockApi`. Breaking; no alias. Shipped `versions/` folders left historical.

## 2026-10-30 — Mock `slice`, full users-mock, drop users-sample; land v0.7.0 (#41)

Renamed mock `size` → `slice` (`number` | `{ start, end }`) with `InvalidSliceError` under `MockingErrors`; Core `users-mock` now seeds all 100 rows; removed `users-sample` / `@apixa/mocking/data/users`. Also shipped v0.7.0 thin Core + plugin seams (path-param concat, `full` / re-callable middleware, extension interfaces, structured error codes).

## 2026-10-21 — Start v0.7.0 Thin Core + plugin seams

Opened [`versions/v0.7.0/`](../versions/v0.7.0/) to make Core thin and stable: types cleanup, body/query runtime, RequestOptions (`full` / `responseType` / `meta`), breaking middleware re-call model, retry hooks, extension seams (mock keys move to `@apixa/mocking` augmentation), and structured error codes. Auth/cache/validation/pagination helpers stay out. Contract and pointers only — no implementation in this kickoff.

## 2026-10-21 — Land v0.6.0 Core request reliability (#39)

Shipped abort/`AbortSignal` + timeout product surface (`AbortError` / `TimeoutError`), opt-in `retry` (safe `GET`/`HEAD` defaults, exponential backoff), and thin ordered `middleware` wrapping the retry loop. Selective mock transport honors `AbortSignal`; Next `lib/api.ts` demos the config. Core-only; schema hooks and live pagination conventions remain planned.

## 2026-10-21 — Start v0.6.0 Core request reliability

Opened [`versions/v0.6.0/`](../versions/v0.6.0/) for first-class abort/`AbortSignal`, documented timeouts, configurable retries, and thin middleware. Core-only; no client/server packages, schema library, TanStack package, or live pagination conventions. Contract and pointers only — no reliability implementation in this kickoff.

## 2026-10-21 — Ignore Next local scaffolding in git (#36)

Git keeps only the Next demo API surface (`README`, `app/page.tsx`, `lib/api.ts`, `lib/comments.ts`, `lib/mock-api.ts`). Local scaffolding (`package.json`, `tsconfig.json`, layout/components/query client, etc.) stays on disk for running the app but is gitignored.

## 2026-10-21 — Paginated mock pages through TanStack Query (#34)

Kept `defineMockApi` honesty: `pagination: true` → `Page<T>` (`data`, `total`, `page`, `pageSize`, plus `previous` / `next` page numbers). Next example wires `useQuery` to the page envelope and reads `.data` in the UI — no unwrap helper.

## 2026-10-18 — Human and agent how-to guides (#32)

Added `docs/guides/` with `humans/` and `agents/` folders: short task guides (extend `MockDatasetIds`, fix a small bug, plan-and-land via `/plan-change` + `/git-push`). Conventions and the docs Cursor rule point at the new tree so contributors and agents share the same how-to home.

## 2026-10-18 — MockDatasetIds autocomplete for mockConfig.type (#30)

Core exports an empty extensible `MockDatasetIds`; `@apixa/mocking` data modules merge preset ids next to `registerDatasetPreset`, so importing `@apixa/mocking/data` teaches `mockConfig.type` autocomplete while still accepting custom strings. Builtins cover the small synthetic presets; mocking README documents the customize-your-own pattern. `/git-push` now always runs `npm run format`, and Prettier-only diffs outside Touches are allowed.

## 2026-10-18 — Resource mocks without side-effect mocking import (#28)

Core treats `@apixa/mocking` as an optional peer: when `defineApi` sees unhandled `mock` / `mockConfig`, it strips those keys and deferred-loads `@apixa/mocking/register` on first request. No side-effect `import "@apixa/mocking"` is required; missing peer yields a clear error. Extends shipped v0.5.0 without a new versions folder.

## 2026-10-18 — Standalone `defineMockApi()` in `@apixa/mocking`

Added `defineMockApi({ users: { type, size, pagination } })`: a local, in-memory mock API with typed CRUD, pagination, and isolated state per call — no `defineApi()`, transport, or network. Datasets load lazily from the root `datasets/` JSON (one chunk each); `@apixa/mocking/data` exports typed records and entity types. Removed `createMockTransport` (and the unusable `createSelectiveMockTransport` export). Core and its resource-level `mock` / `mockConfig` processor are untouched. Three datasets (`states-csc`, `states-parseapi`, `counties-parseapi`) are not exposed: too large, and two have non-unique ids.

## 2026-10-18 — Resource-level mock / mockConfig on Core defineApi (#25)

Core gained a generic `registerDefineApiProcessor` extension point; `@apixa/mocking` registers a processor that honors resource `mock` / `mockConfig` (selective Transport, in-memory CRUD, size + pagination envelope) without a second `defineApi`. Typed presets ship as `@apixa/mocking/data/*`. Global `createMockTransport` kept for compatibility.

## 2026-10-18 — Land v0.5.0 Simple Mocking and dataset collection (#23)

Shipped `@apixa/mocking` (browser-safe transport + `@apixa/mocking/node` loaders), removed FastAPI `backend/` and backend scripts, and filled root `datasets/` with domain folders, `manifest.json` provenance, and `ATTRIBUTION.md`. Imported CC0/ODbL geography/reference sets; generated deterministic synthetics (Faker seed `230523`) where redistribution was unclear. Core production Fetch path unchanged; online catalog remains planned only.

## 2026-10-18 — Expand local mock dataset collection (#23)

Filled root `datasets/` with domain folders (`geography`, `reference`, `users`, `companies`, `products`, `orders`, `social`, `comments`), `manifest.json` provenance, and `ATTRIBUTION.md`. Imported CC0 parseapi lists + ODbL CSC/mledoze (cities capped to capitals). Skipped unclear/restricted sources (DummyJSON, country-codes combo, catalog sites); substituted deterministic Faker/PRNG synthetics (seed `230523`). Registry walks nested folders. Build script: `pnpm datasets:build`.

## 2026-10-18 — Land v0.5.0 Simple Mocking

Shipped `@apixa/mocking` (`loadDataset`, `listDatasets`, `createMockTransport`), root `datasets/users-sample`, Next + basic examples on mock transport, and removed FastAPI `backend/` plus backend run scripts. Core production Fetch path unchanged (no Core `mocks` API). Online catalog remains planned only.

## 2026-10-18 — Start v0.5.0 Simple Mocking

Opened [`versions/v0.5.0/`](../versions/v0.5.0/) for local JSON datasets, an `@apixa/mocking` registry + mock `Transport`, and removal of the FastAPI `backend/`. No website or hosted catalog in this milestone. Contract and pointers only — no mocking implementation in this kickoff.

## 2026-10-18 — Land v0.4.0 entity-only `defineApi<T>()` state typing

Replaced branded `type<T>()` markers with a resource-only Zustand-style state: `defineApi<AppApi>()({ … })` where `AppApi` declares `path` + `entity`. Core derives `create` / `update` (`Omit` / `Partial` on `"id"`), types root builtins separately, and adds `BuiltinHeaders`. `type` / `Type` / `Infer` are removed from `@apixa/core`.

## 2026-10-18 — Add Prettier root format command

Installed Prettier at the workspace root with `.prettierrc.json` and `.prettierignore`. `npm run format` (and `pnpm format`) now formats supported source and docs across the monorepo while skipping build outputs, lockfiles, and local examples.

## 2026-10-18 — Land v0.3.0 `type<T>()` markers

Implemented branded `type<T>()` / `Type<T>` / `Infer` in `@apixa/core`. Operation `body` / `response` accept markers only; inference unwraps them; `{} as T` no longer type-checks. Tests, Next example, README, and `CHANGELOG.md` updated. Follow-ups `crud<>()` and path-param inference remain planned.

## 2026-10-18 — Retarget GitHub owner to a2mby

Living docs, README, `/plan-change`, and `/git-push` now point at `a2mby/apixa` after the account rename from `a2mbyd`. Added [`docs/external-context.md`](./external-context.md) so external agents get the same owner and planning rules before a change brief.

## 2026-10-10 — Start v0.3.0 resource typing

Opened [`versions/v0.3.0/`](../versions/v0.3.0/) as the active coding contract: branded `type<T>()` markers for per-operation `body` / `response`, with `Infer` unwrap and a breaking move away from `{} as T`. Reliability work (abort, retries, middleware) moves to a later roadmap heading. No Core code in this kickoff — contract and pointers only.

## 2026-10-10 — Land v0.2.0 contract and living docs

Froze [`versions/v0.2.0/`](../versions/v0.2.0/) as the active coding contract and marked v0.1.0 completed. Living docs, README, and Cursor rules now describe default-first resource CRUD to match Core already on main. Acceptance criteria for v0.2.0 are checked off.

## 2026-10-10 — Resource client builtins complete in TypeScript

`ResourceClient` now declares required `getAll` / `getByID` / `create` / `update` / `delete` keys so IDEs complete `api.users.…` without `Awaited<ReturnType<…>>`. Empty or missing `operations` still yields the same surface at runtime via `expandOperations`. Next example (local) uses path-only `users` without `ReturnType` gymnastics.

## 2026-10-10 — Core folder-per-concern; untrack examples

Restructured `@apixa/core` internals into folders (`api/`, `operation/`, `request/`, `errors/`, `types/`, `http/`, `transport/`) with short single-purpose modules. Public exports unchanged; only `index.ts` remains at `src/` root. Ignored `examples/**` in git so playgrounds stay local for now.

## 2026-10-10 — Land v0.1.0 Core and frontend playgrounds

Merged `@apixa/core` `defineApi`, the Vitest suite (fake Transport), Next-first multi-framework examples, and macOS/Linux/Windows frontend run scripts onto main. `/plan-change` now requires a Tests section for functional changes so the suite keeps growing. v0.1.0 acceptance criteria are complete.

## 2026-10-09 — Frontend examples (Next-first)

Added framework playgrounds under `examples/` that consume `@apixa/core` against the FastAPI backend: **Next.js** (primary — RSC + client mutations), React+Vite, Vue, vanilla DOM, Angular, and React Native (Expo), plus the existing Node `basic` CLI. Platform scripts under `scripts/{macos,linux,win}/run-frontend-*.{sh,bat}` (shared helper in `scripts/lib/`). Root scripts: `pnpm example:next` (and `:react`, `:vue`, `:vanilla`, `:angular`, `:react-native`).

## 2026-10-09 — v0.1.0 Core: defineApi

Implemented `@apixa/core` against the v0.1.0 contract: `defineApi()` with opt-in resource operations, native `Promise<T>` (unwrapped data), Fetch as the default in-Core transport, and injectable `Transport` for tests. Custom operation definitions override convention defaults; unconfigured methods are not generated. Production `mocks` / auth / logging middleware are not part of the public API.

Example (`examples/basic`) and README show the implemented client. Root Vitest suite under `tests/core/` covers definition, overrides, URL building, success, and HTTP/network errors. `pnpm typecheck` and `pnpm test` pass.

## 2026-10-09 — SETUP THE REPO

Landed the full Apixa workspace on main: living docs, v0.1.0 coding contract, Core and basic example packages, FastAPI backend with platform run/stop/restart scripts, tests placeholder, and Cursor rules/commands/skill for the docs/versions workflow. Core `defineApi` implementation is still ahead under v0.1.0.

## 2026-10-09 — Cursor rules, skill, and commands for structure

Added always-on and path-scoped rules under `.cursor/rules/`, the `apixa-workflow` skill, and commands `/start-version`, `/implement-version`, `/check-structure`. Retargeted `/plan-change` and `/git-push` to `a2mbyd/apixa` and wired them to the docs/versions workflow.

## 2026-10-09 — Docs structure for v0.1.0

Landed the living docs layer (`architecture`, `roadmap`, `conventions`, ADRs) and the frozen coding contract under `versions/v0.1.0/`.

Next: implement Core against `versions/v0.1.0/implementation-plan.md` — `defineApi()`, configurable generated operations, Fetch transport in Core, example + tests.
