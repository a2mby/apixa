# v3.4.0 — Implementation plan

One pull request. Tick a box only with a passing run.

## Ordered steps

1. [x] **The gate.** `scripts/verify-interop.mjs` installs the pinned tools into a temporary directory, builds the corpus (examples, fixtures, round-trip contract, documents exported by the built bin), and runs every clause. `scripts/interop/check.py` compares the YAML loaders.
2. [x] **What the gate found.** Exported YAML is read differently by a YAML 1.1 loader (`yes` becomes `true`); the exporter now quotes those strings (`schema: "yaml-1.1"` when stringifying), with a unit test. Two documented limits are pinned.
3. [x] **CI.** `.github/workflows/interop.yml`, separate from `CI`; every version pinned.
4. [x] **Docs.** G-4 row, interoperability page, roadmap, story, pointers.

## Design boundaries

- The tools are never dependencies of the repository: a temporary virtualenv and a temporary npm project.
- The pins live in two places that are reviewed together: `PINS` in the script and `scripts/interop/requirements.txt`
  (a full freeze, including transitive packages, from Python 3.12). The generator is the latest stable release at the
  time of writing (7.28.0); the Redocly pin is 2.95.0.
- The corpus is found by pattern and the run fails on a count below the minimum, so an empty glob cannot pass.
- A negative control must be rejected _for the intended reason_ (the message names the bad status).
- Expected failures are checks that pass while the gap exists and fail when it closes.

## Non-steps

No reader change, no Core change, no new dependency, no version bump, tag or publish.
