# Interoperability: reading a contract without Apixa

> **Status: specification implemented by the private package `@apixa/contract`, not released (Apixa v4).** This document explains how tools outside the TypeScript ecosystem, such as a Python or Go client generator, a documentation site, an OpenAPI linter or an AI coding agent, can consume a contract. It builds no MCP server, agent plugin or generator. Rule tags are explained in [file-format.md](./file-format.md); every rule is in [traceability.md](./traceability.md). The owner approved decisions O-1 to O-7 and Q-1 to Q-4 on 2026-12-16 and they are written into the rules.

## 1. The design rule

An Apixa contract is **a valid OpenAPI 3.1 document**. Everything Apixa-specific lives under one extension key, `x-apixa`, which OpenAPI tooling is free to ignore. A tool that does not know Apixa loses nothing it needs to understand the API.

- **INT-1** `D` Apixa extensions MUST be isolated under `x-apixa`. A contract MUST remain a valid OpenAPI 3.1 document when every `x-apixa` member is removed ([specification-v1.md, OPS-1](./specification-v1.md#15-universal-meaning)).
- **INT-2** `D` JSON Schema in a contract MUST remain standard JSON Schema 2020-12 in the OAS 3.1 dialect, named by either official identifier or by none: no Apixa-specific schema keyword exists ([schema-reference.md](./schema-reference.md#1-dialect)).
- **INT-3** `E` No JavaScript or TypeScript semantics leak into the contract. Functions, Zod instances, generics, token providers, middleware, retry policy, transports and mocks are rejected wherever they appear (`APX002`, `APX004`).
- **INT-12** `D` An extension that **another tool** adds (`x-` followed by a vendor name: a gateway integration, a linter hint, a documentation tag) is valid in a contract at the locations OpenAPI allows, and Apixa preserves it without reading it ([specification-v1.md, **EXT-1**](./specification-v1.md#25-specification-extensions)). The same tool MUST NOT put anything Apixa should act on there, and MUST NOT use the name `x-apixa` or a name that begins `x-apixa-`.
- **INT-4** `D` The converse does **not** hold: a valid OpenAPI 3.1 document is not necessarily a valid Apixa contract, because the profile is restricted ([compatibility.md, VER-22](./compatibility.md#2-openapi-versions)).

## 2. What an outside tool sees

Take [Example A](./examples/minimal.apixa.yaml). With every `x-apixa` block deleted it is an ordinary OpenAPI description:

| What a consumer wants to know    | Where it is                                                                 | Needs Apixa knowledge? |
| -------------------------------- | --------------------------------------------------------------------------- | ---------------------- |
| The operations                   | `paths.<path>.<method>`, named by `operationId`                             | no                     |
| The URL and method of each       | the path key, the method key, `servers[0].url`                              | no                     |
| The parameters                   | `parameters`, with `in`, `required`, `schema`                               | no                     |
| The request and response bodies  | `requestBody` and `responses.<status>.content.<media>.schema`               | no                     |
| The data types                   | `components.schemas`, JSON Schema 2020-12                                   | no                     |
| The errors                       | the `4XX`, `5XX` and `default` responses                                    | no                     |
| How the API is protected         | `security` and `components.securitySchemes`, scopes included                | no                     |
| What each thing is for           | `summary`, `description` on every operation, parameter, schema and property | no                     |
| Which operations belong together | `tags`                                                                      | no                     |
| Apixa's grouping into resources  | `x-apixa.resources` and `x-apixa.resource`                                  | **yes, and optional**  |

A minimal consumer needs no Apixa code at all (illustrative, not a supported client):

```python
# Reads a contract as plain OpenAPI. It never looks at "x-apixa".
from ruamel.yaml import YAML          # a YAML 1.2 loader; see section 4

doc = YAML(typ="safe").load(open("users.apixa.yaml"))
base = doc["servers"][0]["url"]
for path, item in doc["paths"].items():
    for method in ("get", "put", "post", "delete", "patch", "head", "options"):
        if method in item:
            op = item[method]
            print(op["operationId"], method.upper(), base + path, "-", op.get("summary", ""))
```

## 3. Evidence

Three independent consumers ran on the three examples, first on 2026-12-14 and **again on 2026-12-16** after the approved decisions (the examples did not change). **Only these three were run**; no Python or Go _client generator_ was tested.

| Tool                                                             | Input        | Result (2026-12-16)                                                                                                                                                                  |
| ---------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `openapi-spec-validator` 0.9.0 (Python), official OAS 3.1 schema | each example | valid, as YAML and as the JSON twin. Each example **with every `x-apixa` removed** is also valid. A negative control (a response status `nope`) is rejected: `'nope' was unexpected` |
| Redocly CLI 2.9.0 (`lint --extends minimal`)                     | each example | valid, with and without `x-apixa` (two `security-defined` warnings on Example A, which declares no security; that is intentional). The same negative control fails                   |
| `openapi-typescript` 7.13.0 (used by the spike generator)        | each example | accepted; types generated. The spike generator (Ajv strict mode, esbuild) also produced validators for all three: 2, 15 and 25 validators                                            |
| PyYAML, `ruamel.yaml`, and the committed JSON twin               | each example | the same data. A fresh `yaml-to-json.mjs` run reproduces each committed twin byte for byte after Prettier                                                                            |

The table above is the first, hand-run evidence. Since [v3.4.0](../../versions/v3.4.0/) the same questions run in a separate CI job, [section 3.1](#31-the-gate-in-ci-g-4).

The 2026-12-16 runs were build-time checks, not part of CI: the repository has none of these tools as a dependency. They show that the examples are standard OpenAPI; they do not show that every OpenAPI tool handles OpenAPI 3.1 well (support for 3.1 varies by tool and version). They also do not exercise the constructs that the approved decisions added (vendor extensions, a dialect identifier), which the examples do not use. The one probe that does ([schema-reference.md, **SCH-23**](./schema-reference.md#1-dialect), [specification-v1.md, **EXT-6**](./specification-v1.md#25-specification-extensions)) shows that Ajv rejects both an `x-` keyword and the OAS dialect identifier, while `openapi-typescript` accepts them. Phase 3 makes these checks part of its exit gates ([phase-3-plan.md](./phase-3-plan.md#exit-gates)).

### 3.1 The gate in CI (G-4)

`scripts/verify-interop.mjs` (`pnpm verify:interop`, workflow `Interoperability (G-4)`) installs the tools below into a
temporary directory, builds a corpus and checks it. The corpus is the three examples, the spike fixtures, the
round-trip contract and documents **exported by the built `apixa` bin** from the clients in `scripts/interop/clients/`,
in JSON and YAML. Nothing is a dependency of the repository.

| Tool (pinned)                                                      | What it checks                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `openapi-spec-validator` 0.9.0 (Python 3.12)                       | every document, with and without `x-apixa`; a negative control (`nope` as a response status) is rejected and the message names it                                                                                                                                                   |
| Redocly CLI 2.95.0 (`lint --extends minimal`, `bundle`)            | the same; a bundle keeps a vendor extension at eight locations with its value                                                                                                                                                                                                       |
| PyYAML 6.0.5 (YAML 1.1), `ruamel.yaml` 0.19.1 (YAML 1.2), `yaml` 2 | the same data as the JSON twin, compared without coercion (`True` is not `1`, a date is not a string)                                                                                                                                                                               |
| `openapi-typescript` (the repository's own)                        | a document with vendor extensions and each dialect identifier                                                                                                                                                                                                                       |
| OpenAPI Generator 7.28.0, through Apixa's `external` command       | a Python client, a PHP client and a PHP Laravel server from an exported document and the store example: the code compiles or imports, `php -l` passes, every `operationId` is present                                                                                               |
| OpenAPI Generator 7.28.0, through `apixa generate -b` (v3.7.0)     | an Express and a FastAPI server (both beta) from exported documents and the store example: the beta notice is printed, the tool reads no `x-apixa`, `node --check` and `python -m compileall` pass, every `operationId` is present, and the command's default pin equals the gate's |
| The generated Express and FastAPI servers, running                 | one unchanged Apixa client, with only the steps `apixa generate -b` prints: list, create, read, update, delete and a `404`, and the server refuses three invalid bodies and an invalid query                                                                                        |

What the gate found, and what it does not yet pass:

- **Exported YAML was not safe for a YAML 1.1 loader.** The exporter wrote `yes`, `no`, `on` unquoted, which PyYAML reads
  as booleans. It now quotes the strings that a YAML 1.1 reader would read as another type (`yes`, `no`, `on`, `014`,
  `2020-01-01`, `null`), and a YAML 1.2 reader still gets the JSON data.
- **Extensions and dialects (G-4 clauses 4 and 5), closed in [v3.5.0](../../versions/v3.5.0/).** Every outside tool accepts
  a vendor extension and both dialect identifiers (`jsonSchemaDialect`, and `$schema` with either identifier). Apixa's own
  reader rejected them (GAP-19, GAP-21) and the run pinned that as an expected failure; the reader now accepts an extension
  at the locations of the specification and either identifier in `jsonSchemaDialect` and a root schema's `$schema`, and the
  run enforces it. `generate` sets both aside before Ajv and `openapi-typescript` read the contract, so the generated types
  and validators are identical with and without them, and carries them in the `contractExtensions` and `contractDialects`
  sidecar by JSON Pointer. A wrong dialect, a `$schema` in a subschema, an extension beside a `$ref` and `x-apixa-...`
  are still refused.
- **Limits of the server generators.** OpenAPI Generator 7.28.0 writes a status range (`2XX`, `4XX`) into a PHP identifier
  (`php-laravel`) or a bare Python dictionary key (`python-fastapi`), and the file does not parse. `php-laravel` also repeats
  a class in a return type when two statuses of an operation have the same body. `apixa generate -b` gives these two a
  document without them and says what it changed; the gate checks that the code then compiles. The raw `php-laravel` run on
  ranges stays pinned as an expected failure. The Python and PHP clients read ranges. The FastAPI generator also
  notes that a map of undefined type becomes `typing.Any`; the gate allows that line.
- **Generator warnings.** The generator prints an "OpenAPI 3.1 support is still in beta" notice for every document and, for the Python
  generator, a note about anonymous inline schemas. The gate allows those two lines and fails on any other warning.

## 4. Pitfalls for outside consumers

- **YAML loaders disagree.** Contracts are YAML **1.2** ([file-format.md](./file-format.md#3-yaml-rules)). Python's `PyYAML` implements YAML 1.1, which reads `yes`/`on` as booleans and `014` as the octal `12`; `ruamel.yaml`'s 1.2 mode reads `014` as `14` but still turns `2020-01-01` into a `date` object. A consumer that does not have a strict 1.2 loader SHOULD read the JSON interchange form (`*.apixa.json`), which every language parses identically. The three examples are written to be immune: a Phase 2 probe found PyYAML, `ruamel.yaml` and the committed JSON twin return the **same data** for all three.
- **`format` may be an annotation elsewhere.** Apixa validators **assert** `format` (a malformed `email` is invalid); JSON Schema 2020-12 treats `format` as an annotation by default, so another validator may accept it ([schema-reference.md, SCH-14](./schema-reference.md#4-rules)). Do not use `format` alone as a security decision.
- **Strictness is not universal.** Apixa readers reject unknown keys. A general OpenAPI tool will not. A contract is valid for Apixa only if an Apixa reader accepts it; passing an outside validator is necessary, not sufficient.
- **`x-apixa` may be absent in the wild.** A plain OpenAPI document has none, and Apixa rejects it until resources are added (**OPS-12**): profile 1.0 infers nothing (decision **Q-3**). An outside tool that _produces_ contracts must add `x-apixa.profile`, `x-apixa.resources` and `x-apixa.resource` on every operation.
- **Extensions of other tools are kept, not used.** Apixa preserves an `x-` extension and never reads it, so a gateway or linter keeps working on the same file (**INT-12**). A tool that rewrites a contract MUST keep them.
- **`$schema` may name either official dialect.** Another tool may write the OAS base dialect identifier or the JSON Schema 2020-12 one; Apixa treats them as the same, and rejects every other dialect (**SCH-1**, **SCH-2**).
- **Closed response schemas make additive server changes breaking** for clients that validate, which includes every Apixa client ([compatibility.md, section 4](./compatibility.md#4-evolving-the-api)).
- **`envelope` and `pagination` are inert.** An outside tool MAY read them as hints about the wire; it MUST NOT assume that an Apixa client unwraps or paginates because of them (**XA-22**, **XA-27**).

## 5. Authoring for humans and AI agents

Contracts are read by people and by coding agents. These are recommendations (`D`) that the three examples follow; none is checked by the profile.

- **INT-5** `D` Give every operation a **descriptive, stable `operationId`** that says what it does (`listOrders`, `cancelOrder`), never one derived from the path or from a counter. It is the name an agent will call and, in a generated Apixa client, it can become the method name (**NAM-5**).
- **INT-6** `D` Give every operation a `summary` (one line) and a `description` where behavior is not obvious, every parameter a `description`, and every schema and non-obvious property a `description` that states meaning, units and the empty or null case (for example "amount in minor units, never negative").
- **INT-7** `D` Prefer **named, reusable components** (`#/components/schemas/Order`) to inline schemas, and one error shape per class of error. A reference is something an agent can follow; a copy is something it can drift from.
- **INT-8** `D` Group operations with `tags` and describe each tag. Declare `security` explicitly and mark public operations with `security: []`.
- **INT-9** `D` State limits in the schema (`maxLength`, `maxItems`, `minimum`) so a reader knows the bounds; the secure profile requires them for formats and patterns anyway (**SCH-9**).
- **INT-10** `D` Make errors **machine-distinguishable by content** (a `code` or `type` property), because errors that share a status share a validator (**RSP-14**).
- **INT-11** `D` Keep unsupported things out of the contract rather than carrying them as comments: the profile tells an agent exactly what it may use, and every rejection comes with a code and a fix ([diagnostics.md](./diagnostics.md)).

## 6. Not in scope

MCP servers, agent plugins, language generators written by Apixa other than the TypeScript one, and a published JSON Schema for the profile. See [phase-3-plan.md](./phase-3-plan.md).
