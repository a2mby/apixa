# Documentation

**Website:** [Apixa docs and playground](https://apixa-frontend.abdalrahmanyounes06.workers.dev/)

Everything about Apixa that is not code lives here. Start with the row that matches what you are
trying to do.

| I want to…                          | Read                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| Use Apixa in an app                 | [guides/getting-started/](./guides/getting-started/)                                  |
| Start from a working project        | [templates/](../templates/README.md): vanilla, React, Next.js, Angular                |
| Learn one feature in depth          | [guides/features/](./guides/features/)                                                |
| Upgrade or adopt Apixa              | [guides/migrations/](./guides/migrations/)                                            |
| Know exactly what is exported       | [public-api.md](./public-api.md)                                                      |
| Read the contract format (v4 spec)  | [contracts/](./contracts/README.md): the specification, implemented and not released  |
| Understand how the library is built | [architecture.md](./architecture.md)                                                  |
| Contribute a change                 | [guides/contributing/](./guides/contributing/), [CONTRIBUTING.md](../CONTRIBUTING.md) |

## Layout

```text
docs/
  README.md          this map
  context.md         identity, principles, constraints
  architecture.md    Core shape, request flow, source map
  public-api.md      export contract for every public entry point
  conventions.md     how we build and document
  roadmap.md         phases; later versions stay headings until they start
  story.md           dated project log, newest first
  decisions/         ADRs: Context, Decision, Consequences
  contracts/         specification of the `.apixa.yaml` contract format (implemented by `packages/contract`, not released)
  guides/            short task how-tos, one folder per topic
```

## Living contracts

Tooling, rules, and milestone docs address these files by path. Keep them here.

| File                                 | Role                                                |
| ------------------------------------ | --------------------------------------------------- |
| [context.md](./context.md)           | Identity, principles, constraints                   |
| [architecture.md](./architecture.md) | Core shape, request flow, source map                |
| [public-api.md](./public-api.md)     | Export contract for every public entry point        |
| [conventions.md](./conventions.md)   | How we build and document                           |
| [roadmap.md](./roadmap.md)           | Phases; later versions as headings until they start |
| [story.md](./story.md)               | Dated log, newest first                             |
| [decisions/](./decisions/)           | Architecture decision records                       |

The active coding contract is the milestone folder named in [versions/README.md](../versions/README.md).

## Guides

Task how-tos live under [guides/](./guides/README.md), one folder per topic:
`getting-started/`, `features/`, `migrations/`, and `contributing/`. A new guide goes in its topic
folder and gets a row in that folder's README.
