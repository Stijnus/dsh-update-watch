# Releasing

Releases are tag-driven: pushing a `v*` tag runs `.github/workflows/release.yml`,
which checks the tag against `package.json`, runs the tests, publishes to npm with
a provenance attestation, then creates the GitHub Release with the published npm
tarball and its checksum. A manual workflow run is a dry run only.

## One-time setup: npm trusted publishing

**Status:** configured and validated by the `0.4.1` release (GitHub Actions,
workflow `release.yml`, direct `npm publish`, no environment). The tag workflow
published `dsh-update-watch@0.4.1` with SLSA v1 provenance. No npm token is
stored in GitHub.

The package is unscoped (`dsh-update-watch`), so the publishing npm account only
has to own the package itself.

1. Open <https://www.npmjs.com/package/dsh-update-watch> → **Settings** → **Trusted
   publishing** after the package exists, or add a **pending** trusted publisher
   before the first publication (a first publication must complete within two days
   of adding a pending publisher).
2. Configure the GitHub Actions publisher:
   - Organization or user: `Stijnus`
   - Repository: `dsh-update-watch`
   - Workflow filename: `release.yml`
   - Environment: leave empty
   - Allowed actions: enable direct `npm publish`
3. The workflow authenticates with OIDC, so no npm token is stored in GitHub or in
   the repository. Every version it publishes carries a provenance attestation.

Alternatively, publish the first version once with an interactive `npm login`
(with account 2FA), then configure trusted publishing for later tags. Never commit
a token.

## Cut a release

1. Update `CHANGELOG.md` and `package.json` (`version`).
2. Run `npm test` and `npm run pack:check`.
3. Commit, then tag and push:

```sh
release_version="$(node -p "require('./package.json').version")"
git tag -a "v${release_version}" -m "${release_version}"
git push origin main
git push origin "v${release_version}"
```

4. Wait for the tag's release workflow to test, publish and verify the version. It
   skips publishing when the version is already on npm, then creates or refreshes
   the GitHub Release with the exact published tarball and checksum.
5. Update the market index after npm confirms the version.
6. Install the registry build over the linked dev copy when done:
   `dsh plugin --profile desktop add dsh-update-watch@<version>`.

## Market index

`market-index.json` in this repository is the local DSH format-1 index. The suite's
canonical index lives in `Stijnus/dsh-composer-predictions/market-index.json`; add
or bump this package's entry there too, with the published version, its registry
`publishTimestamp` in Unix seconds and its `engines.dsh` range.

```sh
npm view dsh-update-watch time --json
node -p "Math.floor(Date.parse('<ISO publish time>')/1000)"
```

Commit and push the index only after the published version is visible.

## Verify

```sh
npm test
npm pack --dry-run
npm view dsh-update-watch version
npm view "dsh-update-watch@${release_version}" dist.attestations
gh release view "v${release_version}" --json assets,body
```

Then install the exact packed tarball into a throwaway profile and check the
notice, indicator, Settings rows and Desktop Harness mirror before announcing the
release. Keep the release notes honest about what was and was not exercised.

## Release claims

| Version | What shipped | Claimed by |
|---|---|---|
| 0.4.0 | First public release: background checks, notice, Update all, progress, build approval, dismiss indicator, notification settings, Desktop Harness mirror | lead session |
| 0.4.1 | Trusted-publishing release workflow validated (OIDC publish, SLSA v1 provenance); no runtime change | lead session |
| 0.4.2 | End-to-end update test (`verify/e2e-update.cjs`, `npm run test:e2e`) and README docs; no runtime change | lead session |
| 0.4.3 | Maintenance release: market-index publish-time record; no runtime change | lead session |
| 0.4.4 | My Plugins Settings tab and right-rail Latest release version card | lead session |
| 0.4.5 | Version card reads the installed version on every request so a bumped linked checkout is not shown as update-available | lead session |

**Next free version: 0.4.6.** Claim it here before tagging.
