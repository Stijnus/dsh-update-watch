# Update watch

The **Plugins → Installed** page checks npm for newer versions once when it
opens and again only when you press **Refresh**. A page that stays open keeps
its first answer, so a release published while DeepSeek Harness is running
never shows an Update button until you refresh or restart. Update watch runs
the same check in the background and raises a notice as soon as a newer
installable version appears.

## What it does

- Checks every installed third-party profile bundle from a registry right
  after startup, every 10 minutes, and when the window regains focus (at most
  once every 2 minutes) or becomes visible again.
- A floating notice at the bottom right lists each plugin with its installed
  version and the newest installable version, newest compatible stable version
  first, matching the Plugins page's rule for what it offers.
- **Update** on a row installs that exact newer version. The notice reports
  success, a required restart, or the failure code. Clicking the plugin name
  opens its page in **Plugins**.
- **Open Plugins** goes to the Installed plugins list, and **Dismiss** hides
  the current set of updates for this window; a newer release shows the notice
  again.

## Limitations

- Only profile bundles installed from a registry under their own name
  (`update: 'registry'`) are watched. Official bundles, and copies installed
  from a link, path, Git commit or tarball, are not offered by the built-in
  updater and are skipped here too.
- Checks run only while DeepSeek Harness is open; the notice appears in the
  running Web or Desktop page. Nothing is installed without pressing
  **Update**.
- If npm has not yet exposed a freshly published version through `pnpm view`,
  the notice appears at the next check after it does.
