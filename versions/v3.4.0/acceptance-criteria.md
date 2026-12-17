# v3.4.0 — Acceptance criteria

Only check a criterion when a run or a test is the evidence. Run recorded: local, 2026-12-17, macOS, Python 3.12.13,
Java 25, PHP 8.4.25, Node 24.20.0 (the CI job runs Python 3.12, Java 21, PHP 8.3, Node 24).

## The gate

- [x] `node scripts/verify-interop.mjs` installs pinned tools and passes (158 checks at the first commit, 171 with the recommended-ruleset check) on the corpus: 6 examples, 4 fixtures, the round-trip contract and 6 documents exported by the built bin. (local run)
- [x] G-4, clause 1: `openapi-spec-validator` 0.9.0 and Redocly 2.95.0 accept every document, with and without `x-apixa`. (local run)
- [x] G-4, clause 2: both reject a negative control (`nope` as a response status), and the message names it. (local run)
- [x] G-4, clause 3: PyYAML (YAML 1.1), `ruamel.yaml` (YAML 1.2), Apixa's strict loader and the JSON twin give the same data, with no coercion. (local run; found and fixed the exporter defect below)
- [ ] G-4, clause 4: a vendor extension survives a round trip through another tool **and Apixa's reader accepts it**. Outside tools pass (validator, Redocly lint and bundle, `openapi-typescript`, `ruamel.yaml`); Apixa's reader rejects it with `APX004` (GAP-19). Pinned as an expected failure.
- [ ] G-4, clause 5: both dialect identifiers are accepted by the tools that must read them. Outside tools pass; Apixa's reader rejects `jsonSchemaDialect` and the OAS identifier in `$schema` (GAP-21). Pinned as an expected failure.
- [x] Q-12: the Python client, the PHP client and the PHP Laravel server generated from an exported document and from the store example compile, import and pass `php -l`, and every `operationId` is present. (local run)
- [x] Known limit, pinned: `php-laravel` 7.28.0 writes a status range (`2XX`) into PHP that does not parse. (expected failure in the run)
- [x] The CI job `interop` (`Interoperability (G-4)`) is green on the pull request, on the CI runner (Python 3.12, Java 21, PHP 8.3, Node 24). (pull request #197, first run on commit efa1075)

## Exporter

- [x] With a full overlay (title, version, licence, contact, security scheme, a summary per operation) an export passes Redocly's default ruleset with no error and no warning, as JSON and YAML; the same client with no overlay fails it on `operation-summary` and `security-defined`. (`scripts/verify-interop.mjs`, section 2b; unit test in `tests/contract/export.test.ts`)

- [x] YAML output quotes strings that YAML 1.1 reads as another type, and a YAML 1.2 reader still gets the JSON data. (`tests/contract/export-cli.test.ts`)

## Constraints

- [x] No new dependency, no change to the lockfile, no change to `pnpm verify`. (`package.json` gains only the `verify:interop` script)
- [x] No Core change, no reader change, no version bump, tag or publish.

## Docs

- [x] The G-4 row of the Phase 3 plan and the interoperability page say what is run, with which versions, and what is not met.
- [x] Roadmap, story and the version pointers.

## Sign-off

- [ ] Owner decision on closing GAP-19 and GAP-21 (the reader), so that clauses 4 and 5 can be ticked.
- [ ] G-5 (Core security prerequisites), D3, Q-8, Q-9, Q-10: still proposed.
