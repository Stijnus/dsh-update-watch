# Changelog

## Unreleased

## 0.4.6 — 2027-01-02

### Added

- **Stable-channel compatibility check and pre-switch warning:** enabled profile
  plugins are evaluated against the Stable build published in the Desktop update
  feed (five-minute cache, failure cache 30 seconds) using the same
  `engines.dsh` / DSH peer rules as DSH itself. The **Update channel** row on
  Desktop is shadowed by Update Watch (same `desktop-update-channel` list-slot
  id, priority −1) and shows whether all enabled plugins support the current
  Stable build. Selecting a channel runs a fresh compatibility check and shows
  a confirmation listing blockers and their unmet requirements (or an unverified
  warning when the feed/profile cannot be read) before any channel change;
  **Switch anyway** proceeds and **Cancel** leaves the channel untouched.
  Plugin-update candidates whose published manifest rejects the Stable build are
  skipped, while unverified candidates remain offered. New owner-only Host routes
  `GET /update-watch/compat` and `GET /update-watch/compat/candidate`; new
  `lib/compatibility.js` with a `semver` dependency; new tests for evaluation,
  routes, candidate filtering, slot shadowing and the channel UI.

## 0.4.5 — 2027-01-01

### Fixed

- **My Plugins → Latest release:** the Host version route now reads the installed
  `package.json` version on every request instead of the version captured when the
  Host module loaded, and a cached npm answer re-evaluates the status when that
  version changes. A version bump in a linked checkout — or a release published
  without reloading the plugin — no longer shows **Update available** for a copy
  that is already current.

## 0.4.4 — 2027-01-01

### Added

- **My Plugins page**: Update Watch now contributes a **Settings** tab on its own
  plugin page, reusing the background-check and notification settings form, and
  a **Latest release** version card in the right-hand version rail below the
  native Current version / Code source / Package name facts. The card checks
  the latest npm release through the Host route `GET /update-watch/version`
  (owner-only, GET only, five-minute cache; **Check again** bypasses the cache
  with `?refresh=1`), shows up-to-date / update-available / ahead /
  unpublished / unreachable status, **Last checked at HH:MM** and **Latest
  version**, and links to the GitHub release without replacing a linked copy.
- Host `index.js` now injects `connection`, `connection:authentication` and
  `webServer` to register that route; the Client background checks and update
  flow are unchanged. `lib/version-check.js` is included in the published
  `files`.
- New tests: `test/version.test.mjs` (semver comparison, registry fallback,
  statuses, caching, route owner/method guards) and `test/version-ui.test.mjs`
  (bundle Settings form and summary, rail portal mount and cleanup, every
  version status, **Check again** refresh, English and Chinese copy, other-bundle
  isolation); updated client registration and manifest assertions (57 tests
  total).

## 0.4.3 — 2027-01-01

### Changed

- No runtime change: maintenance release. The only repository change since 0.4.2
  is the market index recording its publish time.

## 0.4.2 — 2027-01-01

### Added

- **End-to-end update test**: `npm run test:e2e -- --url <tokenized-url> --profile <profile-dir> --name <package> --to <version>`
  runs `verify/e2e-update.cjs`, a headless-Chrome check of the published-update path in a
  consumer Web profile: it waits for the Update Watch notice to offer the newer npm version,
  clicks **Update**, then asserts the success message, the profile manifest and the installed
  package. Prerequisites and the full command are in the README's *Verify* section.

## 0.4.1 — 2027-01-01

### Changed

- Release tooling: publish through npm trusted publishing (OIDC) so the release
  carries a provenance attestation. No runtime change.
## 0.4.0 — 2027-01-01

### Added

- A small floating **update icon** with a count badge appears in the bottom-right
  corner while updates are waiting and the notice is hidden or dismissed. Clicking
  it reopens the notice; it covers plugin updates and reported DeepSeek Harness
  updater states, follows theme tokens and has a labelled focusable button.
- Notification settings in **Settings → General → Version and updates**: **Show
  the floating update notice** (default on), **Show a small update icon when the
  notice is hidden** (default on), and a debugging **Show idle and checking Harness
  states** toggle (default off) that reveals idle/checking DeepSeek Harness rows
  in both the notice and Settings. All three are persisted with the other
  settings.
- Three new tests for the dismiss indicator, notification settings persistence and
  the idle/checking debug toggle (41 total).
## 0.3.2 — 2027-01-01

### Changed

