# v3.3.0 — Scope

## In scope

| Area               | Work                                                                                                                                                                                          | Plan step |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| The `apixa` bin    | `"bin": { "apixa": "./dist/cli.js" }` on the published package, one more entry of the existing tsup build (shared chunks), executable with a shebang.                                         | 1         |
| `apixa export`     | Flags `-o`/`--out` (a path, or `-` for stdout), `--format json\|yaml`, `--export <name>`, `--overlay <file>`, `--accept-wire-hazards`, `-h`. Default output `openapi.json` next to the input. | 2         |
| TypeScript loading | Node's native type stripping, feature-detected at run time, with messages for an old Node, extensionless relative imports and syntax that needs a transform.                                  | 2         |
| Optional peer      | `yaml` as an optional peer of `apixa`, loaded only for YAML output or a YAML overlay, with a clear message when missing.                                                                      | 2         |
| Gates              | A packed-consumer check that installs the tarball, runs the real bin on a real `api.ts` and proves one Core copy; the architecture rules for the facade and the bin.                          | 3         |
| Documentation      | The public API page, architecture, the roadmap and story, the version pointers.                                                                                                               | 4         |

## Out of scope

| Area                                                           | Reason                                                                                                          |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `validate`, `generate`, `external` as public commands          | D3 is still proposed; generated files import the private `@apixa/core`, which a consumer of `apixa` cannot use. |
| A public programmatic export (`exportOpenApi` from `apixa`)    | Only the command is approved here; names for a library API are a later decision (B1).                           |
| A TypeScript loader dependency (`jiti`, `tsx`) or path aliases | The owner chose Node's own type stripping; its limits are documented, not worked around.                        |
| `defineApis()` collections and several clients per file        | One client per run; a collection is reported as not a client.                                                   |
| `readOnly` / `writeOnly`, multipart, pagination, function ops  | Unchanged from v3.2.0: the exporter refuses them with a diagnostic.                                             |
| G-4 interoperability, G-5 Core security prerequisites          | Not met; recorded as unchecked gates, not claimed.                                                              |
| Publishing, tagging, a version bump, the release candidate     | Release is the owner's act.                                                                                     |
| Core changes                                                   | None.                                                                                                           |
