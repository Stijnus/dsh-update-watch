/**
 * Update Watch — browser half.
 *
 * The Plugins page checks npm for newer versions once when it opens (and on
 * Refresh). A long-running page keeps that first answer, so a plugin released
 * while the app is open never shows its Update button. This bundle runs that
 * same check on a timer and when the window regains focus, then raises a small
 * floating notice listing each plugin with a newer installable version. Each
 * row offers a direct Update button and links to the plugin's Plugins page.
 *
 * Only profile bundles installed from a registry under their own name are
 * checked (`update: 'registry'` in the Host listing), matching the built-in
 * updater: link, path, git and tarball installations are not offered.
 */

window.__ModuleLoader__.load({
  id: 'dsh-update-watch',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const NS = 'update-watch'
    /** First check after startup, so booting and freshly installing stay calm. */
    const STARTUP_DELAY_MS = 4000
    /** Background re-check interval while the page is open. */
    const CHECK_INTERVAL_MS = 10 * 60 * 1000
    /** Minimum gap between window-focus re-checks. */
    const FOCUS_MIN_GAP_MS = 2 * 60 * 1000
    /** Minimum gap between profile-change re-checks. */
    const CHANGE_MIN_GAP_MS = 60 * 1000
    /** How many version listings are asked at once. */
    const LOOKUP_CONCURRENCY = 3

    const DICTIONARIES = {
      en: {
        title: 'Plugin updates available',
        update: 'Update',
        updating: 'Updating…',
        updateAria: 'Update {name} to {version}',
        updated: '{name} updated to {version}.',
        updateRestart: '{name} updated to {version}. Restart DeepSeek Harness to finish.',
        updateFailed: 'Could not update {name} to {version}.',
        updateError: 'Could not update {name}: {message}',
        updateNeedsApproval: 'Could not update {name} to {version}: pnpm needs build-script approval. Open Plugins to allow them and retry.',
        openPlugins: 'Open Plugins',
        openPlugin: 'Open {name} in Plugins',
        dismiss: 'Dismiss',
        close: 'Dismiss update notice',
      },
      zh: {
        title: '有可用的插件更新',
        update: '更新',
        updating: '更新中…',
        updateAria: '将 {name} 更新到 {version}',
        updated: '{name} 已更新到 {version}。',
        updateRestart: '{name} 已更新到 {version}，重启 DeepSeek Harness 后生效。',
        updateFailed: '无法将 {name} 更新到 {version}。',
        updateError: '无法更新 {name}：{message}',
        updateNeedsApproval: '无法将 {name} 更新到 {version}：pnpm 需要构建脚本授权。请打开插件页允许后重试。',
        openPlugins: '打开插件页',
        openPlugin: '在插件页打开 {name}',
        dismiss: '忽略',
        close: '关闭更新提示',
      },
    }

    /** Whether a listed version can replace the installed copy (mirrors the Plugins page). */
    function installable(version) {
      return version.bundle === true && version.incompatible === undefined
    }

    /** The newest version an update offers: bundle, compatible, stable and not deprecated. */
    function updateCandidate(list) {
      if (list.status !== 'listed') return undefined
      return list.versions.find(version => installable(version) && version.deprecated === undefined && !version.prerelease)
    }

    /**
     * Read every installed registry bundle and collect the newer versions.
     * @param manager - the Host pluginManager remote.
     * @returns the updates, or null when the inventory read was refused.
     */
    async function findUpdates(manager) {
      const answer = await manager.listBundles({})
      if (!answer.ok) return null
      const targets = answer.value.filter(bundle =>
        bundle.installed && !bundle.official && bundle.update === 'registry' && typeof bundle.version === 'string')
      const found = []
      let next = 0
      const worker = async () => {
        for (;;) {
          const index = next++
          if (index >= targets.length) return
          const bundle = targets[index]
          const listed = await manager.listVersions(bundle.name, {})
          if (!listed.ok) continue
          const candidate = updateCandidate(listed.value)
          if (candidate === undefined) continue
          found.push({
            name: bundle.name,
            from: bundle.version,
            to: candidate.version,
            registry: listed.value.registry,
          })
        }
      }
      await Promise.all(Array.from({ length: Math.min(LOOKUP_CONCURRENCY, targets.length) }, worker))
      found.sort((left, right) => left.name.localeCompare(right.name))
      return found
    }

    const cardStyle = {
      position: 'fixed',
      right: 20,
      bottom: 20,
      zIndex: 1000,
      width: 360,
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: 'min(72vh, 560px)',
      display: 'flex',
      flexDirection: 'column',
      gap: 10,
      padding: '14px 14px 12px',
      borderRadius: 'var(--dsw-radius-lg, 12px)',
      border: '1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.28))',
      background: 'var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-2, #ffffff))',
      color: 'var(--dsw-alias-label-primary, #111827)',
      boxShadow: '0 16px 40px rgba(0, 0, 0, 0.18)',
      fontFamily: 'inherit',
      fontSize: 13,
      lineHeight: 1.4,
      pointerEvents: 'auto',
    }
    const headerStyle = {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    }
    const titleStyle = {
      fontSize: 13,
      fontWeight: 600,
      letterSpacing: '0.01em',
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    }
    const listStyle = {
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
      minHeight: 0,
      flex: '1 1 auto',
      overflowY: 'auto',
      paddingRight: 2,
    }
    const rowStyle = {
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      padding: '8px 10px',
      borderRadius: 'var(--dsw-radius-md, 8px)',
      background: 'var(--dsw-alias-bg-layer-1, rgba(127, 127, 127, 0.06))',
      border: '1px solid var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.18))',
    }
    const nameButtonStyle = {
      display: 'block',
      maxWidth: '100%',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      cursor: 'pointer',
      padding: 0,
      border: 'none',
      background: 'none',
      textAlign: 'left',
      fontFamily: 'inherit',
      lineHeight: 'inherit',
      fontSize: 13,
      fontWeight: 500,
      color: 'var(--dsw-alias-label-primary, inherit)',
    }
    const metaStyle = {
      fontSize: 12,
      color: 'var(--dsw-alias-label-secondary, rgba(127, 127, 127, 0.95))',
    }
    const primaryButtonStyle = {
      flex: 'none',
      border: '1px solid transparent',
      borderRadius: 'var(--dsw-radius-sm, 6px)',
      padding: '5px 10px',
      fontSize: 12,
      fontWeight: 600,
      color: 'var(--dsw-alias-label-primary-foreground, #ffffff)',
      background: 'var(--dsw-alias-state-business-primary, #2F6BFF)',
      cursor: 'pointer',
    }
    const ghostButtonStyle = {
      border: '1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.3))',
      borderRadius: 'var(--dsw-radius-sm, 6px)',
      padding: '5px 10px',
      fontSize: 12,
      color: 'var(--dsw-alias-label-secondary, inherit)',
      background: 'transparent',
      cursor: 'pointer',
    }
    const iconButtonStyle = {
      width: 24,
      height: 24,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 0,
      border: 'none',
      background: 'none',
      borderRadius: 6,
      cursor: 'pointer',
      fontSize: 16,
      lineHeight: 1,
      color: 'var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.9))',
    }
    const footerStyle = {
      display: 'flex',
      justifyContent: 'flex-end',
      gap: 8,
    }

    /** Hover and focus-visible rules; rendered with the notice so unmounting removes them. */
    const RUNTIME_CSS = `
.dsh-update-watch-name:hover { text-decoration: underline; }
.dsh-update-watch-primary:hover { filter: brightness(1.06); }
.dsh-update-watch-ghost:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.12)); }
.dsh-update-watch-name:focus-visible,
.dsh-update-watch-primary:focus-visible,
.dsh-update-watch-ghost:focus-visible,
.dsh-update-watch-icon:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, #2F6BFF);
  outline-offset: 2px;
}
`

    return {
      inject: ['slots', 'locale', 'remote', 'remote:pluginManager'],
      apply(ctx) {
        if (ctx.locale !== undefined && typeof ctx.locale.register === 'function') {
          ctx.effect(() => ctx.locale.register(NS, DICTIONARIES))
        }
        const t = ctx.locale !== undefined && typeof ctx.locale.bind === 'function'
          ? ctx.locale.bind(NS)
          : (key, params) => {
            let text = DICTIONARIES.en[key] ?? key
            if (params !== undefined) {
              for (const [name, value] of Object.entries(params)) text = text.split(`{${name}}`).join(String(value))
            }
            return text
          }
        if (ctx.slots === undefined || typeof ctx.slots.inject !== 'function') return

        function UpdateWatchNotice(props) {
          const translate = props !== undefined && typeof props.t === 'function' ? props.t : t
          const [updates, setUpdates] = useState([])
          const [dismissed, setDismissed] = useState([])
          const [busy, setBusy] = useState(null)
          const [status, setStatus] = useState(null)
          const lastCheck = useRef(Date.now())
          const inFlight = useRef(false)

          const runCheck = useCallback(async () => {
            if (inFlight.current) return
            const manager = ctx.remote === undefined ? undefined : ctx.remote.pluginManager
            if (manager === undefined) return
            inFlight.current = true
            try {
              const found = await findUpdates(manager)
              lastCheck.current = Date.now()
              if (found === null) return
              setUpdates(found)
              if (found.length > 0) setStatus(null)
            } catch (_error) {
              // A refused or failed check stays silent: the Plugins page owns diagnostics.
            } finally {
              inFlight.current = false
            }
          }, [])

          useEffect(() => {
            const first = setTimeout(() => { void runCheck() }, STARTUP_DELAY_MS)
            const interval = setInterval(() => { void runCheck() }, CHECK_INTERVAL_MS)
            const onFocusOrVisible = () => {
              if (document.visibilityState !== 'visible') return
              if (Date.now() - lastCheck.current < FOCUS_MIN_GAP_MS) return
              void runCheck()
            }
            window.addEventListener('focus', onFocusOrVisible)
            document.addEventListener('visibilitychange', onFocusOrVisible)
            let unsubscribe
            try {
              const remote = ctx.remote
              if (remote !== undefined && typeof remote.$on === 'function') {
                const off = remote.$on('plugin-manager/changed', () => {
                  if (Date.now() - lastCheck.current < CHANGE_MIN_GAP_MS) return
                  void runCheck()
                })
                if (typeof off === 'function') unsubscribe = off
              }
            } catch (_error) {
              // Forwarded events are optional; the timer and focus checks still run.
            }
            return () => {
              clearTimeout(first)
              clearInterval(interval)
              window.removeEventListener('focus', onFocusOrVisible)
              document.removeEventListener('visibilitychange', onFocusOrVisible)
              if (unsubscribe !== undefined) unsubscribe()
            }
          }, [runCheck])

          const runUpdate = useCallback(async (item) => {
            const manager = ctx.remote === undefined ? undefined : ctx.remote.pluginManager
            if (manager === undefined || busy !== null) return
            setBusy(item.name)
            setStatus(null)
            try {
              const answer = await manager.updateBundle(item.name, item.to, { registry: item.registry })
              if (!answer.ok) {
                const detail = answer.error === undefined ? '' : answer.error.message
                setStatus({ tone: 'error', text: translate('updateError', { name: item.name, message: detail }) })
                return
              }
              const application = answer.value.result === undefined ? undefined : answer.value.result.application
              if (answer.value.step === 'install' && application !== 'failed' && application !== 'cancelled') {
                const key = application === 'restart-required' ? 'updateRestart' : 'updated'
                setStatus({ tone: application === 'restart-required' ? 'info' : 'ok', text: translate(key, { name: item.name, version: item.to }) })
                setUpdates(previous => previous.filter(entry => entry.name !== item.name))
                return
              }
              const result = answer.value.result
              const pendingBuilds = result === undefined ? undefined : result.pendingBuilds
              if (Array.isArray(pendingBuilds) && pendingBuilds.length > 0) {
                setStatus({ tone: 'error', text: translate('updateNeedsApproval', { name: item.name, version: item.to }) })
                return
              }
              const error = result === undefined ? undefined : result.error
              const code = error === undefined || error === null ? undefined : error.code
              setStatus({
                tone: 'error',
                text: translate('updateFailed', { name: item.name, version: item.to }) + (typeof code === 'string' ? ` (${code})` : ''),
              })
            } catch (error) {
              setStatus({
                tone: 'error',
                text: translate('updateError', { name: item.name, message: error instanceof Error ? error.message : String(error) }),
              })
            } finally {
              setBusy(null)
            }
          }, [busy, translate])

          const openPlugins = useCallback(() => {
            const navigation = ctx.get('pluginNavigation')
            if (navigation !== undefined && typeof navigation.openList === 'function') {
              navigation.openList()
              return
            }
            const layout = ctx.get('layout')
            if (layout !== undefined && typeof layout.selectPanel === 'function') layout.selectPanel('plugins')
          }, [])

          const openBundle = useCallback((name) => {
            const navigation = ctx.get('pluginNavigation')
            if (navigation !== undefined && typeof navigation.openBundle === 'function') navigation.openBundle(name)
          }, [])

          const entryKey = entry => `${entry.name}@${entry.to}`
          const pending = updates.filter(entry => !dismissed.includes(entryKey(entry)))
          const visible = pending.length > 0
          if (!visible && status === null) return null

          const dismiss = () => {
            setDismissed(previous => [...new Set([...previous, ...updates.map(entryKey)])])
            setStatus(null)
          }

          return h('div', {
            role: 'status',
            'aria-live': 'polite',
            'data-update-watch': '',
            style: cardStyle,
          },
            h('style', null, RUNTIME_CSS),
            h('div', { style: headerStyle },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 } },
                h('span', {
                  'aria-hidden': true,
                  style: {
                    display: 'inline-flex', width: 18, height: 18, flex: 'none',
                    color: 'var(--dsw-alias-state-business-primary, #2F6BFF)',
                  },
                }, h('svg', { viewBox: '0 0 36 36', width: 18, height: 18, fill: 'none' },
                  h('path', { d: 'M27.3 11.9A11 11 0 0 0 7.4 15.2', stroke: 'currentColor', strokeWidth: 2.8, strokeLinecap: 'round' }),
                  h('path', { d: 'M7.1 9.8v5.6h5.6', stroke: 'currentColor', strokeWidth: 2.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
                  h('path', { d: 'M8.7 24.1A11 11 0 0 0 28.6 20.8', stroke: 'currentColor', strokeWidth: 2.8, strokeLinecap: 'round' }),
                  h('path', { d: 'M28.9 26.2v-5.6h-5.6', stroke: 'currentColor', strokeWidth: 2.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
                )),
                h('span', { style: titleStyle }, translate('title')),
              ),
              h('button', { type: 'button', className: 'dsh-update-watch-icon', style: iconButtonStyle, 'aria-label': translate('close'), onClick: dismiss }, '×'),
            ),
            pending.length === 0 ? null : h('div', { style: listStyle },
              pending.map(item => h('div', { key: item.name, style: rowStyle, 'data-update-watch-item': item.name },
                h('div', { style: { minWidth: 0, flex: 1 } },
                  h('button', {
                    type: 'button', className: 'dsh-update-watch-name', style: nameButtonStyle,
                    title: translate('openPlugin', { name: item.name }),
                    'aria-label': translate('openPlugin', { name: item.name }),
                    onClick: () => { openBundle(item.name) },
                  }, item.name),
                  h('div', { style: metaStyle }, `${item.from} → ${item.to}`),
                ),
                h('button', {
                  type: 'button', className: 'dsh-update-watch-primary', style: primaryButtonStyle,
                  disabled: busy !== null,
                  'aria-busy': busy === item.name ? 'true' : undefined,
                  'aria-label': translate('updateAria', { name: item.name, version: item.to }),
                  onClick: () => { void runUpdate(item) },
                }, busy === item.name ? translate('updating') : translate('update')),
              )),
            ),
            status === null ? null : h('div', {
              style: {
                fontSize: 12,
                padding: '0 2px',
                color: status.tone === 'error'
                  ? 'var(--dsw-alias-state-error-primary, #dc2626)'
                  : status.tone === 'ok'
                    ? 'var(--dsw-alias-state-business-primary, #2F6BFF)'
                    : 'var(--dsw-alias-label-secondary, rgba(127, 127, 127, 0.95))',
              },
            }, status.text),
            h('div', { style: footerStyle },
              h('button', { type: 'button', className: 'dsh-update-watch-ghost', style: ghostButtonStyle, onClick: openPlugins }, translate('openPlugins')),
              h('button', { type: 'button', className: 'dsh-update-watch-ghost', style: ghostButtonStyle, onClick: dismiss }, translate('dismiss')),
            ),
          )
        }

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'update-watch.notice',
          locale: NS,
        }, UpdateWatchNotice))
      },
    }
  },
})
