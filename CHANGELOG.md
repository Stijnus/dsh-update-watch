# Changelog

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
