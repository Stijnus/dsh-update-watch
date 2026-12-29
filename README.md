# Update watch

DeepSeek Harness checks the **Plugins** page for newer versions only when it
opens or when you press **Refresh**. When you publish a new release while the
app is running, the page keeps its earlier answer and no Update button appears.
**Update watch** runs that check in the background and shows a floating notice
with the new versions and one-click **Update** buttons.

## Features

- Background check at startup, every 10 minutes, and when the window regains
  focus or becomes visible again.
- A floating notice listing each plugin with a newer installable version,
  with **Update**, **Open Plugins** and **Dismiss** actions.
- Direct updates through the same Host operation as the Plugins page, with
  success, restart-required and failure feedback.
- English and Chinese UI, and display metadata for the Plugins list.

## Install

Until it is published to npm, install the local directory from the DeepSeek
Harness interface: **Plugins → Add plugin → absolute local directory**, or
through the agent tool with
`plugin_manager` `action: "install_bundle"` and the directory as `target`.

After publication, install it like the rest of the suite:

```bash
dsh plugin add dsh-update-watch
```

Then enable the **Update watch** bundle on **Plugins** if it is not on already.
No configuration is needed.

## How it works

The Client half reads the installed bundles through the Host `pluginManager`
remote, asks `listVersions` for each bundle the Host marks
`update: 'registry'`, and keeps the newest version that declares a bundle,
accepts the running DSH version, is not deprecated and is not a prerelease.
Only when such a version exists does the notice render; while nothing is
newer, nothing is shown.

Only registry-installed third-party bundles are watched. Link, path, Git and
tarball installations, and official bundles, are not offered by the built-in
updater and are skipped here. Checks run only while DeepSeek Harness is open.
See [docs/DETAIL.md](docs/DETAIL.md) for the user-facing summary.

## Requirements

DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0`, Web or Desktop.

## Development

`client.js` is plain browser JavaScript loaded through the Harness module
loader; `index.js` is a no-op Host half that makes the package a bundle.
There is no build step and no runtime dependency.

```bash
node --check index.js
node --check client.js
```
