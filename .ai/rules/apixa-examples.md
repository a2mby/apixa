---
description: Rules for starter templates, internal browser fixtures, and ignored manual-testing apps
globs: templates/**/*,tests/fixtures/**/*
alwaysApply: true
---

# Templates, internal fixtures, and manual testing

Starter templates live under **`templates/`**: `vanilla/`, `react/`, `nextjs/`, `angular/`, and
`templates/README.md`. Each is a standalone project that installs the published `apixa` from npm;
none is part of the pnpm workspace, build, or test run.
Internal browser/SSR verification uses **`tests/fixtures/browser-next`** (driven by
`pnpm verify:browser`). Local manual-testing apps and experiments belong under **`manual-testing/`**
(gitignored).

## Templates

- Show **implemented, published** API only. Planned subpaths (`apixa/vue`, `apixa/angular`) do not
  appear until they ship; the Angular template uses Core through a service.
- Keep each template to one mocked resource and one screen. Feature depth belongs in `docs/guides/`.
- Add a new template only when the user asks for that framework.
- After a public API change, install and build every template against the new release.
- Never commit `node_modules/`, build output, or lockfiles inside `templates/`.

## Keep separated

- Never restore `examples/` or add playgrounds under `templates/`.
- Never commit files under `manual-testing/` (it is gitignored).
- Keep internal verification fixtures aligned with **implemented** Apixa APIs only.
