# Install and choose an entry point

This guide describes the stable v3 release, `apixa@3.0.0`:

```sh
npm install apixa
```

Projects still on v2 can follow [Migrating from Apixa v2 to v3](../migrations/v2-to-v3.md). Core-only projects need no additional dependencies. Use `defineApi` and `defineApis` from `apixa`; a resource with `mock` runs in memory. The complete Core API is at
`apixa/core`. Core and Mocking do not require any framework dependency.

For React 18 or 19 (your app already has `react`; add TanStack Query):

```sh
npm install apixa @tanstack/react-query
```

Use hooks and `ApixaProvider` from `apixa/react`. `apixa/react` requires React and TanStack Query v5
(>=5.90.1) to be installed in your application. Both are optional peers of `apixa`: they are not
bundled, and npm does not install optional peers automatically. Framework subpaths isolate
dependencies so the framework-independent root stays usable on its own. Vue and Angular
integrations are planned only; each future subpath will list its own optional peers here.

Troubleshooting: if `@tanstack/react-query` is missing, `useResourceQuery` and `useResource` lose
their TypeScript inference (their results are typed `ApixaMissingPeer_Install_tanstack_react_query`,
so `.data` is a compile error). Run `npm install @tanstack/react-query`.

For server prefetch, construct a new `QueryClient` per request from `apixa/react/advanced`, then use
`prefetchResourceQuery` and `dehydrate`. Pass that state to `ApixaHydrationBoundary` from
`apixa/react`. See the [React guide](../../../packages/react/README.md) for full examples.

For named Core mocks, import `apixa/mocking/register` once before the first mocked call. This
registers the included loader without eagerly loading records; named records load when first
requested. Inline records and providers need no registration. Import `users` directly from
`apixa/mocking/datasets/users` for one synthetic dataset, or use `loadDataset` from `apixa/mocking`
for a lazy catalog lookup. See the [Mocking guide](../../../packages/mocking/README.md).

Filesystem helpers live only at `apixa/mocking/node` and need Node.js >=22. Pass `{ basePath }`
to `loadDataset` or `listDatasets` to read your own directory of `meta.json` and `data.json` files.
Browser-safe entries contain bundled lazy records and do not import filesystem helpers.

For a small bundle, import `defineApi` from `apixa/lite` and add only the plugins you use (implemented in v3.9.0, not
released). See [A smaller client](../../public-api.md#a-smaller-client-apixalite).

There are no separate scoped packages to install. All public entry points and their types ship
inside the one `apixa` tarball; private workspace names are solely for repository development.
