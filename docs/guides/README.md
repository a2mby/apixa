# Guides

Short, task-oriented how-tos. They are not a second [context](../context.md) or
[architecture](../architecture.md); long examples stay in the package READMEs.

| Folder                                 | Read it when you want to…                                             |
| -------------------------------------- | --------------------------------------------------------------------- |
| [getting-started/](./getting-started/) | Install Apixa, define a first API, or call it from React              |
| [features/](./features/)               | Use schemas, pagination, files, custom operations, middleware, mocks  |
| [migrations/](./migrations/)           | Upgrade from v2, or adopt Apixa in a project that uses another client |
| [contributing/](./contributing/)       | Fix a bug, test a local build, extend mock datasets, or publish       |

Prefer a runnable starting point? Copy a project from [templates/](../../templates/README.md).

## Start here

1. [Install Apixa and choose an entry point](./getting-started/install-apixa.md)
2. [Define your first API](./getting-started/define-your-first-api.md)
3. [Use Apixa in React](./getting-started/use-with-react.md)
4. [Migrate from Apixa v2 to v3](./migrations/v2-to-v3.md) or [adopt Apixa in an existing project](./migrations/adopt-apixa.md)

## Adding a guide

Put it in the topic folder that matches the task and add a row to that folder's README. Code
blocks that import from `apixa` are type-checked by `tests/docs/examples.test.ts`, so show
implemented API only.

The map of the whole `docs/` tree is [docs/README.md](../README.md).