- Idle and checking DeepSeek Harness updater states now stay hidden in Settings
  as well as in the notice; the Harness row appears only for available,
  downloading, verifying, installing, ready, failure or paused states (Settings
  also keeps a failed status lookup visible). One new test (38 total).
## 0.3.1 — 2027-01-01

### Added

- The mirrored **DeepSeek Harness update** row now also appears in **Settings →
  General → Version and updates** on Desktop, with its status, update channel and
  **Open updater** button. It stays hidden in Web and without the Desktop bridge.

### Fixed

- A Harness check failure now reads "Could not check for DeepSeek Harness
  updates…" instead of claiming an update failed; idle and checking states are
  spelled out in Settings. One new test (37 total).
## 0.3.0 — 2027-01-01

### Added

- Desktop-only **DeepSeek Harness update** row in the floating notice mirroring
  the built-in Desktop updater state: available version, download percentage,
  verifying, installing, ready, failure and paused states, plus the active
  Stable, Development or Nightly channel when reported. **Open updater** opens
  the Desktop updater dialog.
- The notice title and count include a mirroring Harness update; Dismiss hides the
  current Harness updater state for the window until its version or phase changes
  without touching plugin dismissals; a newer Harness version shows again.
- Four new tests for bridge detection, phase copy, controller mirroring and the
  rendered row (36 total).

### Notes

- Update Watch does not run its own DeepSeek Harness check and never downloads or
  installs the Harness; the Desktop updater owns checking, channel selection and
  installation. The row stays absent in Web and on Desktop preloads without the
  protocol-1 bridge.
## 0.2.0 — 2027-01-01

### Fixed

- A failed per-plugin version lookup or a refused inventory read no longer drops
  an already known update before the next successful check.
- A hanging registry lookup can no longer lock every future check: checks have a
  45-second timeout, each plugin lookup has an 18-second deadline, checks abort on
  unload, and an in-flight check is cancelled when an update starts.
- Update results are classified like the Plugins page: refused, removal failure,
  old version kept, old version restored, restore failed (plugin left uninstalled),
  pending build scripts, restart required and transport loss each get their own
  message; previously most failures read as a generic error.
- A successful update no longer reappears from a stale change-triggered check.
- Invalid saved settings are ignored on update instead of resetting the interval
  to its default; empty build-script names are ignored.
- Dismissals survive reloads as per-plugin skipped versions instead of reappearing
  on every page load, while a row with an error or approval prompt is never
  persisted away and returns after a reload.
- A row with an error or approval prompt no longer duplicates its Retry button or
  keeps an aria-label that hides the visible action; Update all skips those rows
  and updates only ready ones.
- A cancelled check no longer leaves "Checking npm…" stuck; unloading or
  disposing the plugin aborts in-flight lookups, and a timed-out per-plugin
  lookup now cancels its own request.

### Added

- The floating notice shows the Host's update steps (checking, removing,
  installing, restoring) and blocks dismissal while an update runs.
- Build-script failures name the pending scripts and offer **Allow build scripts
  and retry** directly.
- **Update all** updates every ready plugin in order and reports the batch result.
- A refresh button in the notice and **Check now** in the settings rows check
  immediately; the settings status counts only updates still shown.
- Settings rows under **Settings → General → Version and updates**: automatic checks,
  5/10/30/60 minute interval, prerelease versions, check now with its description,
  and resetting dismissed updates.
- Window-focus, visibility, online and debounced plugin-change triggers, shared
  settings and dismissals across windows, and a single screen-reader live region
  that also announces update steps and batch progress. Focus stays in the notice
  while an update runs, and the interval choices support arrow keys.
- Responsive notice layout, a count badge, plugin titles from bundle metadata,
  English and Chinese strings for every message, and a text-free feature
  illustration in the bundle details.
- 32 Node tests for the version selection, outcome classification, lookup
  isolation, timeouts, persistence, controller update flows, rendered notice and
  settings states, copy and slot registration.

### Changed

- Background checks now start 2.5 seconds after startup (was 4 seconds), at most
  once every 2 minutes on focus and once every 30 seconds after plugin changes.
- The Client half is organized around one shared controller used by both the
  notice and the settings rows.
- Added `LICENSE`, package test script and author/keywords metadata.

## 0.1.0 — 2026-12-29

- Added background checks for newer versions of installed registry plugins at
  startup, every 10 minutes, and when the window regains focus.
- Added a floating notice listing available updates with direct **Update**
  buttons, **Open Plugins**, plugin detail links and **Dismiss**.
- Added update success, restart-required and failure feedback, plus English
  and Chinese UI and display metadata.
