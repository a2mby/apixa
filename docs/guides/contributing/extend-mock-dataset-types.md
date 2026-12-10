# Extend mock dataset types

For application-specific records, use an inline array or a provider in `mock`; the record type
is inferred. No catalog extension or separate package installation is needed:

```ts
import { defineApi } from "apixa";
const api = defineApi({
  baseURL: "/api",
  resources: { pets: { path: "/pets", mock: [{ id: "1", name: "Rex" }] } },
});
const pets = await api.pets.getAll();
```

For built-in named datasets, import `apixa/mocking/register` before the first call. Records load
lazily. `MockDatasetCatalog` owns the built-in entity/id-key mapping; `MockDatasetIds` is a derived
type, not an open registry interface. The former `registerDatasetPreset` pattern is not implemented
by the current API.

For paging, loading and individual dataset imports, see the [Mocking guide](../../../packages/mocking/README.md).

## Add a built-in dataset

Built-in catalog changes belong to an approved milestone.

1. In `packages/core/src/types/mock-datasets.ts`, add the entity and id-key to `MockDatasetCatalog`.
   `MockDatasetIds` is derived from it. Core must not import Mocking.
2. Add Core's lightweight runtime id metadata in `packages/core/src/mock/datasets.ts`.
3. Add the JSON fixture under `datasets/` and its lazy loader in `packages/mocking/src/catalog.ts`.
   Keep records out of initial chunks. A new public dataset subpath also needs the facade, the
   export map, the build entries and [public-api.md](../../public-api.md) to agree.
4. Extend the catalog and integrity tests under `tests/mocking/`, and document the dataset with
   `apixa/mocking` import paths.
5. Run `pnpm verify`. The packed `apixa` must expose the new types and load only the requested
   dataset. Update the export snapshot only for approved exports.
