# Apixa versioning and release policy

## Choose a version

Apixa's official releases use numeric `MAJOR.MINOR.PATCH` with no leading zeros,
prerelease suffixes, or build metadata. Classify the release by its highest-impact
change relative to the applicable published stable version.

| Component | When to increment                                                                                                                                          | Example           |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| MAJOR     | Breaking changes to the public API or compatibility contract. Reset MINOR and PATCH to zero.                                                               | `3.4.2` → `4.0.0` |
| MINOR     | Any new backward-compatible public functionality, regardless of size. Group related features into a single release where appropriate. Reset PATCH to zero. | `3.4.2` → `3.5.0` |
| PATCH     | Backward-compatible fixes, including security and emergency fixes, performance improvements, and internal improvements that affect the package.            | `3.4.2` → `3.4.3` |

A MINOR number may be skipped to reserve a feature slot. Record the reason in the
release PR. After a higher MINOR ships in that MAJOR, leave skipped slots unused and
take the next available higher MINOR. There is no project-imposed cap on MINOR numbers.

Keep published versions immutable and never reuse a published number. Changes that do
not affect the published package need no version bump unless an existing workflow
explicitly requires one.

## Release an emergency fix

Base the fix on the stable release line being repaired and keep it free of pending
features and breaking changes. Increment PATCH from the highest published PATCH on that
line and run the same release checks and approval as any other release. Carry the fix
forward to ongoing development as needed. A fix that breaks the public compatibility
contract requires a MAJOR release. If an older line needs maintenance after a newer
stable line ships, agree on how users will receive the fix before publishing so
`latest` does not move backward.

## Publish a stable release

Only the root package `apixa` is public. The implementation workspaces are private.
Prepare an explicit, approved version in a release PR, keep the coordinated workspace
manifests in step, and record the release and its user-facing changes in
[`CHANGELOG.md`](../../../CHANGELOG.md).

1. Use the clean, merged release commit. Require its Node.js 22 and 24 CI jobs to pass.
   From that checkout, run `pnpm install --frozen-lockfile && pnpm verify`.
   This checks source boundaries, the built graph and declaration closure, public API snapshots,
   unit/security tests, single-tarball consumers, React 18/19, TypeScript compatibility, Vite,
   Next Server Components, real Chromium hydration, workerd and Vercel Edge Runtime.
2. Run `pnpm verify:publish`. This checks the numeric release format, reads the npm account and `apixa` permission, checks version
   availability, packs only root and runs `npm publish <tarball> --dry-run --tag latest --access public`.
   It never publishes and does not need an OTP for the dry-run.
3. After release authorization, pack the root package from the same verified commit, inspect
   the tarball manifest, and publish that tarball. Supply an OTP if npm requires one:

   ```sh
   release_dir=$(mktemp -d)
   pnpm pack --pack-destination "$release_dir"
   tarball="$release_dir/apixa-$(node -p "require('./package.json').version").tgz"
   tar -xOzf "$tarball" package/package.json
   npm publish "$tarball" --tag latest --access public
   ```

   Use npm's secure credential flow. The root manifest defaults to public access
   and the `latest` tag.

4. Confirm the new version and `latest` with `npm view apixa dist-tags --json`.
5. Smoke-test `npm install apixa@latest` in an empty project. For React, add
   `react @tanstack/react-query`.
6. Record the release revision. Publishing a packed tarball does not write `gitHead` into the
   registry manifest, so the registry alone cannot tell consumers which commit was released.
   After authorization, create an annotated tag `vX.Y.Z` on the exact verified commit, push it,
   and publish a GitHub release for it. Documentation that is generated for a release, such as
   the developer portal's Stable channel, pins this commit.

## Existing transition artifacts

Existing prereleases and npm dist-tags are historical transition artifacts. Keep them
as published. Future official releases go to `latest` after explicit approval, using a
fresh numeric version. Until then, check `npm view apixa dist-tags --json` for current
registry state and pin the desired stable version explicitly if needed.

For testing a build in a consumer app, use [local package testing](./test-a-local-package.md).
