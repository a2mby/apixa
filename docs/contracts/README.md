# Apixa contracts: the `.apixa.yaml` format

> **Status: unimplemented specification (Apixa v4, M1 Phase 2).** This folder defines a format. No parser, compiler, generator or CLI implements it, `apixa@3.0.0` does not read contracts, and no v4 version folder exists. The only evidence is the unpublished [Phase 1 spike](../../tests/contract-spike/README.md) (the proof that the architecture works) and the Phase 2 probes recorded in [traceability.md](./traceability.md). Examples show **format** only; nothing here is a published API. The owner approved decisions O-1 to O-7 and Q-1 to Q-4 on 2026-12-16 ([traceability.md](./traceability.md#approved-decisions)); an evidence tag says only what the spike does, never whether a rule is approved.

> **Direction changed by [ADR 010](../decisions/010-two-way-openapi-contracts.md) (2026-12-16).** The contract work is now two-way: `defineApi()` exports OpenAPI first, and a contract imports as a typed client. A contract is a standard OpenAPI document in a plain `.yaml` file (`.yml` accepted); the `.apixa.yaml` name in this folder's titles and example file names is historical (FMT-1, FMT-2). RSP-9 to RSP-12 are replaced by the per-status error rules (the generator still emits the old union, GAP-23); SCH-20 and `APX081` are superseded and their replacement rules are pending the request and response views design. The rest of this specification is unchanged and remains the reference for the profile.

> **Implementation started in [v3.2.0](../../versions/v3.2.0/).** The private, unpublished package `packages/contract` (`@apixa/contract`) implements a strict loader (WP-1), the RFC 8785 canonical form (WP-2), pointers on every diagnostic (WP-3), the profile reader (WP-4, ported from the spike), a planner and generator with the per-status error map (WP-5), a `defineApi()` to OpenAPI exporter and an internal command layer, with a round-trip test. It has no public name and no release; its public doors are the commands of the `apixa` bin, `apixa export` ([v3.3.0](../../versions/v3.3.0/)) and `apixa validate` and `apixa generate` ([v3.7.0](../../versions/v3.7.0/), with `-b laravel|express|fastapi`), described in [public-api.md](../public-api.md#command-line). `apixa@3.0.0` still does not read contracts. The Phase 1 spike is evidence and is not changed, so every `GAP-n` pin below still describes the spike; GAP-14, GAP-16, GAP-20 and GAP-23 are closed in the package, and the rule tags move from `F` to `E` only when the package enforces the rule with a catalogued diagnostic. The other gaps are open.

An Apixa contract describes an HTTP API in a language-independent file. It is a **restricted OpenAPI 3.1 document**: JSON Schema 2020-12 schemas, standard OpenAPI structure, and one optional-for-others extension, `x-apixa`, that adds resource-oriented hints. It describes the API. It never describes how an application executes requests: no retry, timeout, middleware, transport, mock, token provider, function, Zod instance or TypeScript generic ever appears in a contract.

```yaml
openapi: 3.1.0
info: { title: Minimal Users API, version: 1.0.0 }
servers: [{ url: "https://api.example.test" }]
paths:
  /users/{id}:
    parameters:
      - { name: id, in: path, required: true, schema: { type: integer } }
    get:
      operationId: getUser
      responses:
        "200":
          description: The user.
          content:
            application/json:
              schema: { $ref: "#/components/schemas/User" }
      x-apixa: { resource: users, builtin: getById } # ignored by every other tool
components:
  schemas:
    User:
      type: object
      required: [id, name]
      properties: { id: { type: integer }, name: { type: string, maxLength: 200 } }
x-apixa:
  profile: "1.0.0"
  resources: { users: { path: /users, idKey: id } }
```

## The documents

| Read this                                    | For                                                                                                                                       |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| [specification-v1.md](./specification-v1.md) | The normative structure: document, operations, parameters, bodies, responses, components, security, `x-apixa`                             |
| [file-format.md](./file-format.md)           | Strict YAML 1.2, the data model, **canonical JSON** (RFC 8785) and its hashes                                                             |
| [schema-reference.md](./schema-reference.md) | The JSON Schema dialect and vocabulary, formats, ReDoS and cost limits, validation behavior                                               |
| [compatibility.md](./compatibility.md)       | The three versions, profile MAJOR/MINOR/PATCH, OpenAPI 3.2, evolving an API                                                               |
| [diagnostics.md](./diagnostics.md)           | Every `APX` code: what is rejected, why, where, how to fix it                                                                             |
| [feature-matrix.md](./feature-matrix.md)     | Supported, metadata, documentation only, rejected, future                                                                                 |
| [traceability.md](./traceability.md)         | Every rule traced to an implementation, a test, a probe or a future requirement; the gaps in the spike; the decisions that need the owner |
| [interoperability.md](./interoperability.md) | Reading a contract with tools that do not know Apixa; authoring for AI agents                                                             |
| [phase-3-plan.md](./phase-3-plan.md)         | The plan for the implementation phase, its exit gates and the tracked Core prerequisites (not started)                                    |
| [examples/](./examples/)                     | Three valid contracts, each with a JSON twin                                                                                              |

## Decisions this specification builds on

Approved in [ADR 009](../decisions/009-universal-api-contracts.md); they are not reopened here. The decisions made after the Phase 2 specification was first written (2026-12-16) are marked.

| Concern                  | Decision                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Extension                | `.apixa.yaml`                                                                                                |
| Foundation               | restricted OpenAPI 3.1.x                                                                                     |
| Schema vocabulary        | JSON Schema 2020-12                                                                                          |
| YAML                     | strict YAML 1.2                                                                                              |
| Canonical representation | RFC 8785 JSON Canonicalization Scheme exactly (O-1, see [file-format.md](./file-format.md#5-canonical-json)) |
| Apixa metadata           | `x-apixa`                                                                                                    |
| Versions                 | `openapi`, `info.version`, `x-apixa.profile` (semantic, initially `1.0.0`, **required**: O-2)                |
| Envelope and pagination  | inert metadata throughout 1.x: preserved, warned about, never executed (O-3)                                 |
| Diagnostics              | `APX0xx` reader, `APX1xx` loader, `APX2xx` generator reserved (O-4); an RFC 6901 pointer on every one (O-5)  |
| Vendor extensions        | accepted and preserved as opaque metadata; `x-apixa` is closed (Q-1)                                         |
| Names                    | the contract keeps its names; TypeScript identifiers come from deterministic mangling (Q-2)                  |
| Resources                | explicit `x-apixa.resource` only; no inference in 1.0 (Q-3)                                                  |
| Schema dialects          | the OAS 3.1 base dialect and JSON Schema 2020-12, as aliases, and no other (Q-4)                             |
| Client generation        | TypeScript code generation                                                                                   |
| Runtime validation       | JSON Schema validators behind Standard Schema V1                                                             |
| Execution                | existing Apixa Core; `defineApi()` is preserved                                                              |

## How to read a rule

Every normative rule has an identifier (`PAR-15`) and an evidence tag:

| Tag | Meaning                                                                                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `E` | **Enforced**: the Phase 1 profile reports it with an `APX` code, and a test pins that                                                                                           |
| `T` | **Tested**: a test pins the behavior; there is no diagnostic                                                                                                                    |
| `P` | **Probed**: observed once on 2026-12-14 with the spike tools; not in CI (it needs `yaml`, Ajv or `openapi-typescript`, which the repository does not depend on)                 |
| `D` | **Definition or decision**: nothing to execute                                                                                                                                  |
| `F` | **Future**: the spike does **not** meet it: it does not enforce it, or it rejects what the rule accepts. The specification states the rule; a later implementation must meet it |

The rule text is in the specification; the one-line summary, tag and evidence of every rule are in [traceability.md](./traceability.md). A test fails if the two disagree.

## The examples

| Example                                                    | Shows                                                                                                                                                                                                                                           | Operations |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [A: `minimal.apixa.yaml`](./examples/minimal.apixa.yaml)   | One resource, a list and a get-by-id, one schema, a path parameter                                                                                                                                                                              | 2          |
| [B: `store.apixa.yaml`](./examples/store.apixa.yaml)       | Three resources, CRUD builtins, a custom operation, query parameters, bodies, error schemas, bearer authentication, public operations, reusable components, a recursive schema                                                                  | 10         |
| [C: `advanced.apixa.yaml`](./examples/advanced.apixa.yaml) | Several resources, shared and nested schemas, optional and nullable fields, a query array, OAuth2 scopes, an API key and OpenID Connect, an error union, a deprecated operation, ranges, an optional body, `allOf` with `unevaluatedProperties` | 10         |

All three are valid under the profile and were checked, in Phase 2, by:

- **CI** (`tests/contract-spike/spec-conformance.test.ts`): `validateProfile` in secure mode reports **no diagnostic at all** (no error, no warning), `planContract` accepts them, and their canonical digests match [file-format.md](./file-format.md#conformance-vectors).
- **One-off, with the spike's real generator**: Ajv strict mode and the `json-schema-secure` meta-schema accept the schemas, `openapi-typescript` generates types, and the generated `defineApi()` modules **typecheck against Core**, with a negative control that proves the check fails on a wrong name.
- **One-off, with tools that do not know Apixa**: see [interoperability.md](./interoperability.md#3-evidence). Re-run on 2026-12-16, after the approved decisions, with the same result.

The examples **do not use** the constructs that the approved decisions added and the spike rejects (vendor extensions, a dialect identifier, a name that needs mangling), because CI requires them to be clean under the Phase 1 reader. They already satisfy every other decision (each declares `x-apixa.profile`, none uses `envelope` or `pagination`, every operation names its resource). Phase 3 adds acceptance fixtures for the new constructs ([phase-3-plan.md](./phase-3-plan.md)).

Each YAML file has a JSON twin (`*.apixa.json`), produced by the spike's `yaml-to-json.mjs` as the spike does for its own fixtures; the twin is what CI reads, because the repository has no YAML parser. Regenerate after editing a YAML file:

```bash
TOOLS="$(mktemp -d)" && cp tests/contract-spike/tools/{yaml-to-json.mjs,package.json} "$TOOLS" && (cd "$TOOLS" && npm install --no-package-lock)
for name in minimal store advanced; do
  node "$TOOLS/yaml-to-json.mjs" docs/contracts/examples/$name.apixa.yaml docs/contracts/examples/$name.apixa.json
done
npx prettier --write docs/contracts
```

The twin is pretty-printed interchange JSON, **not** the canonical bytes ([file-format.md, CAN-3](./file-format.md#5-canonical-json)). A drift guard in the test compares each YAML file's `operationId`s and `$ref`s with its twin, but only a regeneration proves they are identical.

## Machine-readable validation

**Decision O-6 (approved 2026-12-16): no machine-readable schema of the profile is published by this specification; the question is deferred to Phase 3** ([phase-3-plan.md](./phase-3-plan.md)). Phase 2 investigated it. A schema is practical for the _structural_ part only, and a document that passes it would be mistaken for a valid contract.

Of the 44 diagnostics, judged from the Phase 1 source ([diagnostics.md](./diagnostics.md)):

| Layer                                                                                                                                                            | Codes | Expressible as JSON Schema? |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | --------------------------- |
| **S** structural: key sets, enums, patterns, conditionals                                                                                                        | 25    | yes                         |
| **X** semantic: reference resolution, uniqueness, cross-field rules (path variables against parameters, success shapes against each other, scopes against flows) | 15    | **no**                      |
| **C** computational: the ReDoS heuristic, the data model                                                                                                         | 2     | **no**                      |
| **G** generation: Core's builtin table, the planner's name collisions                                                                                            | 2     | **no**                      |

So about 57% of the rules could be a schema and 43% could not, and the second group contains the rules that matter most for a correct client. A published schema would be **useful** to editors (autocompletion of `x-apixa`) and to external tools, and **misleading** as a validator. Also, nothing in the repository can run one in CI without adding Ajv as a dependency, so it could not be kept honest. If Phase 3 produces one, it MUST be a **structural** schema generated from the same rule table as the reader, named and documented as structural-only, never as the definition of a valid contract. Validating a document against the official OpenAPI 3.1 schema is a separate, existing option (the Python validator of [interoperability.md](./interoperability.md#3-evidence) does it).

## What this is not

Not a parser, compiler, generator, CLI, runtime validator, MCP server or agent plugin; not a Core change; not a claim of full OpenAPI compatibility; not a published API. See [ADR 009](../decisions/009-universal-api-contracts.md) for the architecture and its open questions (Q-5 to Q-12 are still open).
