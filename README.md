# Update watch

DeepSeek Harness checks the **Plugins** page for newer versions only when it
opens or when you press **Refresh**. When you publish a new release while the
app is running, the page keeps its earlier answer and no Update button appears.
**Update watch** runs that check in the background and raises a floating notice
with the new versions, one-click **Update** buttons and live progress.

## Features

- Background check shortly after startup, every 10 minutes by default (5, 10, 30
  or 60 minutes in Settings), when the window regains focus or becomes visible
  again, when the connection returns, and shortly after plugins change.
- A floating notice at the bottom right lists each plugin with its installed and
  newest installable version. **Update** installs that exact version and shows the
  Host's steps: checking npm, removing the old copy, installing the new one and
  restoring the old one when an install fails.
- **Update all** updates every listed plugin that is ready, one after another,
  and reports how many succeeded. Rows with an error or a build-script approval
  prompt wait for their own action; a failure stops the batch and keeps that row
  for a retry.
- Build-script failures name the pending scripts and offer **Allow build scripts
  and retry** instead of sending you to the Plugins page.
- Failed updates report whether the old version is still installed, was restored,
  or could not be restored, with the failure reason. A restart-required result
  stays visible until dismissed.
- **Dismiss** hides the current set of ready updates until a newer version of
  that plugin appears; those dismissals survive a page reload. A row with an error
  or build-script approval prompt is only hidden for the current window and
  returns after a reload, so the prompt is never lost. On Desktop, **Dismiss** also
  hides the current DeepSeek Harness updater state for this window until its
  version or phase changes.
- When the notice is hidden or dismissed while updates are still waiting, a small
  floating **update icon** with a count badge stays in the bottom-right corner.
  Clicking it reopens the notice; it follows the theme tokens and keyboard focus
  rules.
- On Desktop, the notice also shows a **DeepSeek Harness update** row that mirrors
  the built-in Desktop updater: available version, download percentage, verifying,
  installing, ready, failure and paused states, plus the active Stable,
  Development or Nightly channel when reported. The same row appears in
  **Settings → General → Version and updates**. Both places show it only once the
  updater has something to report — available, downloading, verifying, installing,
  ready, failure or paused; idle and checking stay hidden unless the debugging
  toggle is on. **Open updater** opens the Desktop updater dialog. Update Watch does
  not run its own Harness check and cannot download or install the Harness; the
  Desktop shell keeps that confirmation and installation. Web has no Desktop
  bridge, so no Harness row appears there.
- Notification settings in **Settings → General → Version and updates**: **Show
  the floating update notice** (default on), **Show a small update icon when the
  notice is hidden** (default on), and a debugging **Show idle and checking Harness
  states** toggle (default off) that keeps the Harness updater row visible while
  it is idle or checking. Every setting is persisted.
- A refresh button in the notice checks immediately. Rows in **Settings → General
  → Version and updates** also have **Check now**, the automatic-check switch, the interval,
  an option to include prereleases, and a way to show dismissed updates again.
- One action per row, a single live region that announces checking, each update
  step and the batch progress, focus that stays in the notice while an update runs,
  Escape to dismiss, and arrow-key navigation between the interval choices.
- English and Chinese UI, display metadata, icon and a feature illustration.

## How it works

The Client half reads the installed bundles through the Host `pluginManager`
remote, asks `listVersions` for every bundle the Host marks `update: 'registry'`,
and keeps the newest version that declares a bundle, accepts the running DSH
version, is not deprecated and is not a prerelease (unless prereleases are
enabled). Only when such a version exists does the notice render; while nothing
is newer, nothing is shown.

A single check is bounded to 45 seconds and aborts when the page unloads. Lookups
run with bounded concurrency, each has an 18-second deadline, and they are
isolated per plugin: a network failure or timeout keeps the previously known
update for that plugin instead of dropping it or failing the whole check.

Updates use the same Host operation as the Plugins page (`updateBundle`) with the
registry the version was listed from and a request id, so the Host's progress
events reach the row. Settings and persistent dismissals are stored in
`localStorage` and are shared between open windows; a row hidden for the current
window only (an error or approval prompt) is not stored.

On Desktop, the Harness row mirrors the preload updater bridge
`dshDesktop.updates` (protocol version 1): `status()` and `subscribe()` supply the
updater presentation, the optional `channels` bridge supplies the active update
channel, and **Open updater** calls `open()`. Update Watch never reads release
feeds or selects a channel itself; a missing or different-protocol bridge leaves
the row absent.

Only profile bundles installed from a registry under their own name
(`update: 'registry'`) are watched. Official bundles, and copies installed from a
link, path, Git commit or tarball, are not offered by the built-in updater and are
skipped here too. Checks run only while DeepSeek Harness is open; the notice
appears in the running Web or Desktop page. Nothing is installed without pressing
**Update** or **Update all**.

See [docs/DETAIL.md](docs/DETAIL.md) for the localized detail illustration.

## Install

Install the local directory from the DeepSeek Harness interface: **Plugins → Add
plugin → absolute local directory**, or through the agent tool with
`plugin_manager` `action: "install_bundle"` and the directory as `target`.

After publication, install it like the rest of the suite:

```bash
dsh plugin add dsh-update-watch
```

Then enable the **Update watch** bundle on **Plugins** if it is not on already.
No configuration is needed; settings live in **Settings → General → Version and updates**.

## Requirements

DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0`, Node `>=22.18.0`, Web or Desktop.

## Development

`client.js` is plain browser JavaScript loaded through the Harness module loader;
`index.js` is a no-op Host half that makes the package a bundle. There is no build
step and no runtime dependency.

```bash
npm test        # syntax checks and node --test
```

The 41-test suite loads `client.js` in a sandbox, drives the shared controller
with a fake plugin manager and a fake Desktop updater bridge, renders the notice,
indicator and settings card, and covers version selection, failure classification,
partial lookup failures, timeouts, persistence, notification settings,
update/approval/update-all/attention-row flows, Harness updater mirroring in the
notice and Settings, the dismiss indicator, copy and slot registration.