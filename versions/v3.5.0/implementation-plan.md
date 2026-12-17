# v3.5.0 — Implementation plan

One pull request. Tick a box only with a passing test or run.

## Ordered steps

1. [x] **Reader.** `inspectStructure` (replaces `checkStructure`, which stays as a wrapper) with the extension locations, the reserved names, extension values scanned for execution words, and the dialect uses; `validateProfile` reports `APX080` for a wrong identifier or a subschema `$schema`, then reads the view.
2. [x] **Generator.** `splitContract` in `reader/extensions.ts`; `planContract` and `generateClient` read the view; `contractExtensions` and `contractDialects` in the api module, only when non-empty; the two names are reserved identifiers.
3. [x] **Tests and gate.** `tests/contract/extensions.test.ts`; `scripts/verify-interop.mjs` enforces what it used to pin and generates from decorated contracts.
4. [x] **Docs.** G-4 row, interoperability, public API, traceability note, roadmap, story, pointers.

## Design boundaries

- One walker decides where an extension may be (`inspectStructure`); the split deletes exactly what it recorded, so the
  reader and the generator cannot disagree about a location.
- An extension is accepted only where the specification's table says so; a map whose keys the author chooses (component
  schemas, `properties`, `content`, `x-apixa.resources`) keeps `x-` names as names.
- `$schema` is accepted at a root Schema Object (a component schema, or the schema of a parameter, a header or a media
  type) and nowhere deeper. The default dialect is the OAS base dialect and the two identifiers mean the same.
- The validators and types of a contract with and without extensions are byte-identical (tested file by file).

## Non-steps

No change to Core, the spike, the exporter's output or any public export of `apixa`; no version bump, tag or publish.
