# dsh-update-watch

[English](./README.md) · [中文](./README.zh-CN.md)

[![npm](https://img.shields.io/npm/v/dsh-update-watch)](https://www.npmjs.com/package/dsh-update-watch)
[![npm provenance](https://img.shields.io/badge/npm%20provenance-SLSA%20v1-brightgreen)](https://www.npmjs.com/package/dsh-update-watch)
[![test](https://github.com/Stijnus/dsh-update-watch/actions/workflows/test.yml/badge.svg)](https://github.com/Stijnus/dsh-update-watch/actions/workflows/test.yml)
[![license](https://img.shields.io/npm/l/dsh-update-watch)](LICENSE)
[![topic](https://img.shields.io/badge/topic-dsh--plugin-blue)](https://github.com/topics/dsh-plugin)

Background update checks for **DeepSeek Harness** plugins, with a floating notice
that offers **Update** and **Update all**, live progress, build-script approval,
persisted dismissals and a small update icon that remains when the notice is
hidden. On Desktop it also mirrors the built-in **DeepSeek Harness updater**.

**Current release: [latest on npm](https://www.npmjs.com/package/dsh-update-watch)** · [Install or update](#install) · [中文说明](#中文说明)

## Demo

![Floating Update watch notice with plugin updates and a Harness updater row](https://raw.githubusercontent.com/Stijnus/dsh-update-watch/main/docs/preview.svg)

<sub>Illustration of the floating notice: plugin rows with Update buttons, and the Desktop-only DeepSeek Harness update row.</sub>

[Install and compatibility](#install) · [Usage](#usage) · [Settings](#settings) · [How it works](#how-it-works) · [Changelog](CHANGELOG.md)

## Quick start

```sh
dsh plugin --profile web add dsh-update-watch
```

Restart Harness, or open the Web UI and refresh the page. Update Watch checks during startup, then on its interval, when the window regains focus or comes back online, and shortly after installed plugins change. When a newer version is found, the floating notice shows in the bottom-right corner.

<sub>More from this suite: [Moodboard](https://github.com/Stijnus/dsh-moodboard) · [Composer Predictions](https://github.com/Stijnus/dsh-composer-predictions) · [Workspace Studio](https://github.com/Stijnus/dsh-workspace-studio) · [Workspace Status](https://github.com/Stijnus/dsh-workspace-status) · [Prompt Rewrite](https://github.com/Stijnus/dsh-prompt-optimizer) · [Snippets](https://github.com/Stijnus/dsh-composer-snippets) · [Skills Studio](https://github.com/Stijnus/dsh-skills-studio)</sub>

<sub>⭐ If this saves you a step, a star helps the next DSH user find it.</sub>

## Features

- **Background plugin checks** — checks installed npm plugins shortly after startup, every 10 minutes by default (5, 10, 30 or 60), on window focus or visibility, when the connection returns, and debounced after plugin changes.
- **Floating notice** — lists each plugin with its installed and newest installable version. **Update** installs that exact version and shows the Host's steps: checking npm, removing the old copy, installing the new one and restoring the old one when an install fails.
- **Update all** — updates every ready plugin in order and reports how many succeeded. Rows with an error or a build-script approval prompt wait for their own action; a failure stops the batch and keeps that row for retry.
- **Build-script approval** — failures name the pending scripts and offer **Allow build scripts and retry** directly in the notice.
- **Clear outcomes** — refused, removal failure, old version kept, old version restored, restore failed (plugin left uninstalled), pending build scripts, restart required and transport loss each get their own message.
- **Dismiss and update icon** — **Dismiss** hides ready updates until a newer version appears; those dismissals survive reloads. A row with an error or approval prompt is only hidden for the current window. When the notice is hidden or dismissed while updates are waiting, a small floating update icon with a count badge stays in the bottom-right corner; clicking it reopens the notice.
- **Desktop Harness updater row** — on Desktop the notice also shows a **DeepSeek Harness update** row mirroring the built-in updater: available version, download percentage, verifying, installing, ready, failure and paused states, plus the active Stable, Development or Nightly channel when reported. The same row appears in **Settings → General → Version and updates**. **Open updater** opens the Desktop updater dialog; Update Watch never downloads or installs the Harness itself. Idle and checking states stay hidden unless the debugging toggle is on.
- **Stable-channel compatibility check** — every enabled profile plugin's `engines.dsh` (or DSH peer fallback ranges) is checked against the Stable channel's published build, not only the running Development build. **Settings → General → Version and updates** reports whether all enabled plugins support the current Stable build, with **Check again**. Plugin updates are offered only for candidate versions whose published manifest also accepts that Stable build; a candidate that cannot be verified stays offered.
- **Pre-switch channel warning** — on Desktop, Update Watch's **Update channel** row replaces the built-in selector and checks the target channel's build before saving a change. If selected plugins reject that build, a confirmation lists them and their unmet requirements; **Switch anyway** proceeds, **Cancel** leaves the channel untouched. An unreachable feed or profile also produces a confirmation instead of switching silently. The existing Nightly unlock rule remains: Nightly appears only after the five-click Current version confirmation.
- **Notification settings** — show or hide the floating notice, show or hide the small update icon, and reveal idle/checking Harness states for debugging. Every setting is persisted in `localStorage`.
- **My Plugins page** — Update Watch's own plugin page has a **Settings** tab with the same background-check and notification settings as Settings → General → Version and updates, and the right-hand version rail shows a **Latest release** card with the npm status, **Check again**, last-checked time and latest version. It only links to the release; it never offers to replace a linked checkout.
- **English and Chinese UI** — every message exists in both languages, with display metadata, an icon and a feature illustration.

## Install

Requires DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0`, Node `>=22.18.0`, Web or Desktop.

### From the Plugins page

Open **Plugins → Add plugin**, enter `dsh-update-watch`, and install it. Enable **Update watch** if it is not on already.

### From the CLI

```sh
dsh plugin --profile <name> add dsh-update-watch
```

Replace `<name>` with your profile (`web` or another profile you use). The package depends on `semver` for DSH version-range matching.

### Local checkout

Use **Plugins → Add plugin → absolute local directory**, or `plugin_manager` `install_bundle` with the directory as `target`. Changes reload through the Client HMR watcher while the app is open.

## Usage

### Updating plugins

Each row in the notice shows the plugin title (or package name), the installed version and the newest installable version. Press **Update** to install that version. While an update runs, the row shows the Host's current step (checking, removing, installing, restoring) and the notice disables dismissal until it settles.

**Update all** appears when more than one ready update is waiting. It processes them one after another and stops at the first failure so the error keeps the row it occurred on.

### Build scripts and failures

When pnpm blocks build scripts, the failed row names the scripts and offers **Allow build scripts and retry**. A failed update keeps or restores the old version and reports which; if restoration itself failed, the row says the plugin may be uninstalled and links to **Open Plugins**. A restart-required result stays visible until dismissed.

### Dismissing and reopening

**Dismiss** stores the current ready versions as dismissed until a newer version of that plugin arrives. When the notice is hidden or dismissed while updates are waiting, the small update icon shows in the bottom-right corner; clicking it reveals the notice again. A row with an error or approval prompt is returned after a reload so its prompt is never lost.

### Desktop Harness updates

On Desktop, the built-in updater owns checking, download and installation. Update Watch mirrors its state in the notice and in **Settings → General → Version and updates**: **Open updater** calls the Desktop updater's dialog, and the active channel (Stable, Development or Nightly) is shown when available. Update Watch also contributes the **Update channel** row in that section, shadowing the built-in row by list-slot id at a lower priority: its selector calls the same Desktop `channels` bridge after the Stable-compatibility preflight described below. The updater row is hidden for idle and checking states unless the **Show idle and checking Harness states** debugging toggle is on. It has no row in Web, where the Desktop bridge does not exist.

## Settings

Open **Settings → General → Version and updates** and find the Update Watch rows:

- **Show idle and checking Harness states** — debugging option that keeps the DeepSeek Harness updater row visible while it is idle or checking (default off).
- **Check for plugin updates in the background** — switches automatic checks on or off (default on).
- **How often to check** — 5, 10, 30 or 60 minutes (default 10). The interval reschedules immediately.
- **Include prerelease versions** — offers the newest compatible prerelease when it is newer than the latest stable release (default off).
- **Show the floating update notice** — when off, updates only appear through the small update icon (default on).
- **Show a small update icon when the notice is hidden** — keeps the bottom-right indicator available when the notice is hidden or dismissed (default on).
- **Check now** — asks npm immediately, even when automatic checks are off, and reports the result below the row.
- **Dismissed updates** — appears when any updates are dismissed, with a button to show them again.

Settings and persistent dismissals live in `localStorage` per browser origin; other open windows follow changes.

### My Plugins page

Open **Plugins → Installed → Update watch → Settings**. The same settings form appears there for background checks, intervals, prerelease versions, the floating notice, the update icon and the Desktop Harness rows. In the right-hand version rail, below the native **Current version**, **Code source** and **Package name** facts, a **Latest release** card shows the npm status, **Last checked at HH:MM**, **Latest version** and a **Check again** button. **Check again** calls the Host route `GET /update-watch/version?refresh=1`; the Host caches successful answers for five minutes and asks `https://registry.npmjs.org` then `https://registry.npmmirror.com`. The card reports up to date, update available, ahead of npm, not published on npm, or unreachable, and links to the GitHub release without offering an update action for the linked checkout. The card is not duplicated in the main settings column.

## 中文说明

**Update Watch（更新监视）** 会在后台检查已安装 npm 插件的更新，通过右下角浮动提示提供 **更新** 和 **全部更新**，显示 Host 的实时步骤、构建脚本授权、错误与恢复结果。忽略后的更新版本会记住，直到出现更新版本；提示隐藏或忽略时，角落会保留一个小更新图标，点击可重新打开提示。

在 **设置 → 通用 → 版本与更新** 中可以调整自动检查、检查频率、是否包含预发布版本、是否显示浮动提示或小图标，以及调试用的空闲/检查中 Harness 状态开关，并手动 **立即检查**。

桌面端还会在提示和设置中同步显示内置的 DeepSeek Harness 更新器状态与当前渠道（稳定版 / 开发版 / 每日构建），点击 **打开更新器** 打开桌面更新器对话框；提示本身不会下载或安装 Harness。完整的界面说明见 [README.zh-CN.md](./README.zh-CN.md)。

## How it works

The Client half reads installed bundles through the Host `pluginManager` remote, asks `listVersions` for every bundle the Host marks `update: 'registry'`, and keeps the newest version that declares a bundle, accepts the running DSH version, is not deprecated and is not a prerelease (unless prereleases are enabled). For each consecutive candidate (up to three) the Host `/update-watch/compat/candidate` route reads that version's published manifest and checks its `engines.dsh`/DSH peers against the current Stable build; a positively incompatible candidate is skipped, while an unverified one stays offered. Only when such a version exists does the notice render.

A single check is bounded to 45 seconds and aborts when the page unloads; each plugin lookup has its own 18-second deadline and is cancelled when it times out. Lookups run with bounded concurrency and are isolated per plugin: a network failure or timeout keeps the previously known update for that plugin instead of dropping it or failing the whole check. An in-flight check is cancelled when an update starts, and stale inventory reads cannot re-add a just-updated plugin.

Updates use the same Host operation as the Plugins page (`updateBundle`) with the registry the version was listed from and a request id, so `plugin-manager/update-state` progress events reach the row. A dismissed update is stored per plugin name and version; **Dismiss** only persists ready updates. On Desktop, the Harness row subscribes to `dshDesktop.updates` (protocol 1): `status()` and `subscribe()` provide the updater presentation, the optional `channels` bridge supplies the active update channel, and **Open updater** calls `open()`. Update Watch never downloads or installs the Harness itself; a missing or different-protocol bridge leaves the rows absent.

## Compatibility and limits

- Checked versions are limited to profile bundles installed from a registry under their own name (`update: 'registry'`). Official bundles and copies installed from a link, path, Git commit or tarball are not offered by the built-in updater and are skipped here too.
- The stable-channel report covers enabled bundles declared in the active profile's `package.json` (`dsh.profile.bundles` and `dependencies`). Installation-provided official bundles are excluded because a Stable install supplies its own copies.
- The stable build version comes from the installed Desktop app's `app-update.yml` feed URL: the Host reads `stable-mac.yml`, `stable-linux*.yml` or `stable.yml` depending on platform and arch. In a Web-only installation there is no Desktop update source, so the report says compatibility is unavailable; the selector is Desktop-only. Profile manifest and feed answers are cached for five minutes (failure answers for 30 seconds).
- The pre-switch warning is advisory: **Switch anyway** still saves the chosen channel. It never modifies plugins or grants a compatibility exemption, and the built-in post-start compatibility check remains the final gate when the new runtime loads.
- Checks run only while DeepSeek Harness is open; the notice appears only in the running Web or Desktop page. Nothing is installed without pressing **Update** or **Update all**.
- The Desktop Harness updater row is Desktop-only and follows the preload's protocol-1 bridge. It mirrors the shell's state and opens its dialog; it cannot select artifacts, authorize installation or bypass the shell confirmation.
- The shell's updater error **"Could not check for updates … this application has no packaged update source"** comes from the installed DeepSeek Harness Desktop build, not from Update Watch. The plugin only displays that state; it cannot supply an update source.
- Settings, dismissals and the dismissed indicator state are browser-local (`localStorage` keys `dsh-update-watch:settings:v1` and `dsh-update-watch:dismissed:v1`).

## Privacy

Update Watch asks your configured npm registry for published version metadata through the Host plugin manager. When Update Watch's own plugin page is open, its version card asks the public npm registry for the latest `dsh-update-watch` release through the Host route `GET /update-watch/version`. The compatibility preflight sends the selected Desktop channel's metadata request to the update feed named in the installed `app-update.yml`; candidate checks send the candidate package name and exact version to the npm registry that listed it. No plugin paths, profile contents, session data or device identifiers are sent anywhere. The Desktop Harness row reads the local preload updater state and calls its `open()`; the plugin itself has no analytics or telemetry and writes only the two `localStorage` keys above.

## Development

`client.js` is plain browser JavaScript loaded through the Harness module loader. `index.js` is the small Host half that makes the package a bundle and answers `GET /update-watch/version`, `GET /update-watch/compat` and `GET /update-watch/compat/candidate`; the compatibility helpers live in `lib/compatibility.js` and use the `semver` runtime dependency. There is no build step.

```sh
npm test          # syntax checks and node --test
npm run pack:check
```

The test suite loads `client.js` in a sandbox, drives the shared controller with a fake plugin manager and a fake Desktop updater bridge, renders the notice, indicator and settings card, and covers version selection (including stable-compatible candidate skipping), failure classification, partial lookup failures, timeouts, persistence, notification settings, update/approval/update-all/attention-row flows, Harness updater mirroring in the notice and Settings, the channel row's stable status, blocker warning, cancel/confirm and unverified warnings, the dismiss indicator, copy and slot registration. The plugin-page tests cover the reused settings form and summary, the rail portal and cleanup, every version status, **Check again** refresh, English and Chinese copy, and isolation from other bundles. Host tests cover semver range evaluation, profile bundle selection, feed naming and parsing, caching, candidate registry fallback and all three owner-only GET routes. Manifest tests check the bundle patch, exports, locales, detail preview and metadata.

## Verify

1. Run `npm test` and `npm pack --dry-run`.
2. Install the package into the Desktop app or a Web profile and open **Plugins → Installed**; **Update watch** should be active.
3. Open **Settings → General → Version and updates** and confirm the Update Watch rows, including **Check now**.
4. When a newer registry plugin version is available, press **Update** and verify the row reports success, restart-required or the failure detail. If the Desktop updater reports a state, check the **DeepSeek Harness update** row and **Open updater**.
5. Open **My Plugins → Update watch → Settings** and confirm the same form, the **Latest release** card in the right-hand rail with **Check again**, the last-checked time and the latest version. Press **Check again** and confirm the time updates.
6. On Desktop, confirm the **Update channel** row reports whether all enabled plugins support the current Stable build; with an incompatible profile plugin, switching to Stable should show the warning list before any channel change and **Cancel** should leave the saved channel unchanged.

### End-to-end update test

`verify/e2e-update.cjs` proves the published-update path in a **consumer** profile (installed from npm, not linked), driving the real Web UI through headless Chrome with nothing mocked:

1. In that profile, install an older registry copy of a plugin, for example `dsh plugin --profile web add dsh-workspace-status@0.5.1` while npm `latest` is `0.5.2`, start it with `dsh web --port 3102`, and copy the tokenized URL from the log.
2. Run the script with the profile directory, package name and target version:

   ```sh
   node verify/e2e-update.cjs --url 'http://127.0.0.1:3102/?token=…' \
     --profile ~/.dsh/profiles/web --name dsh-workspace-status --to 0.5.2 \
     --from 0.5.1 --out .verification/e2e-update/report.json \
     --screenshots .verification/e2e-update
   ```

The script dismisses the Preview notice, waits for the notice's **Update <name> to <to>** button, clicks it, waits for the success message, and checks the profile manifest and installed package. Exit code 0 means the row appeared, the update installed and the profile now holds the target version. It needs Google Chrome and `playwright-core` (resolved from the repo, via `--playwright-core <dir>`, or `PLAYWRIGHT_CORE`); `--headed` shows the browser. `npm run test:e2e -- <args>` runs the same script.

## Uninstall

```sh
dsh plugin --profile <profile> remove dsh-update-watch
```

Remove the bundle in **Plugins** on Desktop. The notice, indicator and settings rows go with it; the two `localStorage` keys mentioned above remain until you clear site data.

## Changelog

See [CHANGELOG.md](https://github.com/Stijnus/dsh-update-watch/blob/main/CHANGELOG.md).

## Contributing

Issues and pull requests are welcome. For bug reports, include your Harness version, plugin version, whether the problem is in the notice, the indicator, the Settings rows or the Desktop Harness mirror, and steps to reproduce; omit conversation content.

## More DSH plugins by Stijnus

Install any of these the same way: `dsh plugin add <name>`.

| Plugin | What it does |
| --- | --- |
| [`dsh-composer-predictions`](https://github.com/Stijnus/dsh-composer-predictions) | Tab autocomplete in the composer: next-message ghost text, inline draft continuation, candidate cycling. |
| [`dsh-composer-snippets`](https://github.com/Stijnus/dsh-composer-snippets) | Reusable prompt, command and example snippets, inserted from the `/` menu or a trigger word. |
| [`dsh-prompt-rewrite`](https://github.com/Stijnus/dsh-prompt-optimizer) | Rewrites the composer draft into a structured prompt, with a preview before it replaces anything. |
| [`dsh-workspace-studio`](https://github.com/Stijnus/dsh-workspace-studio) | Collapsible sidebar sections, a background AI organizer, and conversation moves between workspaces. |
| [`dsh-workspace-status`](https://github.com/Stijnus/dsh-workspace-status) | Status marks on workspace rows, a pinned-conversation section, and pinned-only notifications. |
| [`dsh-skills-studio`](https://github.com/Stijnus/dsh-skills-studio) | A Skills page in Settings: inspect what the registry serves, install, edit and validate `SKILL.md` files. |
| [`dsh-rev-eng`](https://github.com/Stijnus/dsh-rev-eng) | The REA and BAMA agent skill packs for reverse engineering apps and building native Mac apps. |
| [`dsh-moodboard`](https://github.com/Stijnus/dsh-moodboard) | Visual reference boards and pinned style guides the agent reads before it generates or restyles UI. |
| [`dsh-ds-kanban`](https://github.com/Stijnus/dsh-ds-kanban) | A live Kanban board over the sessions, goals and subagents Harness already tracks. |
| [`dsh-local-router`](https://github.com/Stijnus/dsh-local-router) | Local-first provider routing: cloud by default, a local model only when a rule matches. |

## License

MIT
