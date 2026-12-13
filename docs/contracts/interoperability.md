# Interoperability: reading a contract without Apixa

> **Status: unimplemented specification (Apixa v4, M1 Phase 2).** This document explains how tools outside the TypeScript ecosystem, such as a Python or Go client generator, a documentation site, an OpenAPI linter or an AI coding agent, can consume a contract. It builds no MCP server, agent plugin or generator. Rule tags are explained in [file-format.md](./file-format.md); every rule is in [traceability.md](./traceability.md).

## 1. The design rule

An Apixa contract is **a valid OpenAPI 3.1 document**. Everything Apixa-specific lives under one extension key, `x-apixa`, which OpenAPI tooling is free to ignore. A tool that does not know Apixa loses nothing it needs to understand the API.

- **INT-1** `D` Apixa extensions MUST be isolated under `x-apixa`. A contract MUST remain a valid OpenAPI 3.1 document when every `x-apixa` member is removed ([specification-v1.md, OPS-1](./specification-v1.md#15-universal-meaning)).
- **INT-2** `D` JSON Schema in a contract MUST remain standard JSON Schema 2020-12 in the OAS 3.1 dialect: no Apixa-specific schema keyword exists ([schema-reference.md](./schema-reference.md#1-dialect)).
- **INT-3** `E` No JavaScript or TypeScript semantics leak into the contract. Functions, Zod instances, generics, token providers, middleware, retry policy, transports and mocks are rejected wherever they appear (`APX002`, `APX004`).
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

Phase 2 ran three independent consumers on the three examples. **Only these three were run**; no Python or Go _client generator_ was tested.

| Tool                                                             | Input        | Result                                                                                                                        |
| ---------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `openapi-spec-validator` 0.9.0 (Python), official OAS 3.1 schema | each example | valid. Each example **with every `x-apixa` removed** is also valid. A negative control (a response status `nope`) is rejected |
| Redocly CLI 2.9.0 (`lint --extends minimal`)                     | each example | valid (two `security-defined` warnings on Example A, which declares no security; that is intentional)                         |
| `openapi-typescript` 7.13.0 (used by the spike generator)        | each example | accepted; types generated                                                                                                     |

These are build-time checks run once on 2026-12-14 and are **not** part of CI: the repository has none of these tools as a dependency. They show that the examples are standard OpenAPI; they do not show that every OpenAPI tool handles OpenAPI 3.1 well (support for 3.1 varies by tool and version).

## 4. Pitfalls for outside consumers

- **YAML loaders disagree.** Contracts are YAML **1.2** ([file-format.md](./file-format.md#3-yaml-rules)). Python's `PyYAML` implements YAML 1.1, which reads `yes`/`on` as booleans and `014` as the octal `12`; `ruamel.yaml`'s 1.2 mode reads `014` as `14` but still turns `2020-01-01` into a `date` object. A consumer that does not have a strict 1.2 loader SHOULD read the JSON interchange form (`*.apixa.json`), which every language parses identically. The three examples are written to be immune: a Phase 2 probe found PyYAML, `ruamel.yaml` and the committed JSON twin return the **same data** for all three.
- **`format` may be an annotation elsewhere.** Apixa validators **assert** `format` (a malformed `email` is invalid); JSON Schema 2020-12 treats `format` as an annotation by default, so another validator may accept it ([schema-reference.md, SCH-14](./schema-reference.md#4-rules)). Do not use `format` alone as a security decision.
- **Strictness is not universal.** Apixa readers reject unknown keys. A general OpenAPI tool will not. A contract is valid for Apixa only if an Apixa reader accepts it; passing an outside validator is necessary, not sufficient.
- **`x-apixa` may be absent in the wild.** A plain OpenAPI document has none, and Apixa rejects it until resources are added (**OPS-12**). An outside tool that _produces_ contracts must add `x-apixa.profile`, `x-apixa.resources` and `x-apixa.resource` on every operation.
- **Closed response schemas make additive server changes breaking** for clients that validate, which includes every Apixa client ([compatibility.md, section 4](./compatibility.md#4-evolving-the-api)).
- **`envelope` and `pagination` are inert.** An outside tool MAY read them as hints about the wire; it MUST NOT assume that an Apixa client unwraps or paginates because of them (**XA-22**, **XA-27**).

## 5. Authoring for humans and AI agents

Contracts are read by people and by coding agents. These are recommendations (`D`) that the three examples follow; none is checked by the profile.

- **INT-5** `D` Give every operation a **descriptive, stable `operationId`** that says what it does (`listOrders`, `cancelOrder`), never one derived from the path or from a counter. It is the name an agent will call and, in a generated Apixa client, it can become the method name (**NAM-5**).
- **INT-6** `D` Give every operation a `summary` (one line) and a `description` where behavior is not obvious, every parameter a `description`, and every schema and non-obvious property a `description` that states meaning, units and the empty or null case (for example "amount in minor units, never negative").
- **INT-7** `D` Prefer **named, reusable components** (`#/components/schemas/Order`) to inline schemas, and one error shape per class of error. A reference is something an agent can follow; a copy is something it can drift from.
- **INT-8** `D` Group operations with `tags` and describe each tag. Declare `security` explicitly and mark public operations with `security: []`.
- **INT-9** `D` State limits in the schema (`maxLength`, `maxItems`, `minimum`) so a reader knows the bounds; the secure profile requires them for formats and patterns anyway (**SCH-9**).
- **INT-10** `D` Make errors **machine-distinguishable by content** (a `code` or `type` property), because validation is not status-specific (**RSP-14**).
- **INT-11** `D` Keep unsupported things out of the contract rather than carrying them as comments: the profile tells an agent exactly what it may use, and every rejection comes with a code and a fix ([diagnostics.md](./diagnostics.md)).

## 6. Not in scope

MCP servers, agent plugins, language generators other than the Phase 1 TypeScript spike, an OpenAPI importer or exporter, and a published JSON Schema for the profile. See the Phase 3 proposal in the pull request, and [roadmap.md](../roadmap.md), which lists OpenAPI import and export under later work.
