# v3.2.0 — Implementation plan

Each step is committed and pushed on its own inside the single pull request, in this order. Tick a box only
with a passing test or a recorded run.

## Ordered steps

1. [x] **Package.** `packages/contract`, architecture rules, aliases, typecheck and build wiring, optional peers.
2. [x] **Loader, canonical form, diagnostics** (WP-1 to WP-3): JSON and YAML text to data with pointers, RFC 8785 and the digest. (Reader diagnostics get their pointers in step 3.)
3. [x] **Profile reader** (WP-4): the specification's profile with pointer-carrying diagnostics. (Ported from the spike with its 258 regression cases; the gaps it does not close are listed in the pull request and stay `F`.)
4. [x] **Planner and generator** (WP-5): the per-status error map (RSP-9 to RSP-12), validators, types, the emitted module, with the output committed and type-checked. (Name mangling NAM-4/6/7 is not done: the reader still rejects names that are not identifiers.)
5. [x] **Exporter**: `describeApi` to OpenAPI 3.1 with an overlay and diagnostics. (`readOnly` / `writeOnly` is refused with APX305; strategy builtins are described through `getAll` and `getById`.)
6. [x] **Internal command layer**: `validate`, `export`, `generate`, external generator wrapper (fake executor; the third-party tools themselves are not run).
7. [x] **Round trip**: export, import, `tsc` and runtime checks as one gating test. (`tests/contract/roundtrip*`; a status that is `false` next to a wider entry cannot be expressed and is refused, APX312.)
8. [x] **Docs and specification**: banners, architecture, diagnostics catalog and the conformance pins. (Rules stay `F` and the spike pins stay: moving them waits for reader parity, see the acceptance criteria.)

## Design boundaries

- The package imports Core; Core never imports it. `yaml`, `ajv`, `esbuild`, `openapi-typescript` and
  TypeScript are optional peers, loaded only on the code paths that need them.
- The decisions about what a contract means live in pure modules (reader, planner, exporter) that run without
  any of those tools. I/O and tool wrappers are thin.
- The exporter takes everything Core does not know (success status, descriptions, security) from an explicit
  overlay. No overlay means no such metadata; it never guesses.
- `readOnly` / `writeOnly`, multipart, 3.2 and header parameters are refused with a diagnostic.

## Non-steps

No `apixa` export, subpath or `bin`; no Core change; no release; no new package other than
`@apixa/contract`; no template change.
