# Templates

Small, runnable starter projects for `apixa@3`. Each one defines a single `todos` resource with
in-memory `mock` records, so it runs with no backend. Swap `baseURL` and remove `mock` to call a
real API.

| Template               | Stack                               | Apixa entry points                             |
| ---------------------- | ----------------------------------- | ---------------------------------------------- |
| [vanilla/](./vanilla/) | Vite + TypeScript, no UI framework  | `apixa`                                        |
| [react/](./react/)     | React 19 + Vite + TanStack Query    | `apixa`, `apixa/react`                         |
| [nextjs/](./nextjs/)   | Next.js App Router, server prefetch | `apixa`, `apixa/react`, `apixa/react/advanced` |
| [angular/](./angular/) | Angular, standalone + signals       | `apixa` (no `apixa/angular` subpath yet)       |

## Use one

Copy a folder out of the repository, then install and run it:

```sh
npx degit a2mby/apixa/templates/react my-app
cd my-app
npm install
npm run dev        # Angular: npm start
```

Each template is a standalone project. It installs `apixa` from npm and is not part of this
repository's pnpm workspace, build, or test run.

## Rules for maintainers

- Templates use **implemented, published** API only. Planned subpaths (`apixa/vue`,
  `apixa/angular`) do not appear until they ship.
- Keep them minimal: one resource, one screen. Feature depth belongs in
  [docs/guides/](../docs/guides/README.md) and the package READMEs.
- After a public API change, install and build every template against the new release.
- Do not commit `node_modules/`, build output, or lockfiles.
- Internal browser/SSR verification stays in `tests/fixtures/browser-next`, not here.
