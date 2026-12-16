# File format: YAML, the data model and canonical JSON

> **Status: unimplemented specification (Apixa v4, M1 Phase 2).** No parser, compiler or CLI implements this document, and `apixa@3.0.0` does not read contracts. The only evidence is the unpublished [Phase 1 spike](../../tests/contract-spike/README.md). Every rule below carries an evidence tag; [traceability.md](./traceability.md) lists the evidence and every place where the spike is stricter or looser than this text. The owner approved decisions O-1 to O-7 and Q-1 to Q-4 on 2026-12-16 and they are written into the rules; an evidence tag says only what the Phase 1 spike does.

This document is part of the normative specification of `.apixa.yaml` profile `1.0.0`. The key words **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT** and **MAY** are used as in [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119) and [RFC 8174](https://www.rfc-editor.org/rfc/rfc8174). The structure of the contract itself is in [specification-v1.md](./specification-v1.md).

Rule tags: `E` enforced by the Phase 1 profile with a diagnostic and a test · `T` pinned by a test, no diagnostic · `P` observed by a Phase 2 probe, not in CI · `D` a definition or decision with no executable check · `F` future: the Phase 1 spike does **not** meet it, because it does not enforce it or because it rejects what the rule accepts ([traceability.md](./traceability.md)).

## 1. Files and names

- **FMT-1** `D` A contract is a standard OpenAPI document in a plain YAML file named `<name>.yaml`; a tool MUST also accept `<name>.yml`. A JSON interchange file with the same data model MAY be named `<name>.json`. The `.apixa` extension is **not** part of the name, and no tool may require it ([ADR 010](../decisions/010-two-way-openapi-contracts.md), decision 7, A6). `<name>` SHOULD start with a lower-case letter and contain only letters, digits and `_`, because generated identifiers derive from it (`APX025`, [specification-v1.md](./specification-v1.md#11-names-and-identifiers)). The three examples keep their `.apixa.yaml` and `.apixa.json` file names until the reader exists; they are ordinary YAML and JSON files under this rule.
- **FMT-2** `D` There is no registered media type. A tool selects the parser from the extension (`.yaml` and `.yml` as YAML 1.2, `.json` as JSON) and MUST NOT sniff the format from the contents. A plain extension does not mark a file as a contract, so a tool MUST be given explicit file paths or a configured folder and MUST NOT treat every `.yaml` file it finds as a contract. How a configured folder selects its files (a list, a glob) is not decided here and belongs to the design of the command-line tool.
- **FMT-3** `D` One file holds exactly one contract. A multi-contract API is several files; composition happens in application code, not in the format ([ADR 009](../decisions/009-universal-api-contracts.md)).

## 2. The loading pipeline

A reader turns bytes into a validated contract in a fixed order. A failure at one stage MUST stop the pipeline: later stages MUST NOT run on data that an earlier stage rejected.

| Stage | Input → output | Failure                                                          | Diagnostic                                                                             |
| ----- | -------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1     | bytes → text   | invalid UTF-8                                                    | none yet (reserved range `APX1xx`, [diagnostics.md](./diagnostics.md#reserved-ranges)) |
| 2     | text → YAML    | a YAML 1.2 syntax error or a restricted YAML feature (section 3) | none yet (`APX1xx`)                                                                    |
| 3     | YAML → data    | a value outside the JSON data model (section 4)                  | `APX002` for non-JSON values, otherwise none yet (`APX1xx`)                            |
| 4     | data → profile | any `APX0xx` error                                               | [diagnostics.md](./diagnostics.md)                                                     |
| 5     | data → bytes   | none (it cannot fail on validated data)                          | [section 5](#5-canonical-json)                                                         |

Stages 1 to 3 are the _loader_; stage 4 is the _profile_ ([specification-v1.md](./specification-v1.md)). A JSON file skips stage 2 and is parsed as JSON.

## 3. YAML rules

- **FMT-4** `P` A contract MUST be a single YAML 1.2 document, using the YAML 1.2 **core schema**. In particular `yes`, `no`, `on`, `off` and `y` are strings, and `2020-01-01` and `2020-01-01T00:00:00Z` are strings (not timestamps). A reader MUST NOT apply YAML 1.1 type resolution. Authors SHOULD still quote values that another YAML version would read differently.
- **FMT-5** `P` A file with more than one document (`---` separators) MUST be rejected.
- **FMT-6** `F` An empty file, or a file whose root is not a mapping, MUST be rejected. (Phase 1 reaches `APX002`, "the contract must be a JSON object", only after the loader has produced `null` or a scalar.)
- **FMT-7** `P` Duplicate mapping keys MUST be rejected, wherever they occur. Duplicates MUST be detected on the key _after_ conversion to a string (see **FMT-11**).
- **FMT-8** `P` Anchors (`&a`) and aliases (`*a`) MUST be rejected.
- **FMT-9** `F` The merge key `<<` MUST be rejected as a mapping key, even without an anchor. YAML 1.2 treats `<<` as an ordinary string, YAML 1.1 treats it as a merge, and a contract must mean one thing in every parser. (Phase 1 accepts `<<: {x: 1}` as a literal key `"<<"`.)
- **FMT-10** `F` Every explicit tag (`!name`, `!!name`) MUST be rejected. (Phase 1 rejects unknown local tags such as `!foo` but accepts the standard tags `!!binary` and `!!set`, which silently become a byte array and an empty object.)
- **FMT-11** `F` Every mapping key MUST be a string scalar. Keys that YAML resolves to an integer, boolean or null, and complex keys, MUST be rejected. Authors MUST quote response status codes and any other digit-only key (`"200":`). (Phase 1 coerces `200:`, `true:` and `~:` to the strings `"200"`, `"true"` and `""`, so `200: a` followed by `"200": b` silently keeps only the second.)
- **FMT-12** `F` A plain scalar that YAML resolves to a number MUST be written in JSON number syntax ([RFC 8259 §6](https://www.rfc-editor.org/rfc/rfc8259#section-6)). Leading zeros (`014`), `0x`/`0o` forms, a leading `+`, a bare `.5` or `5.`, `.inf`, `.nan`, and `_` separators MUST be rejected. (Phase 1 reads `014` as `14`, `0o14` as `12`, `0x1F` as `31`.)
- **FMT-13** `F` Numbers MUST be finite and integers MUST lie within ±(2⁵³−1). (Phase 1 turns `.inf`, `.nan` and `1e400` into `null` and rounds `9007199254740993` to `9007199254740992`, both silently.)
- **FMT-14** `F` Strings MUST be well-formed Unicode: a lone surrogate (an unpaired `\ud800`–`\udfff`) MUST be rejected. (Phase 1 accepts it.)
- **FMT-15** `F` Input MUST be valid UTF-8. A reader MUST decode in a mode that fails on invalid sequences. A leading byte-order mark MAY be present and MUST be discarded; the canonical form never contains one. (Phase 1's `readFileSync(path, "utf8")` replaces invalid bytes with U+FFFD, silently.)
- **FMT-16** `P` Comments are allowed and carry no meaning. A reader MUST discard them.
- **FMT-17** `D` Flow style and block style are equivalent. A JSON document is a valid YAML 1.2 document, so a `.apixa.json` file is also valid input for the YAML loader.
- **FMT-18** `P` YAML syntax errors MUST be reported with a line and column, and MUST NOT be followed by profile validation. (The `yaml` library used by the spike reports both.)
- **FMT-19** `F` A JSON input MUST be rejected when an object has duplicate member names. (`JSON.parse` keeps the last one.)

The Phase 1 loader ([`tools/yaml-to-json.mjs`](../../tests/contract-spike/tools/yaml-to-json.mjs)) uses `yaml` 2.9.1 with `version: "1.2"`, `merge: false`, `uniqueKeys: true`, `strict: true`, `customTags: []`, rejects anchors and aliases, and sets `maxAliasCount: 0`. It is a build-time script, not a parser; the table of vectors below records what it does today.

### Loader conformance vectors

A conforming loader MUST give the result in the _Required_ column. The _Phase 1_ column is what the spike loader does (probe, `yaml` 2.9.1, 2026-12-14); a row where the two differ is an `F` rule.

| Vector | Input                         | Required                       | Phase 1                        |
| ------ | ----------------------------- | ------------------------------ | ------------------------------ |
| LV-1   | `a: 1` then `a: 2`            | reject (FMT-7)                 | rejects (`DUPLICATE_KEY`)      |
| LV-2   | `a: &x 1` / `b: *x`           | reject (FMT-8)                 | rejects                        |
| LV-3   | `c: {<<: {x: 1}}`             | reject (FMT-9)                 | accepts, key `"<<"`            |
| LV-4   | `a: !foo bar`                 | reject (FMT-10)                | rejects (`TAG_RESOLVE_FAILED`) |
| LV-5   | `a: !!binary aGVsbG8=`        | reject (FMT-10)                | accepts, becomes a byte array  |
| LV-6   | `a: !!set {x, y}`             | reject (FMT-10)                | accepts, becomes `{}`          |
| LV-7   | `200: x` then `"200": y`      | reject (FMT-11)                | accepts, keeps `y` only        |
| LV-8   | `~: x`                        | reject (FMT-11)                | accepts, key `""`              |
| LV-9   | `a: 014`                      | reject (FMT-12)                | accepts, `14`                  |
| LV-10  | `a: 0x1F`                     | reject (FMT-12)                | accepts, `31`                  |
| LV-11  | `a: .inf`, `a: 1e400`         | reject (FMT-13)                | accepts, writes `null`         |
| LV-12  | `a: 9007199254740993`         | reject (FMT-13)                | accepts, `9007199254740992`    |
| LV-13  | `a: "\ud800"`                 | reject (FMT-14)                | accepts                        |
| LV-14  | `a: yes`                      | the string `"yes"` (FMT-4)     | the string `"yes"`             |
| LV-15  | `a: 2020-01-01`               | the string (FMT-4)             | the string                     |
| LV-16  | `a: 1` then `---` then `b: 2` | reject (FMT-5)                 | rejects (`MULTIPLE_DOCS`)      |
| LV-17  | empty file; `just a string`   | reject (FMT-6)                 | accepts, `null` / a string     |
| LV-18  | `a:` indented with a tab      | reject                         | rejects (`TAB_AS_INDENT`)      |
| LV-19  | a leading BOM                 | accept, BOM discarded (FMT-15) | accepts, BOM discarded         |
| LV-20  | byte `0xFF` in a string       | reject (FMT-15)                | accepts, writes U+FFFD         |

Authoring hazards the loader cannot fix and authors must avoid: an unquoted `version: 1.0` is the number `1`, so `info.version` is no longer a string (**DOC-6**); an unquoted description containing `: ` is a YAML syntax error (the Phase 2 Store example hit exactly this, and the strict loader caught it).

## 4. The data model

After stage 3 a contract is a _JSON value_: an object, array, string, finite number, boolean or `null`.

- **DAT-1** `E` A contract MUST be plain JSON data. Functions, `undefined`, symbols, big integers, non-finite numbers, class instances and cycles MUST be rejected (`APX002`).
- **DAT-2** `E` The keys `__proto__`, `constructor` and `prototype` MUST be rejected at any depth, including as the _name_ of a schema property and inside the opaque value of a vendor extension (`APX003`). They poison objects when a consumer merges or assigns a contract.
- **DAT-3** `T` The order of members in an object has no meaning. Two contracts that differ only in member order are the same contract and MUST have the same canonical form. The order of array elements **is** significant.
- **DAT-4** `D` `null` is a value, distinct from an absent member. A reader MUST NOT treat the two alike unless the specification of that field says so.
- **DAT-5** `D` A reader MUST NOT apply Unicode normalization to keys or strings. Two strings that differ only in normalization form are different strings.

## 5. Canonical JSON

The _canonical form_ of a contract is the byte sequence produced by [RFC 8785 JSON Canonicalization Scheme (JCS)](https://www.rfc-editor.org/rfc/rfc8785) applied to the data model of section 4. The goal is the one stated in [ADR 009](../decisions/009-universal-api-contracts.md): two machines that process the same valid contract produce byte-identical output.

- **CAN-1** `F` The canonical form MUST be the RFC 8785 serialization, encoded as UTF-8 without a byte-order mark. (The spike's `canonicalStringify` and `yaml-to-json.mjs` implement "key-sorted JSON", which equals JCS except in the case of **CAN-2**.)
- **CAN-2** `F` Object members MUST be sorted by the UTF-16 code units of their keys, computed on the key strings themselves and **not** by relying on the iteration order of a language's native object type. In JavaScript, integer-like keys (`"200"`, `"404"`, `"9"`) are always enumerated first in numeric order, so an implementation that builds a sorted `Object` produces a different order from JCS whenever an object mixes such keys with others.
- **CAN-3** `T` The canonical form has no insignificant whitespace and no trailing newline. A pretty-printed `*.apixa.json` file is an _equivalent interchange form_, **not** the canonical bytes.
- **CAN-4** `T` Numbers MUST be serialized as ECMAScript `Number` to string, as JCS requires (`1.0` and `1` are both `1`; `-0` is `0`; `1e21` is `1e+21`; `1e-7` is `1e-7`).
- **CAN-5** `T` Strings MUST be escaped as JCS requires: `\b \t \n \f \r \" \\`, every other control character below U+0020 as lower-case `\u00xx`, and every other character literally (U+007F and U+2028 are **not** escaped).
- **CAN-6** `T` The canonical form MUST be independent of how the contract was authored: YAML or JSON, key order, quoting style, block or flow style, line endings, comments.
- **CAN-7** `T` The identity of a contract is the SHA-256 digest of its canonical bytes, written as 64 lower-case hexadecimal characters. A tool that records a contract hash MUST hash the canonical form, never the bytes of an authoring file.
- **CAN-8** `D` A reader MUST NOT assign meaning to key order, so it MAY emit generated artifacts in any deterministic order. Generated output SHOULD be deterministic (the Phase 1 generator is: two runs are byte-identical).

### Compatibility with the Phase 1 key-sorted JSON

Probe, 2026-12-14. Phase 1 sorts keys with `Object.keys(v).sort()` and rebuilds an object, so JavaScript enumerates integer-like keys first. For `tests/contract-spike/fixtures/edge.apixa.json`:

| Source                                 | Order of `paths./items/{id}.get.responses`     |
| -------------------------------------- | ---------------------------------------------- |
| The committed fixture (Phase 1 loader) | `"404"`, `"2XX"`                               |
| RFC 8785 (code-unit order)             | `"2XX"`, `"404"` (`"2"` U+0032 < `"4"` U+0034) |

A Python, Go or Rust "sort keys" would therefore **not** reproduce the spike's bytes, and a hash of the spike's canonical text would differ across languages. For `store.apixa.json` and for the three Phase 2 examples the two forms are byte-identical (verified by `tests/contract-spike/spec-conformance.test.ts`).

**Decision O-1 (approved 2026-12-16): the canonical form is RFC 8785 exactly.** The spike's "key-sorted JSON" is replaced by it, and the spike is not yet conforming (**CAN-1**, **CAN-2**, [GAP-14](./traceability.md#gaps-in-the-phase-1-spike)). Consequences ([traceability.md](./traceability.md#approved-decisions)):

1. **Nothing published changes.** The spike is unpublished and `apixa@3.0.0` has no canonical form. No consumer depends on the current bytes.
2. **Committed fixtures stay valid.** They are interchange files; a reader parses them and gets the same data. Only a hash over the old canonical text would change.
3. **Generated modules are unaffected in practice.** The planner already sorts statuses explicitly, paths and operations are iterated in file order, and the only objects with integer-like keys are `responses` and (rarely) schema property names.
4. **The alternative** (keep "JavaScript key-sorted" as the definition) cannot be reproduced by an implementation in another language, which contradicts the language-independence goal. It was rejected.

### Conformance vectors

Canonical SHA-256 of the three Phase 2 examples, computed from the JSON twin of each YAML file (`tests/contract-spike/spec-conformance.test.ts` recomputes them):

| Example                                                 | Canonical bytes | SHA-256                                                            |
| ------------------------------------------------------- | --------------- | ------------------------------------------------------------------ |
| [`minimal.apixa.yaml`](./examples/minimal.apixa.yaml)   | 1375            | `2c9729ea27357547d6c8ec8cdef66283ef002fba816f95abc9e528d5224a6f3b` |
| [`store.apixa.yaml`](./examples/store.apixa.yaml)       | 10492           | `630c56cddfe7f22971b915ec3d2d286172cda4432f9312cfb2b2be4ea0f8accc` |
| [`advanced.apixa.yaml`](./examples/advanced.apixa.yaml) | 16745           | `0d8719f81e067e39becb991d38c873f5f2029dd1608bce2c507e4b5515e9af99` |

Editing an example changes its digest; the test reports the new value to paste here.

## 6. Error reporting

- **ERR-1** `P` A loader error SHOULD name the file, the line and the column of the offending YAML node and the rule that failed.
- **ERR-2** `T` A profile diagnostic has at least a stable `code`, a `severity` (`error` or `warning`), a `path` and a `message` ([diagnostics.md](./diagnostics.md)); a conforming reader adds a `pointer` (**ERR-5**). Tools MUST key behavior on `code` and `pointer`, never on the text of `message` or `path`.
- **ERR-3** `T` The `path` of a profile diagnostic is a **display string** in the Phase 1 form: `$`, then `.key` for object members and `[i]` for array elements, with the key text unescaped (`$.paths./users/{id}.get.parameters[0]`). It is **not** an RFC 6901 JSON Pointer, it is ambiguous for keys that contain `.`, `[` or `]`, and a tool MUST NOT parse it. The `pointer` of **ERR-5** is the locator.
- **ERR-4** `D` A reader SHOULD report every diagnostic it finds, errors before warnings, rather than stopping at the first.
- **ERR-5** `F` Every diagnostic MUST carry a `pointer`: an [RFC 6901](https://www.rfc-editor.org/rfc/rfc6901) JSON Pointer, in its string form (not the URI-fragment form), to the value the diagnostic is about. It addresses the data model of section 4 as loaded, so it is the same whether the contract was written in YAML or JSON. The whole document is `""`. This is decision **O-5** (approved 2026-12-16). Phase 1 diagnostics carry no `pointer` ([GAP-20](./traceability.md#gaps-in-the-phase-1-spike)).
- **ERR-6** `F` A pointer MUST escape `~` as `~0` and `/` as `~1` (escaping `~` first), and MUST write an array index as a decimal integer with no leading zeros. When the diagnostic is about a member that is **absent** (a missing `responses`, a missing `x-apixa.profile`), the pointer addresses the nearest existing ancestor, the object that should have held it. When it is about a key, such as a forbidden `__proto__`, the pointer addresses the member of that key.
- **ERR-7** `F` A **loader** diagnostic (reserved range `APX1xx`) MUST carry the 1-based `line` and `column` of the offending text. It carries a `pointer` only when a node of the data model exists (a duplicate key points at the mapping that holds it); a failure that happens before there is a data model, such as invalid UTF-8 or a YAML syntax error, has none.
- **ERR-8** `D` `pointer` and `path` are two views of one location. A reader MAY omit `path` when it has no display form for the location, but SHOULD keep it so that a person can read a report without decoding pointers.

Vectors for **ERR-5** and **ERR-6**. The first column is the Phase 1 display `path`, the second is the pointer a conforming reader reports. `tests/contract-spike/spec-conformance.test.ts` recomputes every row from the segments of the location with a reference implementation, and resolves each pointer in a document that holds the location.

<!-- pointers:start -->

| Phase 1 `path`                                   | `pointer`                                       |
| ------------------------------------------------ | ----------------------------------------------- |
| `$`                                              | (the empty string)                              |
| `$.openapi`                                      | `/openapi`                                      |
| `$.paths./users/{id}.get.parameters[0]`          | `/paths/~1users~1{id}/get/parameters/0`         |
| `$.paths./v1.0/things.get`                       | `/paths/~1v1.0~1things/get`                     |
| `$.paths./things.get.responses.200`              | `/paths/~1things/get/responses/200`             |
| `$.components.schemas.Item.properties.a~b`       | `/components/schemas/Item/properties/a~0b`      |
| `$.components.schemas.User.properties.__proto__` | `/components/schemas/User/properties/__proto__` |
| `$.x-apixa.profile` (the member is absent)       | `/x-apixa`                                      |

<!-- pointers:end -->
