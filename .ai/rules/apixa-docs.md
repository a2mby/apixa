---
description: Rules when editing docs/ or versions/ in Apixa
globs: docs/**/*,versions/**/*
alwaysApply: false
---

# Docs and versions

## Living docs (`docs/`)

The task-first map is `docs/README.md`. This rule mirrors that map. Do not keep a second outline in a workflow skill.

| File                 | Role                                                                             |
| -------------------- | -------------------------------------------------------------------------------- |
| `README.md`          | Task-first map of this tree                                                      |
| `context.md`         | Identity, principles, constraints                                                |
| `architecture.md`    | Core shape, request flow, source map                                             |
| `public-api.md`      | Export contract for every public entry point                                     |
| `conventions.md`     | How we build and document                                                        |
| `roadmap.md`         | Phases; later versions as headings only                                          |
| `story.md`           | Dated log, newest first                                                          |
| `decisions/NNN-*.md` | ADRs (Context / Decision / Consequences)                                         |
| `contracts/`         | The `.apixa.yaml` format specification (unimplemented until its milestone ships) |
| `guides/`            | Short how-tos, one folder per topic                                              |

Do not move living context to the repo root. Do not copy `public-api.md` into a guide; link to it.

Agent workflows live in `.agents/skills/` (`create-issues`, `ship-changes`, `publish-library`, `frontend-engineering`), not under `docs/guides/`. Documentation ownership stays in this rule and `docs/README.md`.

### Guides (`docs/guides/`)

- Task-oriented only — not a second `context.md` or architecture dump.
- One audience, grouped by topic: `getting-started/`, `features/`, `migrations/`, and `contributing/`. Agent workflows live in `.agents/skills/`, not in `docs/guides/`.
- Keep the indexes updated when you add a guide: the topic README, and `guides/README.md` when a topic is added.
- Do not commit temporary handoffs, paste-in agent prompts, or point-in-time audits under `docs/`. Record decisions as ADRs and history in `story.md`.
- Prefer linking to package READMEs / source for long code samples instead of duplicating them.

### Historical paths

`docs/story.md` keeps the links inside each entry as they were written. The changelog and frozen milestone folders do the same, except a factual correction when a statement is wrong. Do not rewrite old story entries or old milestone folders to chase paths that have moved. The active milestone folder may receive that kind of factual link fix.

## Version folders (`versions/vX.Y.Z/`)

Required files — all four, filled (no empty stubs):

1. `context.md` — frozen subset for that release
2. `scope.md` — explicit in / out
3. `implementation-plan.md` — ordered smallest path
4. `acceptance-criteria.md` — checklist that gates “done”

Also keep `versions/README.md` pointing at the **active** version.

## Honesty

- Planned ≠ implemented.
- Do not invent future version folders “for later.”
- Roadmap bullets are enough until the milestone starts.
