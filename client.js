/**
 * Update Watch — browser half.
 *
 * The Plugins page checks npm for newer versions once when it opens (and on
 * Refresh). A long-running page keeps that first answer, so a plugin released
 * while the app is open never shows its Update button. This bundle runs that
 * same check in the background — with a timeout, per-plugin isolation and
 * persisted settings — and raises a floating notice listing each plugin with
 * a newer installable version. Every row offers a direct Update button; the
 * whole notice offers Update all, progress, build-script approval, and
 * links to the plugin's Plugins page.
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
    const { useEffect, useRef, useState } = React
    const ReactDOM = require('react-dom')

    const NS = 'update-watch'
    const VERSION_ENDPOINT = '/update-watch/version'
    const COMPAT_ENDPOINT = '/update-watch/compat'
    const COMPAT_CANDIDATE_ENDPOINT = '/update-watch/compat/candidate'
    const PACKAGE_NAME = 'dsh-update-watch'
    /** First check after startup, so booting and freshly installing stay calm. */
    const STARTUP_DELAY_MS = 2500
    /** Minimum gap between window-focus re-checks. */
    const FOCUS_MIN_GAP_MS = 2 * 60 * 1000
    /** Minimum gap between plugin-change re-checks. */
    const CHANGE_MIN_GAP_MS = 30 * 1000
    /** Debounce for bursty plugin-manager change events. */
    const CHANGE_DEBOUNCE_MS = 1200
    /** Upper bound for one full check, including registry lookups. */
    const CHECK_TIMEOUT_MS = 45 * 1000
    /** Upper bound for one plugin's version lookup, so one hang cannot hold the whole check. */
    const LOOKUP_TIMEOUT_MS = 18 * 1000
    /** How many version listings are asked at once. */
    const LOOKUP_CONCURRENCY = 4
    /** How long a plain success message stays on screen. */
    const SUCCESS_NOTICE_MS = 10000
    /** How long the manual up-to-date message stays on screen. */
    const UP_TO_DATE_NOTICE_MS = 6000
    /** Offered automatic check intervals, in minutes. */
    const INTERVAL_OPTIONS = [5, 10, 30, 60]
    /** LocalStorage keys, all namespaced to this plugin. */
    const SETTINGS_KEY = 'dsh-update-watch:settings:v1'
    const DISMISSED_KEY = 'dsh-update-watch:dismissed:v1'
    /** At most this many dismissed name@version entries are kept. */
    const DISMISSED_LIMIT = 80
    /** Upper bound for the stable-compatibility lookup before offering a plugin update. */
    const CANDIDATE_COMPAT_TIMEOUT_MS = 8 * 1000

    const DEFAULT_SETTINGS = Object.freeze({
      autoCheck: true,
      intervalMinutes: 10,
      includePrereleases: false,
      showHarnessIdle: false,
      showNotice: true,
      showIndicator: true,
    })

    const DICTIONARIES = {
      en: {
        title: 'Plugin updates available',
        titleIdle: 'Update watch',
        countAria: 'Available updates: {count}',
        checking: 'Checking npm…',
        lastChecked: 'Checked at {time}',
        checkNow: 'Check for updates now',
        close: 'Dismiss update notice',
        openPlugins: 'Open Plugins',
        openPlugin: 'Open {name} in Plugins',
        dismiss: 'Dismiss',
        update: 'Update',
        updating: 'Updating…',
        retry: 'Retry',
        updateAll: 'Update all',
        updatingAll: 'Updating {current} of {total}…',
        updateAria: 'Update {name} to {version}',
        approveBuilds: 'Allow build scripts and retry',
        upToDate: 'All plugins are up to date.',
        checkFailed: 'Could not check for updates: {message}',
        updateDone: '{name} updated to {version}.',
        updateRestart: '{name} updated to {version}. Restart DeepSeek Harness to finish.',
        updateRefused: 'DeepSeek Harness refused the update of {name} to {version}.',
        updateRemoveFailed: 'Could not remove {name} {from} before updating.',
        updateKept: '{name} was not updated to {version}; {from} is still installed.',
        updateRestored: '{name} could not be updated to {version}; {from} was restored.',
        updateBroken: '{name} could not be updated to {version} and {from} could not be restored. Reinstall it from Plugins.',
        updateNeedsApproval: '{name} could not finish updating to {version}: its build scripts need approval ({scripts}).',
        updateUnknown: 'Lost track of the {name} update: {message}',
        updateError: 'Could not update {name}: {message}',
        updateAllDone: 'Plugins updated: {count}.',
        updateAllPartial: 'Plugins updated: {count} of {total}.',
        stepChecking: 'Checking npm for {version}…',
        stepRemoving: 'Removing {version}…',
        stepInstalling: 'Installing {version}…',
        stepRestoring: 'Restoring {version}…',
        settingsGroupTitle: 'Update watch',
        settingsAuto: 'Check for plugin updates in the background',
        settingsAutoDesc: 'Shows an Update notice when a plugin installed from npm has a newer version. Nothing installs without your click.',
        settingsInterval: 'How often to check',
        settingsIntervalDesc: 'Runs shortly after startup, on this interval, when the window regains focus, and when plugins change.',
        settingsMinutes: '{count} min',
        settingsPrerelease: 'Include prerelease versions',
        settingsPrereleaseDesc: 'Offer the newest compatible prerelease when it is newer than the latest stable release.',
        settingsCheckNow: 'Check now',
        settingsCheckDesc: 'Ask npm for new versions immediately, even when automatic checks are off.',
        settingsChecking: 'Checking…',
        settingsIdle: 'Not checked yet.',
        settingsFound: 'Available updates: {count}.',
        settingsNone: 'All plugins are up to date.',
        settingsFailed: 'Check failed: {message}',
        settingsDismissed: 'Dismissed updates',
        settingsDismissedDesc: 'Dismissed updates stay hidden until a newer version arrives. Hidden: {count}.',
        settingsResetDismissed: 'Show dismissed updates again',
        titleUpdates: 'Updates available',
        harnessTitle: 'DeepSeek Harness update',
        harnessAvailable: 'DeepSeek Harness{version} is available.',
        harnessDownloading: 'Downloading DeepSeek Harness{version}… {percent}% complete.',
        harnessVerifying: 'Verifying DeepSeek Harness{version}…',
        harnessInstalling: 'Installing DeepSeek Harness{version}…',
        harnessReady: 'DeepSeek Harness{version} is ready to install.',
        harnessError: 'The DeepSeek Harness update failed. Open the updater for details.',
        harnessConfiguration: 'DeepSeek Harness updates are paused. Open the updater for details.',
        harnessStatusFailed: 'DeepSeek Harness update status is unavailable.',
        harnessOpenUpdater: 'Open updater',
        harnessOpening: 'Opening updater…',
        harnessChannel: 'Update channel: {channel}',
        channelStable: 'Stable',
        channelDevelop: 'Development',
        channelNightly: 'Nightly',
        channelRowTitle: 'Update channel',
        channelRowDesc: 'Stable is suitable for everyday use. Development offers early access to new features but may be unstable.',
        channelStableCheck: 'Stable compatibility',
        channelStableChecking: 'Checking plugin compatibility with Stable…',
        channelStableOk: 'All enabled plugins support Stable {version}.',
        channelStableBlocked: '{count} enabled plugin(s) do not support Stable {version}.',
        channelStableFailed: 'Could not check Stable compatibility: {message}',
        channelStableUnknown: 'Stable compatibility has not been checked yet.',
        channelCheckAgain: 'Check again',
        channelCheckingTarget: 'Checking plugin compatibility with {channel}…',
        channelWarnTitle: 'Switch to {channel}?',
        channelWarnBody: '{count} enabled plugin(s) do not support {channel} {version}. They would be disabled when DeepSeek Harness runs that build:',
        channelWarnUnverifiedTitle: 'Plugin compatibility could not be verified',
        channelWarnUnverifiedBody: 'Could not check enabled plugins against {channel}: {message}',
        channelWarnSwitchAnyway: 'Switch anyway',
        channelWarnCancel: 'Cancel',
        channelApplying: 'Switching…',
        channelApplied: 'Update channel changed to {channel}.',
        channelSwitchFailed: 'Could not change the update channel: {message}',
        channelUnavailable: 'Unavailable',
        channelError: 'Could not apply update settings. Open the desktop update indicator for details.',
        channelReasonSave: 'Could not save',
        channelReasonUncertain: 'Settings save outcome is unknown',
        channelReasonFormat: 'Invalid settings file',
        channelReasonPermission: 'Permission denied',
        channelReasonApply: 'Could not apply the update settings',
        channelReasonCleanup: 'Could not discard the previous update',
        channelReasonConfiguration: 'Settings file error; updates are paused',
        harnessCheckError: 'Could not check for DeepSeek Harness updates. Open the updater for details.',
        harnessIdle: 'No DeepSeek Harness update is pending.',
        harnessChecking: 'Checking for DeepSeek Harness updates…',
        indicatorLabel: 'Updates available: {count}',
        indicatorLabelStatus: 'Update status available',
        settingsShowNotice: 'Show the floating update notice',
        settingsShowNoticeDesc: 'When off, updates are only indicated by the small update icon.',
        settingsShowIndicator: 'Show a small update icon when the notice is hidden',
        settingsShowIndicatorDesc: 'The icon appears while updates are waiting and opens the notice when clicked.',
        settingsHarnessIdle: 'Show idle and checking Harness states',
        settingsHarnessIdleDesc: 'Debugging option: keep the DeepSeek Harness updater row visible while it is idle or checking.',
        summary: 'Background plugin update checks and version status.',
        versionTitle: 'Version information',
        versionRailTitle: 'Latest release',
        versionCheck: 'Check again',
        versionChecking: 'Checking…',
        versionUpToDate: 'Up to date',
        versionAvailable: 'Update available: {version}',
        versionAhead: 'Ahead of npm',
        versionAheadDetail: 'This local copy ({current}) is newer than the latest release ({latest}).',
        versionUnpublished: 'Not published on npm',
        versionUnpublishedDetail: 'There is no release to compare with this build.',
        versionUnreachable: 'Couldn’t check for updates',
        versionUnreachableDetail: 'The npm registry could not be reached. Try again later.',
        versionUnknown: 'Couldn’t compare versions',
        versionUnknownDetail: 'Installed {current}, latest {latest}.',
        versionLastChecked: 'Last checked at {time}',
        versionCurrent: 'Current version',
        versionLatest: 'Latest version',
        versionRelease: 'View release',
        versionLinkedNote: 'This copy is linked from a local folder. Update its git checkout to pick up a new release.',
      },
      zh: {
        title: '有可用的插件更新',
        titleIdle: '更新监视',
        countAria: '可用更新：{count}',
        checking: '正在检查 npm…',
        lastChecked: '上次检查 {time}',
        checkNow: '立即检查更新',
        close: '关闭更新提示',
        openPlugins: '打开插件页',
        openPlugin: '在插件页打开 {name}',
        dismiss: '不再提示',
        update: '更新',
        updating: '更新中…',
        retry: '重试',
        updateAll: '全部更新',
        updatingAll: '正在更新 {current}/{total}…',
        updateAria: '将 {name} 更新到 {version}',
        approveBuilds: '允许构建脚本并重试',
        upToDate: '所有插件均已是最新版本。',
        checkFailed: '无法检查更新：{message}',
        updateDone: '{name} 已更新到 {version}。',
        updateRestart: '{name} 已更新到 {version}，重启 DeepSeek Harness 后生效。',
        updateRefused: 'DeepSeek Harness 拒绝了将 {name} 更新到 {version}。',
        updateRemoveFailed: '更新前无法移除 {name} {from}。',
        updateKept: '{name} 未能更新到 {version}，仍保留 {from}。',
        updateRestored: '{name} 未能更新到 {version}，已恢复 {from}。',
        updateBroken: '{name} 未能更新到 {version}，且无法恢复 {from}。请在插件页重新安装。',
        updateNeedsApproval: '{name} 未能完成到 {version} 的更新：需要批准其构建脚本（{scripts}）。',
        updateUnknown: '无法确定 {name} 的更新结果：{message}',
        updateError: '无法更新 {name}：{message}',
        updateAllDone: '已更新 {count} 个插件。',
        updateAllPartial: '已更新 {count}/{total} 个插件。',
        stepChecking: '正在向 npm 查询 {version}…',
        stepRemoving: '正在移除 {version}…',
        stepInstalling: '正在安装 {version}…',
        stepRestoring: '正在恢复 {version}…',
        settingsGroupTitle: '更新监视',
        settingsAuto: '后台检查插件更新',
        settingsAutoDesc: '当从 npm 安装的插件有新版本时显示更新提示；只有点击后才会安装。',
        settingsInterval: '检查频率',
        settingsIntervalDesc: '启动后、按此间隔、窗口重新获得焦点以及插件变化时检查。',
        settingsMinutes: '{count} 分钟',
        settingsPrerelease: '包含预发布版本',
        settingsPrereleaseDesc: '当最新的兼容预发布版本高于稳定版时，提供该版本。',
        settingsCheckNow: '立即检查',
        settingsCheckDesc: '即使关闭自动检查，也立即向 npm 查询新版本。',
        settingsChecking: '检查中…',
        settingsIdle: '尚未检查。',
        settingsFound: '可用更新：{count} 个。',
        settingsNone: '所有插件均已是最新版本。',
        settingsFailed: '检查失败：{message}',
        settingsDismissed: '已忽略的更新',
        settingsDismissedDesc: '已忽略的更新会保持隐藏，直到出现更新版本。已隐藏：{count} 个。',
        settingsResetDismissed: '重新显示已忽略的更新',
        titleUpdates: '有可用的更新',
        harnessTitle: 'DeepSeek Harness 更新',
        harnessAvailable: 'DeepSeek Harness{version} 可更新。',
        harnessDownloading: '正在下载 DeepSeek Harness{version}… 已完成 {percent}%。',
        harnessVerifying: '正在校验 DeepSeek Harness{version}…',
        harnessInstalling: '正在安装 DeepSeek Harness{version}…',
        harnessReady: 'DeepSeek Harness{version} 已准备好安装。',
        harnessError: 'DeepSeek Harness 更新失败。打开更新器查看详情。',
        harnessConfiguration: 'DeepSeek Harness 更新已暂停。打开更新器查看详情。',
        harnessStatusFailed: '无法获取 DeepSeek Harness 更新状态。',
        harnessOpenUpdater: '打开更新器',
        harnessOpening: '正在打开更新器…',
        harnessChannel: '更新渠道：{channel}',
        channelStable: '正式版',
        channelDevelop: '开发版',
        channelNightly: '每日构建',
        channelRowTitle: '更新渠道',
        channelRowDesc: '稳定版适合日常使用。开发版可提前体验新功能，但可能不稳定。',
        channelStableCheck: '稳定版兼容性',
        channelStableChecking: '正在检查插件与稳定版的兼容性…',
        channelStableOk: '所有已启用的插件均支持稳定版 {version}。',
        channelStableBlocked: '{count} 个已启用插件不支持稳定版 {version}。',
        channelStableFailed: '无法检查稳定版兼容性：{message}',
        channelStableUnknown: '尚未检查稳定版兼容性。',
        channelCheckAgain: '重新检查',
        channelCheckingTarget: '正在检查插件与{channel}的兼容性…',
        channelWarnTitle: '仍要切换到{channel}吗？',
        channelWarnBody: '{count} 个已启用插件不支持{channel} {version}。DeepSeek Harness 运行该构建时它们将被禁用：',
        channelWarnUnverifiedTitle: '无法验证插件兼容性',
        channelWarnUnverifiedBody: '无法对照{channel}检查已启用的插件：{message}',
        channelWarnSwitchAnyway: '仍然切换',
        channelWarnCancel: '取消',
        channelApplying: '正在切换…',
        channelApplied: '更新渠道已切换为{channel}。',
        channelSwitchFailed: '无法更改更新渠道：{message}',
        channelUnavailable: '不可用',
        channelError: '无法应用更新设置。打开桌面更新指示器查看详情。',
        channelReasonSave: '无法保存',
        channelReasonUncertain: '设置保存结果未知',
        channelReasonFormat: '设置文件无效',
        channelReasonPermission: '权限被拒绝',
        channelReasonApply: '无法应用更新设置',
        channelReasonCleanup: '无法丢弃之前的更新',
        channelReasonConfiguration: '设置文件错误；更新已暂停',
        harnessCheckError: '无法检查 DeepSeek Harness 更新。打开更新器查看详情。',
        harnessIdle: '当前没有待处理的 DeepSeek Harness 更新。',
        harnessChecking: '正在检查 DeepSeek Harness 更新…',
        indicatorLabel: '可用更新：{count}',
        indicatorLabelStatus: '有更新状态可查看',
        settingsShowNotice: '显示浮动更新提示',
        settingsShowNoticeDesc: '关闭后仅通过小更新图标提示更新。',
        settingsShowIndicator: '提示隐藏时显示小更新图标',
        settingsShowIndicatorDesc: '有更新等待时显示图标，点击可打开提示。',
        settingsHarnessIdle: '显示空闲/检查中的 Harness 状态',
        settingsHarnessIdleDesc: '调试选项：当 DeepSeek Harness 更新器处于空闲或检查状态时也显示其状态行。',
        summary: '后台插件更新检查与版本状态。',
        versionTitle: '版本信息',
        versionRailTitle: '最新发布',
        versionCheck: '重新检查',
        versionChecking: '正在检查…',
        versionUpToDate: '已是最新版本',
        versionAvailable: '有新版本：{version}',
        versionAhead: '领先于 npm 版本',
        versionAheadDetail: '本地副本（{current}）比最新发布版本（{latest}）更新。',
        versionUnpublished: '尚未发布到 npm',
        versionUnpublishedDetail: '没有可与此构建比较的发布版本。',
        versionUnreachable: '无法检查更新',
        versionUnreachableDetail: '无法连接 npm registry，请稍后重试。',
        versionUnknown: '无法比较版本',
        versionUnknownDetail: '已安装 {current}，最新 {latest}。',
        versionLastChecked: '上次检查于 {time}',
        versionCurrent: '当前版本',
        versionLatest: '最新版本',
        versionRelease: '查看发布',
        versionLinkedNote: '此副本从本地文件夹链接。请更新其 git 检出以获取新版本。',
      },
    }

    /** Read localStorage, or undefined when the browser denies it. */
    function storageArea() {
      try {
        return typeof window !== 'undefined' && window.localStorage ? window.localStorage : undefined
      } catch (_error) {
        return undefined
      }
    }

    function readJSON(key, fallback) {
      const area = storageArea()
      if (area === undefined) return fallback
      try {
        const raw = area.getItem(key)
        return raw === null || raw === undefined ? fallback : JSON.parse(raw)
      } catch (_error) {
        return fallback
      }
    }

    function writeJSON(key, value) {
      const area = storageArea()
      if (area === undefined) return
      try {
        area.setItem(key, JSON.stringify(value))
      } catch (_error) {
        // Quota or privacy-mode failures leave the in-memory state intact.
      }
    }

    /** Coerce stored settings into the supported shape. */
    function normalizeSettings(value) {
      const settings = { ...DEFAULT_SETTINGS }
      if (value !== null && typeof value === 'object') {
        if (typeof value.autoCheck === 'boolean') settings.autoCheck = value.autoCheck
        if (typeof value.intervalMinutes === 'number' && INTERVAL_OPTIONS.includes(value.intervalMinutes)) {
          settings.intervalMinutes = value.intervalMinutes
        }
        if (typeof value.includePrereleases === 'boolean') settings.includePrereleases = value.includePrereleases
        if (typeof value.showHarnessIdle === 'boolean') settings.showHarnessIdle = value.showHarnessIdle
        if (typeof value.showNotice === 'boolean') settings.showNotice = value.showNotice
        if (typeof value.showIndicator === 'boolean') settings.showIndicator = value.showIndicator
      }
      return settings
    }

    function readSettings() {
      return normalizeSettings(readJSON(SETTINGS_KEY, undefined))
    }

    function sameSettings(left, right) {
      return left.autoCheck === right.autoCheck
        && left.intervalMinutes === right.intervalMinutes
        && left.includePrereleases === right.includePrereleases
        && left.showHarnessIdle === right.showHarnessIdle
        && left.showNotice === right.showNotice
        && left.showIndicator === right.showIndicator
    }

    /** Read remembered dismissals as a plain name -> dismissed-version map. */
    function readDismissed() {
      const raw = readJSON(DISMISSED_KEY, {})
      const dismissed = {}
      if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [name, version] of Object.entries(raw)) {
          if (typeof name === 'string' && typeof version === 'string') dismissed[name] = version
        }
      }
      return dismissed
    }

    function sameDismissed(left, right) {
      const leftKeys = Object.keys(left)
      const rightKeys = Object.keys(right)
      if (leftKeys.length !== rightKeys.length) return false
      return leftKeys.every(key => left[key] === right[key])
    }

    function trimDismissed(dismissed) {
      const entries = Object.entries(dismissed)
      if (entries.length <= DISMISSED_LIMIT) return dismissed
      return Object.fromEntries(entries.slice(entries.length - DISMISSED_LIMIT))
    }

    function errorMessage(error, fallback) {
      if (error === undefined || error === null) return fallback === undefined ? 'unknown error' : fallback
      if (typeof error === 'string') return error === '' ? (fallback === undefined ? 'unknown error' : fallback) : error
      if (typeof error.message === 'string' && error.message !== '') return error.message
      return String(error)
    }

    function truncate(text, max) {
      if (typeof text !== 'string') return ''
      const flat = text.replace(/\s+/g, ' ').trim()
      return flat.length <= max ? flat : flat.slice(0, max - 1) + '…'
    }

    /** Whether a listed version can replace the installed copy (mirrors the Plugins page). */
    function installable(version) {
      return version !== undefined && version !== null
        && version.bundle === true
        && version.incompatible === undefined
    }

    /** The newest version an update offers: bundle, compatible, stable and not deprecated. */
    function updateCandidates(list, includePrereleases) {
      if (list === undefined || list === null || list.status !== 'listed' || !Array.isArray(list.versions)) return undefined
      const candidates = list.versions.filter(version =>
        installable(version)
        && version.deprecated === undefined
        && (includePrereleases === true || !version.prerelease))
      return candidates.length === 0 ? undefined : candidates
    }

    /** The newest version an update offers: bundle, compatible, stable and not deprecated. */
    function updateCandidate(list, includePrereleases) {
      const candidates = updateCandidates(list, includePrereleases)
      return candidates === undefined ? undefined : candidates[0]
    }

    function failedChange(change) {
      return change !== undefined && change !== null
        && (change.application === 'failed' || change.application === 'cancelled')
    }

    /** The build scripts a failed target installation left pending, when retrying can fix it. */
    function pendingUpdateBuilds(result) {
      if (result === undefined || result === null || result.step !== 'install') return []
      if (!failedChange(result.result)) return []
      if (result.restore !== undefined && failedChange(result.restore)) return []
      const builds = result.result.pendingBuilds
      return Array.isArray(builds) ? builds.filter(entry => typeof entry === 'string' && entry !== '') : []
    }

    /** A short, readable failure detail from a ManagementError. */
    function changeReason(change) {
      if (change === undefined || change === null) return ''
      const error = change.error
      if (error === undefined || error === null || typeof error !== 'object') return ''
      const code = typeof error.code === 'string' ? error.code : ''
      const diagnostic = typeof error.diagnostic === 'string'
        ? truncate(error.diagnostic.split('\n').find(line => line.trim() !== '') ?? '', 160)
        : ''
      if (code !== '' && diagnostic !== '') return code + ': ' + diagnostic
      if (diagnostic !== '') return diagnostic
      return code
    }

    /**
     * Turn one Host update answer into the outcome the notice shows.
     * @param result - the Host's PluginUpdateResult.
     * @param item - the offered update (name, from, to).
     * @returns tone, dictionary key/params, optional detail and the suggested action.
     */
    function outcomeOfUpdate(result, item) {
      const name = item.name
      const from = item.from
      const to = item.to
      if (result === undefined || result === null) {
        return { tone: 'error', key: 'updateUnknown', params: { name, message: 'no answer' }, action: 'retry' }
      }
      const change = result.result
      const reason = changeReason(change)
      const withDetail = (outcome, detail) => detail === '' ? outcome : { ...outcome, detail }
      if (result.step === 'check') {
        return withDetail({ tone: 'error', key: 'updateRefused', params: { name, version: to }, action: 'retry' }, reason)
      }
      if (result.step === 'remove') {
        return withDetail({ tone: 'error', key: 'updateRemoveFailed', params: { name, from }, action: 'retry' }, reason)
      }
      if (!failedChange(change)) {
        if (change !== undefined && change !== null && change.application === 'restart-required') {
          return { tone: 'warn', key: 'updateRestart', params: { name, version: to } }
        }
        return { tone: 'ok', key: 'updateDone', params: { name, version: to } }
      }
      const pendingBuilds = pendingUpdateBuilds(result)
      if (pendingBuilds.length > 0) {
        return {
          tone: 'error',
          key: 'updateNeedsApproval',
          params: { name, version: to, scripts: pendingBuilds.join(', ') },
          action: 'approve',
          pendingBuilds,
        }
      }
      if (result.restore === undefined) {
        return withDetail({ tone: 'error', key: 'updateKept', params: { name, version: to, from }, action: 'retry' }, reason)
      }
      if (failedChange(result.restore)) {
        return { tone: 'error', key: 'updateBroken', params: { name, version: to, from }, action: 'openPlugins' }
      }
      return withDetail({ tone: 'error', key: 'updateRestored', params: { name, version: to, from }, action: 'retry' }, reason)
    }

    /** The updates the notice shows, after remembered dismissals; a revealed notice shows all. */
    function visibleUpdates(state) {
      if (state.revealed === true) return state.updates
      const dismissed = state.dismissed === undefined ? {} : state.dismissed
      const muted = state.muted === undefined ? {} : state.muted
      return state.updates.filter(item => dismissed[item.name] !== item.to
        && muted[item.name + '@' + item.to] !== true)
    }

    /** The Desktop preload carrier; absent in a Web browser. */
    function desktopCarrier() {
      try {
        const scope = typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : undefined
        if (scope === undefined || scope === null) return undefined
        const carrier = scope.dshDesktop
        if (carrier === undefined || carrier === null || carrier.protocolVersion !== 1) return undefined
        return carrier
      } catch (_error) {
        return undefined
      }
    }

    /** The Desktop updater's read/open bridge, when this is the Desktop app. */
    function desktopUpdatesBridge() {
      const carrier = desktopCarrier()
      const updates = carrier === undefined || carrier.updates === undefined ? undefined : carrier.updates
      if (updates === undefined || updates === null) return undefined
      if (typeof updates.status !== 'function' || typeof updates.subscribe !== 'function' || typeof updates.open !== 'function') return undefined
      return updates
    }

    /** The Desktop updater's channel read bridge, when available. */
    function desktopChannelsBridge() {
      const carrier = desktopCarrier()
      const channels = carrier === undefined || carrier.updates === undefined || carrier.updates === null
        ? undefined : carrier.updates.channels
      if (channels === undefined || channels === null) return undefined
      if (typeof channels.get !== 'function' || typeof channels.subscribe !== 'function') return undefined
      return channels
    }

    /** Read the Host compatibility report for one channel. */
    async function fetchCompatibilityReport(channel, refresh) {
      const path = COMPAT_ENDPOINT + '?channel=' + encodeURIComponent(channel) + (refresh ? '&refresh=1' : '')
      const response = await fetch(path, { headers: { accept: 'application/json' } })
      if (!response.ok) throw new Error('HTTP ' + response.status)
      return response.json()
    }

    /** Ask the Host whether one registry candidate accepts the current Stable build. */
    async function checkCandidateAgainstStable(name, version, registry) {
      const query = 'name=' + encodeURIComponent(name) + '&version=' + encodeURIComponent(version)
        + (typeof registry === 'string' && registry !== '' ? '&registry=' + encodeURIComponent(registry) : '')
      const response = await fetch(COMPAT_CANDIDATE_ENDPOINT + '?' + query, { headers: { accept: 'application/json' } })
      if (!response.ok) throw new Error('HTTP ' + response.status)
      return response.json()
    }

    /** Only a positive incompatibility hides a candidate; an unverified check leaves it offered. */
    async function candidateAcceptsStable(name, version, registry, settings) {
      const check = typeof settings.candidateCheck === 'function' ? settings.candidateCheck : checkCandidateAgainstStable
      const timeoutMs = typeof settings.candidateCheckTimeoutMs === 'number' && settings.candidateCheckTimeoutMs > 0
        ? settings.candidateCheckTimeoutMs : CANDIDATE_COMPAT_TIMEOUT_MS
      try {
        const result = await raceTimeout(Promise.resolve().then(() => check(name, version, registry)), timeoutMs)
        return !(result !== null && typeof result === 'object' && result.status === 'ok' && result.compatible === false)
      } catch {
        return true
      }
    }

    function harnessSignature(harness) {
      if (harness === undefined || harness === null) return ''
      const presentation = harness.presentation
      if (presentation !== undefined && presentation !== null) {
        const phase = typeof presentation.phase === 'string' ? presentation.phase : ''
        const version = typeof presentation.version === 'string' ? presentation.version : ''
        const failure = typeof presentation.failure === 'string' ? presentation.failure : ''
        const configuration = typeof presentation.configurationError === 'string' ? presentation.configurationError : ''
        return phase + '|' + version + '|' + failure + '|' + configuration
      }
      return harness.failed === true ? 'failed' : ''
    }

    /** Whether the Harness updater has a state worth reporting; idle and checking only with includeIdle. */
    function harnessReported(harness, includeIdle) {
      if (harness === undefined || harness === null) return false
      const presentation = harness.presentation
      if (presentation !== undefined && presentation !== null) {
        if (presentation.configurationError !== undefined) return true
        if (presentation.phase === 'idle' || presentation.phase === 'checking') return includeIdle === true
        return true
      }
      return harness.failed === true
    }

    /** Whether the Harness updater state deserves a row in the notice right now. */
    function harnessShown(state) {
      const includeIdle = state.settings !== undefined && state.settings !== null && state.settings.showHarnessIdle === true
      if (!harnessReported(state.harness, includeIdle)) return false
      const signature = harnessSignature(state.harness)
      if (signature === '') return false
      if (state.revealed === true) return true
      return signature !== state.harnessMuted
    }

    /** Whether the Harness state alone should make the floating notice appear. */
    function harnessAttention(state) {
      if (!harnessShown(state)) return false
      const presentation = state.harness.presentation
      return presentation !== undefined && presentation !== null
    }

    /** Whether the Harness state represents an available or progressing update. */
    function harnessCountsAsUpdate(harness) {
      if (harness === undefined || harness === null) return false
      const presentation = harness.presentation
      if (presentation === undefined || presentation === null) return false
      if (presentation.configurationError !== undefined) return false
      return presentation.phase === 'available' || presentation.phase === 'ready'
        || presentation.phase === 'downloading' || presentation.phase === 'verifying'
        || presentation.phase === 'installing'
    }

    /** The localized line describing the Harness updater state. */
    function harnessMessage(harness, translate) {
      if (harness === undefined || harness === null) return ''
      const presentation = harness.presentation
      if (presentation !== undefined && presentation !== null) {
        if (presentation.configurationError !== undefined) return translate('harnessConfiguration')
        const version = typeof presentation.version === 'string' && presentation.version !== ''
          ? ' ' + presentation.version : ''
        const rawPercent = typeof presentation.percent === 'number' && Number.isFinite(presentation.percent)
          ? Math.max(0, Math.min(100, Math.round(presentation.percent))) : 0
        switch (presentation.phase) {
          case 'idle': return translate('harnessIdle')
          case 'checking': return translate('harnessChecking')
          case 'available': return translate('harnessAvailable', { version })
          case 'downloading': return translate('harnessDownloading', { version, percent: String(rawPercent) })
          case 'verifying': return translate('harnessVerifying', { version })
          case 'installing': return translate('harnessInstalling', { version })
          case 'ready': return translate('harnessReady', { version })
          case 'error': {
            const failure = typeof presentation.failure === 'string' ? presentation.failure : ''
            return failure === 'check' || failure === 'check-network'
              ? translate('harnessCheckError') : translate('harnessError')
          }
          default: return ''
        }
      }
      return harness.failed === true ? translate('harnessStatusFailed') : ''
    }

    /** The active Desktop update channel, as a row caption, when known. */
    function harnessChannel(harness, translate) {
      if (harness === undefined || harness === null) return ''
      const channelState = harness.channel
      if (channelState === undefined || channelState === null) return ''
      const channel = channelState.channel
      if (channel !== 'stable' && channel !== 'develop' && channel !== 'nightly') return ''
      const key = channel === 'stable' ? 'channelStable' : channel === 'develop' ? 'channelDevelop' : 'channelNightly'
      return translate('harnessChannel', { channel: translate(key) })
    }

    function stepText(step, item, translate) {
      switch (step) {
        case 'checking': return translate('stepChecking', { version: item.to })
        case 'removing': return translate('stepRemoving', { version: item.from })
        case 'installing': return translate('stepInstalling', { version: item.to })
        case 'restoring': return translate('stepRestoring', { version: item.from })
        default: return ''
      }
    }

    function newRequestId() {
      try {
        if (typeof crypto !== 'undefined' && crypto !== null && typeof crypto.randomUUID === 'function') {
          return crypto.randomUUID()
        }
      } catch (_error) {
        // Fall through to a local id.
      }
      return 'update-watch-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
    }

    /**
     * Read every installed registry bundle and collect the newer versions.
     * Per-bundle failures are isolated: they are reported in failedNames so
     * the caller can keep a previously found update instead of dropping it.
     * @param manager - the Host pluginManager remote.
     * @param options - includePrereleases, an AbortSignal and the lookup concurrency.
     * @returns updates, failedNames, targetVersions and did total checks.
     */
    async function findUpdates(manager, options) {
      const settings = options === undefined || options === null ? {} : options
      const includePrereleases = settings.includePrereleases === true
      const signal = settings.signal
      const concurrency = typeof settings.concurrency === 'number' && settings.concurrency > 0
        ? Math.floor(settings.concurrency) : LOOKUP_CONCURRENCY
      const lookupTimeoutMs = typeof settings.lookupTimeoutMs === 'number' && settings.lookupTimeoutMs > 0
        ? settings.lookupTimeoutMs : LOOKUP_TIMEOUT_MS
      const answer = await manager.listBundles({})
      if (answer === undefined || answer === null || answer.ok !== true) {
        const message = answer !== undefined && answer !== null && answer.error !== undefined && answer.error !== null
          ? errorMessage(answer.error.message, 'bundle inventory unavailable')
          : 'bundle inventory unavailable'
        const error = new Error(message)
        error.code = 'inventory'
        throw error
      }
      const bundles = Array.isArray(answer.value) ? answer.value : []
      const targets = bundles.filter(bundle =>
        bundle !== undefined && bundle !== null
        && bundle.installed === true
        && bundle.official !== true
        && bundle.update === 'registry'
        && typeof bundle.version === 'string')
      const targetVersions = {}
      for (const bundle of targets) targetVersions[bundle.name] = bundle.version
      const updates = []
      const failedNames = []
      let next = 0
      const worker = async () => {
        for (;;) {
          if (signal !== undefined && signal.aborted) {
            const error = new Error('Update check aborted')
            error.name = 'AbortError'
            throw error
          }
          const index = next
          next += 1
          if (index >= targets.length) return
          const bundle = targets[index]
          const lookupController = typeof AbortController === 'function' ? new AbortController() : undefined
          let detachAbort
          if (lookupController !== undefined && signal !== undefined) {
            if (signal.aborted) {
              lookupController.abort()
            } else if (typeof signal.addEventListener === 'function') {
              const onAbort = () => { lookupController.abort() }
              signal.addEventListener('abort', onAbort, { once: true })
              detachAbort = () => {
                if (typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', onAbort)
              }
            }
          }
          const lookupSignal = lookupController !== undefined ? lookupController.signal : signal
          try {
            const listed = await raceTimeout(
              manager.listVersions(bundle.name, {}, lookupSignal),
              lookupTimeoutMs,
              () => { if (lookupController !== undefined) lookupController.abort() },
            )
            if (signal !== undefined && signal.aborted) {
              const error = new Error('Update check aborted')
              error.name = 'AbortError'
              throw error
            }
            if (listed === undefined || listed === null || listed.ok !== true) {
              failedNames.push(bundle.name)
              continue
            }
            const candidates = updateCandidates(listed.value, includePrereleases)
            if (candidates === undefined) continue
            let candidate
            for (const option of candidates.slice(0, 3)) {
              if (await candidateAcceptsStable(bundle.name, option.version, listed.value.registry, settings)) {
                candidate = option
                break
              }
            }
            if (candidate === undefined || candidate.version === bundle.version) continue
            updates.push({
              name: bundle.name,
              from: bundle.version,
              to: candidate.version,
              registry: listed.value !== undefined && listed.value !== null ? listed.value.registry : undefined,
              title: bundle.meta !== undefined && bundle.meta !== null ? bundle.meta.title : undefined,
            })
          } catch (error) {
            if (signal !== undefined && signal.aborted) throw error
            failedNames.push(bundle.name)
          } finally {
            if (detachAbort !== undefined) detachAbort()
          }
        }
      }
      const workers = Array.from({ length: Math.min(concurrency, targets.length) }, () => worker())
      await Promise.all(workers)
      updates.sort((left, right) => left.name.localeCompare(right.name))
      return { updates, failedNames, targetVersions, total: targets.length }
    }

    /** Reject when a promise misses its deadline, clearing the timer either way. */
    function raceTimeout(promise, timeoutMs, onTimeout) {
      let timer
      const timeout = new Promise((_resolve, reject) => {
        timer = setTimeout(() => {
          try {
            if (typeof onTimeout === 'function') onTimeout()
          } catch (_error) { /* The request may already be settled. */ }
          reject(new Error('Version lookup timed out'))
        }, timeoutMs)
      })
      return Promise.race([promise, timeout]).finally(() => { clearTimeout(timer) })
    }

    async function checkWithTimeout(manager, options, timeoutMs, externalController) {
      const controller = externalController !== undefined
        ? externalController
        : typeof AbortController === 'function' ? new AbortController() : undefined
      let timer
      const work = findUpdates(manager, {
        ...options,
        ...controller === undefined ? {} : { signal: controller.signal },
      })
      const timeout = new Promise((_resolve, reject) => {
        timer = setTimeout(() => {
          if (controller !== undefined) controller.abort()
          reject(new Error('Timed out asking npm for plugin versions'))
        }, timeoutMs)
      })
      try {
        return await Promise.race([work, timeout])
      } finally {
        clearTimeout(timer)
      }
    }

    /**
     * One controller owns the background check loop, the offered updates, the
     * update in flight and the persisted settings; both the notice and the
     * Settings card read and drive it, so they always agree.
     */
    function createWatchController(ctx) {
      function getManager() {
        try {
          const remote = ctx.remote
          return remote === undefined || remote === null ? undefined : remote.pluginManager
        } catch (_error) {
          return undefined
        }
      }

      let state = {
        updates: [],
        rows: {},
        notice: null,
        settings: readSettings(),
        dismissed: readDismissed(),
        muted: {},
        harness: null,
        harnessMuted: undefined,
        revealed: false,
        checking: false,
        lastCheckedAt: null,
        checkError: null,
        busy: null,
        batch: null,
      }
      const listeners = new Set()
      let disposed = false
      let started = false
      let cleanup
      let inFlight = false
      let queuedCheck
      let checkRunId = 0
      let lastCheckStartedAt = 0
      let intervalTimer
      let startupTimer
      let followupTimer
      let noticeTimer
      let changeTimer
      let pendingAfterBatch
      let activeCheckAbort
      const activeRequests = new Map()
      /** Recently finished names -> target version, so a stale inventory read cannot re-add them. */
      const recentlyUpdated = new Map()

      function getState() { return state }

      function subscribe(listener) {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      }

      function setState(patch) {
        if (disposed) return
        state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }
        for (const listener of [...listeners]) {
          try { listener() } catch (_error) { /* A broken listener must not stop others. */ }
        }
      }

      function patchHarness(patch) {
        if (disposed) return
        const current = state.harness === undefined || state.harness === null
          ? { presentation: undefined, failed: false, opening: false, channel: undefined }
          : state.harness
        setState({ harness: { ...current, ...patch } })
      }

      function clearNoticeTimer() {
        if (noticeTimer !== undefined) { clearTimeout(noticeTimer); noticeTimer = undefined }
      }

      function setNotice(notice, autoDismissMs) {
        clearNoticeTimer()
        setState({ notice })
        if (notice !== null && typeof autoDismissMs === 'number' && autoDismissMs > 0) {
          noticeTimer = setTimeout(() => {
            noticeTimer = undefined
            if (!disposed) setState({ notice: null })
          }, autoDismissMs)
        }
      }

      function scheduleFollowupCheck(delayMs, options) {
        if (disposed) return
        if (state.batch !== null) {
          pendingAfterBatch = options
          return
        }
        if (followupTimer !== undefined) clearTimeout(followupTimer)
        followupTimer = setTimeout(() => {
          followupTimer = undefined
          if (!disposed) void runCheck(options)
        }, Math.max(0, delayMs))
      }

      function rescheduleInterval() {
        if (intervalTimer !== undefined) {
          clearInterval(intervalTimer)
          intervalTimer = undefined
        }
        if (disposed || !started || !state.settings.autoCheck) return
        intervalTimer = setInterval(() => {
          if (!disposed) void runCheck({ reason: 'interval' })
        }, state.settings.intervalMinutes * 60 * 1000)
      }

      function syncSettingsFromStore() {
        const next = readSettings()
        if (sameSettings(state.settings, next)) return
        setState({ settings: next })
        rescheduleInterval()
      }

      function syncDismissedFromStore() {
        const next = readDismissed()
        if (sameDismissed(state.dismissed, next)) return
        setState({ dismissed: next })
      }

      function onUpdateState(progress) {
        if (disposed || progress === undefined || progress === null || typeof progress.requestId !== 'string') return
        const name = activeRequests.get(progress.requestId)
        if (name === undefined) return
        const row = state.rows[name]
        if (row === undefined || row.phase !== 'running') return
        const step = typeof progress.step === 'string' ? progress.step : ''
        if (step === '' || row.steps.includes(step)) return
        setState({ rows: { ...state.rows, [name]: { ...row, steps: [...row.steps, step] } } })
      }

      function applyCheckResult(result) {
        const now = Date.now()
        for (const [name, entry] of recentlyUpdated) {
          if (now - entry.at > 15000) recentlyUpdated.delete(name)
        }
        const fresh = Array.isArray(result.updates)
          ? result.updates.filter(entry => {
            const recent = recentlyUpdated.get(entry.name)
            return recent === undefined || recent.to !== entry.to
          })
          : []
        const next = fresh
        const failedNames = Array.isArray(result.failedNames) ? result.failedNames : []
        const targetVersions = result.targetVersions === undefined ? {} : result.targetVersions
        for (const previous of state.updates) {
          if (next.some(entry => entry.name === previous.name)) continue
          if (failedNames.includes(previous.name) && targetVersions[previous.name] === previous.from) {
            next.push(previous)
          }
        }
        next.sort((left, right) => left.name.localeCompare(right.name))
        const rows = {}
        for (const item of next) {
          const row = state.rows[item.name]
          if (row !== undefined && row.target !== undefined
            && row.target.from === item.from && row.target.to === item.to) rows[item.name] = row
        }
        setState({ updates: next, rows })
      }

      /** Abandon an in-flight check without applying its answer. */
      function cancelCheck() {
        if (activeCheckAbort !== undefined) { activeCheckAbort.abort(); activeCheckAbort = undefined }
        checkRunId += 1
        inFlight = false
        queuedCheck = undefined
        if (!disposed) setState({ checking: false })
      }

      async function runCheck(options) {
        if (disposed) return
        const opts = options === undefined || options === null ? {} : options
        const force = opts.force === true
        const reason = typeof opts.reason === 'string' ? opts.reason : 'auto'
        if (!force && !state.settings.autoCheck) return
        if (state.busy !== null || state.batch !== null) return
        if (inFlight) {
          if (force) queuedCheck = { ...opts, force: true }
          return
        }
        const now = Date.now()
        const gap = reason === 'focus' ? FOCUS_MIN_GAP_MS : reason === 'change' ? CHANGE_MIN_GAP_MS : 0
        if (!force && gap > 0 && now - lastCheckStartedAt < gap) {
          scheduleFollowupCheck(gap - (now - lastCheckStartedAt), { reason })
          return
        }
        const manager = getManager()
        if (manager === undefined || typeof manager.listBundles !== 'function' || typeof manager.listVersions !== 'function') {
          if (reason === 'manual') {
            const message = 'plugin manager unavailable'
            setState({ checkError: message, lastCheckedAt: Date.now() })
            setNotice({ tone: 'error', key: 'checkFailed', params: { message } }, 0)
          }
          return
        }
        inFlight = true
        lastCheckStartedAt = now
        const runId = checkRunId + 1
        checkRunId = runId
        const abort = typeof AbortController === 'function' ? new AbortController() : undefined
        activeCheckAbort = abort
        setState({ checking: true })
        try {
          const result = await checkWithTimeout(
            manager,
            { includePrereleases: state.settings.includePrereleases },
            CHECK_TIMEOUT_MS,
            abort,
          )
          if (disposed || runId !== checkRunId) return
          applyCheckResult(result)
          setState({ checking: false, checkError: null, lastCheckedAt: Date.now() })
          if (reason === 'manual') {
            if (state.updates.length === 0) setNotice({ tone: 'ok', key: 'upToDate' }, UP_TO_DATE_NOTICE_MS)
            else if (state.notice !== null && state.notice.key === 'upToDate') setNotice(null)
          }
        } catch (error) {
          if (disposed || runId !== checkRunId) return
          const message = errorMessage(error)
          setState({ checking: false, checkError: message, lastCheckedAt: Date.now() })
          if (reason === 'manual') setNotice({ tone: 'error', key: 'checkFailed', params: { message } }, 0)
        } finally {
          if (runId === checkRunId) {
            inFlight = false
            activeCheckAbort = undefined
            const queued = queuedCheck
            queuedCheck = undefined
            if (queued !== undefined && !disposed) {
              setTimeout(() => { if (!disposed) void runCheck(queued) }, 0)
            }
          }
        }
      }

      function checkNow() {
        return runCheck({ force: true, reason: 'manual' })
      }

      async function runUpdate(item, approvedBuilds) {
        if (disposed || state.busy !== null) return { ok: false, skipped: true }
        const manager = getManager()
        const target = { from: item.from, to: item.to }
        if (manager === undefined || typeof manager.updateBundle !== 'function') {
          const outcome = {
            tone: 'error',
            key: 'updateError',
            params: { name: item.name, message: 'plugin manager unavailable' },
            action: 'retry',
          }
          setState({ rows: { ...state.rows, [item.name]: { phase: 'error', target, steps: [], outcome } } })
          return { ok: false, outcome }
        }
        cancelCheck()
        const requestId = newRequestId()
        activeRequests.set(requestId, item.name)
        clearNoticeTimer()
        setState({
          busy: item.name,
          notice: null,
          rows: { ...state.rows, [item.name]: { phase: 'running', target, steps: [], requestId } },
        })
        let answer
        let failure
        try {
          const args = { registry: item.registry, requestId }
          if (Array.isArray(approvedBuilds) && approvedBuilds.length > 0) args.approvedBuilds = [...approvedBuilds]
          answer = await manager.updateBundle(item.name, item.to, args)
        } catch (error) {
          failure = error
        }
        activeRequests.delete(requestId)
        if (disposed) return { ok: false, skipped: true }
        const currentRow = state.rows[item.name]
        const steps = currentRow === undefined || !Array.isArray(currentRow.steps) ? [] : currentRow.steps
        if (failure !== undefined || answer === undefined || answer === null) {
          const outcome = {
            tone: 'error',
            key: 'updateUnknown',
            params: { name: item.name, message: errorMessage(failure, 'no response') },
            action: 'retry',
          }
          setState({ busy: null, rows: { ...state.rows, [item.name]: { phase: 'error', target, steps, outcome } } })
          scheduleFollowupCheck(1500, { force: true, reason: 'after-update' })
          return { ok: false, outcome }
        }
        if (answer.ok !== true) {
          const message = answer.error !== undefined && answer.error !== null && typeof answer.error.message === 'string'
            ? answer.error.message : 'unknown error'
          const outcome = {
            tone: 'error',
            key: 'updateError',
            params: { name: item.name, message },
            action: 'retry',
          }
          setState({ busy: null, rows: { ...state.rows, [item.name]: { phase: 'error', target, steps, outcome } } })
          scheduleFollowupCheck(1500, { force: true, reason: 'after-update' })
          return { ok: false, outcome }
        }
        const result = answer.value
        const outcome = outcomeOfUpdate(result, item)
        const installed = result !== undefined && result !== null
          && result.step === 'install' && !failedChange(result.result)
        if (installed) {
          const rows = omitRow(state.rows, item.name)
          const updates = state.updates.filter(entry => entry.name !== item.name)
          const sticky = outcome.key === 'updateRestart'
          recentlyUpdated.set(item.name, { to: item.to, at: Date.now() })
          setState({ busy: null, updates, rows })
          setNotice({ tone: outcome.tone, key: outcome.key, params: outcome.params }, sticky ? 0 : SUCCESS_NOTICE_MS)
          scheduleFollowupCheck(800, { force: true, reason: 'after-update' })
          return { ok: true, outcome }
        }
        const pendingBuilds = Array.isArray(outcome.pendingBuilds) ? outcome.pendingBuilds : []
        const phase = pendingBuilds.length > 0 ? 'approval' : 'error'
        setState({ busy: null, rows: { ...state.rows, [item.name]: { phase, target, steps, outcome, pendingBuilds } } })
        if (outcome.key === 'updateBroken') setNotice({ tone: 'error', key: 'updateBroken', params: outcome.params }, 0)
        scheduleFollowupCheck(1500, { force: true, reason: 'after-update' })
        return { ok: false, outcome }
      }

      function omitRow(rows, name) {
        const next = {}
        for (const [key, value] of Object.entries(rows)) if (key !== name) next[key] = value
        return next
      }

      function update(name) {
        if (state.busy !== null || state.batch !== null) return Promise.resolve({ ok: false, skipped: true })
        const item = state.updates.find(entry => entry.name === name)
        if (item === undefined) return Promise.resolve({ ok: false, skipped: true })
        return runUpdate(item)
      }

      function approveBuilds(name) {
        if (state.busy !== null || state.batch !== null) return Promise.resolve({ ok: false, skipped: true })
        const item = state.updates.find(entry => entry.name === name)
        const row = state.rows[name]
        if (item === undefined || row === undefined || row.phase !== 'approval') {
          return Promise.resolve({ ok: false, skipped: true })
        }
        const pending = Array.isArray(row.pendingBuilds) ? row.pendingBuilds : []
        if (pending.length === 0) return update(name)
        return runUpdate(item, pending)
      }

      async function updateAll() {
        if (disposed || state.busy !== null || state.batch !== null) return
        const targets = visibleUpdates(state).filter(item => state.rows[item.name] === undefined)
        const total = targets.length
        if (total === 0) return
        setState({ batch: { total, current: 0, name: null } })
        let completed = 0
        let stopped = false
        for (let index = 0; index < targets.length; index += 1) {
          if (disposed) return
          const target = targets[index]
          const item = state.updates.find(entry => entry.name === target.name && entry.to === target.to)
          if (item === undefined) continue
          setState({ batch: { total, current: index + 1, name: item.name } })
          const result = await runUpdate(item)
          if (disposed) return
          if (result.ok) {
            completed += 1
            continue
          }
          stopped = true
          break
        }
        if (disposed) return
        setState({ batch: null })
        const deferred = pendingAfterBatch
        pendingAfterBatch = undefined
        if (completed > 0 || stopped) {
          const allDone = !stopped && completed === total
          setNotice({
            tone: allDone ? 'ok' : 'warn',
            key: allDone ? 'updateAllDone' : 'updateAllPartial',
            params: { count: String(completed), total: String(total) },
          }, allDone ? SUCCESS_NOTICE_MS : 0)
        } else {
          setNotice({ tone: 'ok', key: 'upToDate' }, UP_TO_DATE_NOTICE_MS)
        }
        if (deferred !== undefined) scheduleFollowupCheck(0, deferred)
      }

      function reveal() {
        if (disposed) return
        if (state.revealed !== true) setState({ revealed: true })
      }

      function dismissAll() {
        if (state.busy !== null || state.batch !== null) return
        const nextDismissed = { ...state.dismissed }
        const nextMuted = { ...state.muted }
        for (const item of state.updates) {
          const row = state.rows[item.name]
          const attention = row !== undefined && (row.phase === 'approval' || row.phase === 'error')
          if (attention) nextMuted[item.name + '@' + item.to] = true
          else nextDismissed[item.name] = item.to
        }
        const trimmed = trimDismissed(nextDismissed)
        const signature = harnessSignature(state.harness)
        writeJSON(DISMISSED_KEY, trimmed)
        clearNoticeTimer()
        setState({
          dismissed: trimmed,
          muted: nextMuted,
          harnessMuted: signature === '' ? state.harnessMuted : signature,
          revealed: false,
          notice: null,
          checkError: null,
        })
      }

      function resetDismissed() {
        writeJSON(DISMISSED_KEY, {})
        setState({ dismissed: {}, muted: {}, harnessMuted: undefined })
      }

      function updateSettings(patch) {
        if (patch === undefined || patch === null || typeof patch !== 'object') return
        const before = state.settings
        const next = { ...before }
        if (typeof patch.autoCheck === 'boolean') next.autoCheck = patch.autoCheck
        if (typeof patch.intervalMinutes === 'number' && INTERVAL_OPTIONS.includes(patch.intervalMinutes)) {
          next.intervalMinutes = patch.intervalMinutes
        }
        if (typeof patch.includePrereleases === 'boolean') next.includePrereleases = patch.includePrereleases
        if (typeof patch.showHarnessIdle === 'boolean') next.showHarnessIdle = patch.showHarnessIdle
        if (typeof patch.showNotice === 'boolean') next.showNotice = patch.showNotice
        if (typeof patch.showIndicator === 'boolean') next.showIndicator = patch.showIndicator
        if (sameSettings(before, next)) return
        writeJSON(SETTINGS_KEY, next)
        setState({ settings: next })
        rescheduleInterval()
        const autoEnabled = next.autoCheck && !before.autoCheck
        const prereleaseChanged = next.includePrereleases !== before.includePrereleases
        if (next.autoCheck && (autoEnabled || prereleaseChanged)) {
          scheduleFollowupCheck(150, { force: true, reason: 'settings' })
        }
      }

      function openHarnessUpdater() {
        if (disposed) return
        const updatesBridge = desktopUpdatesBridge()
        if (updatesBridge === undefined) return
        const current = state.harness
        if (current !== undefined && current !== null && current.opening === true) return
        patchHarness({ opening: true })
        let pending
        try {
          pending = updatesBridge.open()
        } catch (_error) {
          patchHarness({ opening: false, failed: true })
          return
        }
        Promise.resolve(pending).then(() => {
          if (!disposed) patchHarness({ opening: false })
        }, () => {
          if (!disposed) patchHarness({ opening: false, failed: true })
        })
      }

      function openPlugins() {
        try {
          const navigation = typeof ctx.get === 'function' ? ctx.get('pluginNavigation') : undefined
          if (navigation !== undefined && navigation !== null && typeof navigation.openList === 'function') {
            navigation.openList()
            return
          }
        } catch (_error) { /* Fall through to the layout service. */ }
        try {
          const layout = typeof ctx.get === 'function' ? ctx.get('layout') : undefined
          if (layout !== undefined && layout !== null && typeof layout.selectPanel === 'function') {
            layout.selectPanel('plugins')
          }
        } catch (_error) { /* Navigation is optional. */ }
      }

      function openBundle(name) {
        try {
          const navigation = typeof ctx.get === 'function' ? ctx.get('pluginNavigation') : undefined
          if (navigation !== undefined && navigation !== null && typeof navigation.openBundle === 'function') {
            navigation.openBundle(name)
            return
          }
        } catch (_error) { /* Fall through to the list. */ }
        openPlugins()
      }

      function start() {
        if (cleanup !== undefined) return cleanup
        if (disposed) return () => {}
        started = true
        const teardowns = []
        const win = typeof window !== 'undefined' ? window : undefined
        const doc = typeof document !== 'undefined' ? document : undefined
        try {
          const remote = ctx.remote
          if (remote !== undefined && remote !== null && typeof remote.$on === 'function') {
            const offChanged = remote.$on('plugin-manager/changed', () => {
              if (changeTimer !== undefined) clearTimeout(changeTimer)
              changeTimer = setTimeout(() => {
                changeTimer = undefined
                if (!disposed) void runCheck({ reason: 'change' })
              }, CHANGE_DEBOUNCE_MS)
            })
            if (typeof offChanged === 'function') teardowns.push(offChanged)
            const offState = remote.$on('plugin-manager/update-state', progress => { onUpdateState(progress) })
            if (typeof offState === 'function') teardowns.push(offState)
          }
        } catch (_error) {
          // Forwarded events are optional; timers and focus checks still run.
        }
        const updatesBridge = desktopUpdatesBridge()
        if (updatesBridge !== undefined) {
          let received = false
          try {
            const off = updatesBridge.subscribe(presentation => {
              if (disposed) return
              received = true
              patchHarness({ presentation, failed: false })
            })
            if (typeof off === 'function') teardowns.push(off)
          } catch (_error) { /* Preload bridge is optional. */ }
          let pending
          try {
            pending = updatesBridge.status()
          } catch (_error) {
            pending = Promise.reject(_error)
          }
          Promise.resolve(pending).then(presentation => {
            if (!disposed && !received) patchHarness({ presentation, failed: false })
          }, () => {
            if (!disposed && !received) patchHarness({ failed: true })
          })
        }
        const channelsBridge = desktopChannelsBridge()
        if (channelsBridge !== undefined) {
          let receivedChannel = false
          try {
            const off = channelsBridge.subscribe(channelState => {
              if (disposed) return
              receivedChannel = true
              patchHarness({ channel: channelState })
            })
            if (typeof off === 'function') teardowns.push(off)
          } catch (_error) { /* Channel observation is optional. */ }
          let pendingChannel
          try {
            pendingChannel = channelsBridge.get()
          } catch (_error) {
            pendingChannel = Promise.reject(_error)
          }
          Promise.resolve(pendingChannel).then(channelState => {
            if (!disposed && !receivedChannel) patchHarness({ channel: channelState })
          }, () => { /* Older preloads without channel state keep the row. */ })
        }
        const onFocusOrVisible = () => {
          if (doc !== undefined && doc.visibilityState !== 'visible') return
          void runCheck({ reason: 'focus' })
        }
        const onOnline = () => { void runCheck({ reason: 'focus' }) }
        const onStorage = event => {
          if (event === undefined || event === null) return
          if (event.key === SETTINGS_KEY) syncSettingsFromStore()
          else if (event.key === DISMISSED_KEY) syncDismissedFromStore()
        }
        if (win !== undefined && typeof win.addEventListener === 'function') {
          win.addEventListener('focus', onFocusOrVisible)
          win.addEventListener('online', onOnline)
          win.addEventListener('storage', onStorage)
          teardowns.push(() => {
            win.removeEventListener('focus', onFocusOrVisible)
            win.removeEventListener('online', onOnline)
            win.removeEventListener('storage', onStorage)
          })
        }
        if (doc !== undefined && typeof doc.addEventListener === 'function') {
          doc.addEventListener('visibilitychange', onFocusOrVisible)
          teardowns.push(() => { doc.removeEventListener('visibilitychange', onFocusOrVisible) })
        }
        if (state.settings.autoCheck) {
          startupTimer = setTimeout(() => {
            startupTimer = undefined
            if (!disposed) void runCheck({ reason: 'startup' })
          }, STARTUP_DELAY_MS)
        }
        rescheduleInterval()
        cleanup = () => {
          if (disposed) return
          disposed = true
          for (const teardown of teardowns) {
            try { if (typeof teardown === 'function') teardown() } catch (_error) { /* Already gone. */ }
          }
          if (activeCheckAbort !== undefined) {
            try { activeCheckAbort.abort() } catch (_error) { /* Already aborted. */ }
          }
          if (intervalTimer !== undefined) clearInterval(intervalTimer)
          if (startupTimer !== undefined) clearTimeout(startupTimer)
          if (followupTimer !== undefined) clearTimeout(followupTimer)
          if (noticeTimer !== undefined) clearTimeout(noticeTimer)
          if (changeTimer !== undefined) clearTimeout(changeTimer)
          intervalTimer = undefined
          startupTimer = undefined
          followupTimer = undefined
          noticeTimer = undefined
          changeTimer = undefined
          inFlight = false
          queuedCheck = undefined
          activeCheckAbort = undefined
          checkRunId += 1
          activeRequests.clear()
          recentlyUpdated.clear()
          listeners.clear()
        }
        return cleanup
      }

      function dispose() {
        if (cleanup !== undefined) { cleanup(); return }
        disposed = true
        if (activeCheckAbort !== undefined) {
          try { activeCheckAbort.abort() } catch (_error) { /* Already aborted. */ }
        }
        if (intervalTimer !== undefined) clearInterval(intervalTimer)
        if (startupTimer !== undefined) clearTimeout(startupTimer)
        if (followupTimer !== undefined) clearTimeout(followupTimer)
        if (noticeTimer !== undefined) clearTimeout(noticeTimer)
        if (changeTimer !== undefined) clearTimeout(changeTimer)
        intervalTimer = undefined
        startupTimer = undefined
        followupTimer = undefined
        noticeTimer = undefined
        changeTimer = undefined
        inFlight = false
        queuedCheck = undefined
        activeCheckAbort = undefined
        checkRunId += 1
        activeRequests.clear()
        recentlyUpdated.clear()
        listeners.clear()
      }

      return {
        getState,
        subscribe,
        start,
        dispose,
        checkNow,
        update,
        retry: update,
        approveBuilds,
        updateAll,
        dismissAll,
        reveal,
        resetDismissed,
        updateSettings,
        openPlugins,
        openBundle,
        openHarnessUpdater,
      }
    }

    /** Hover, focus and responsive rules; rendered with the notice so unmounting removes them. */
    const RUNTIME_CSS = [
      '.uw-card{position:fixed;right:20px;bottom:20px;z-index:1000;width:380px;max-width:calc(100vw - 32px);',
      'max-height:min(74vh,600px);display:flex;flex-direction:column;gap:10px;padding:14px 14px 12px;',
      'border-radius:var(--dsw-radius-lg,12px);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.28));',
      'background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-2,#fff));',
      'color:var(--dsw-alias-label-primary,#111827);box-shadow:var(--dsw-elevation-prominent,0 16px 40px rgba(0,0,0,.18));',
      'font-family:inherit;font-size:13px;line-height:1.4;pointer-events:auto;box-sizing:border-box;',
      'animation:uw-in .16s ease-out}',
      '@keyframes uw-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
      '@keyframes uw-rotate{to{transform:rotate(360deg)}}',
      '@media (prefers-reduced-motion:reduce){.uw-card{animation:none}.uw-spin,.uw-spinner{animation:none}}',
      '.uw-card *{box-sizing:border-box}',
      '.uw-header{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}',
      '.uw-heading{display:flex;align-items:center;gap:8px;min-width:0}',
      '.uw-icon{display:inline-flex;width:20px;height:20px;flex:none;align-items:center;justify-content:center;color:var(--dsw-alias-state-business-primary,#2F6BFF)}',
      '.uw-title{font-size:13px;font-weight:600;letter-spacing:.01em;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.uw-count{flex:none;min-width:20px;height:20px;padding:0 6px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;',
      'font-size:11px;font-weight:600;color:var(--dsw-alias-state-business-primary,#2F6BFF);',
      'background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#2F6BFF) 14%,transparent)}',
      '.uw-sub{font-size:11px;color:var(--dsw-alias-label-tertiary,rgba(127,127,127,.9));margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.uw-header-actions{display:flex;align-items:center;gap:2px;flex:none}',
      '.uw-iconbtn{width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:0;background:none;border-radius:6px;',
      'cursor:pointer;color:var(--dsw-alias-label-tertiary,rgba(127,127,127,.9));font:inherit;font-size:16px;line-height:1}',
      '.uw-iconbtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary,#111827)}',
      '.uw-iconbtn:disabled{opacity:.45;cursor:default}',
      '.uw-spin{animation:uw-rotate .9s linear infinite}',
      '.uw-list{display:flex;flex-direction:column;gap:8px;min-height:0;flex:1 1 auto;overflow-y:auto;padding-right:2px}',
      '.uw-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px 10px;padding:9px 10px;',
      'border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-1,rgba(127,127,127,.06));',
      'border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.18))}',
      '.uw-row-main{min-width:0;display:flex;flex-direction:column;gap:1px}',
      '.uw-harness-title{font-size:13px;font-weight:600;line-height:1.35;color:var(--dsw-alias-label-primary,inherit)}',
      '.uw-harness-text{font-size:12px;line-height:1.4;color:var(--dsw-alias-label-secondary,inherit);overflow-wrap:anywhere}',
      '.uw-name{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;padding:0;border:0;background:none;text-align:left;',
      'font-family:inherit;line-height:1.35;font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary,inherit)}',
      '.uw-name:hover{text-decoration:underline}',
      '.uw-pkg{font-size:11px;line-height:1.35;color:var(--dsw-alias-label-tertiary,rgba(127,127,127,.9));overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.uw-version{display:flex;align-items:center;gap:5px;font-size:12px;line-height:1.4;color:var(--dsw-alias-label-secondary,rgba(100,100,100,.95));',
      'font-variant-numeric:tabular-nums}',
      '.uw-arrow{color:var(--dsw-alias-label-tertiary,rgba(127,127,127,.9))}',
      '.uw-to{font-weight:600;color:var(--dsw-alias-label-primary,inherit)}',
      '.uw-row-action{display:flex;align-items:center;justify-content:flex-end;gap:6px;flex:none}',
      '.uw-primary{flex:none;border:1px solid transparent;border-radius:var(--dsw-radius-sm,6px);padding:5px 10px;min-height:28px;font:inherit;font-size:12px;',
      'font-weight:600;color:var(--dsw-alias-label-primary-foreground,#fff);background:var(--dsw-alias-state-business-primary,#2F6BFF);cursor:pointer;white-space:nowrap}',
      '.uw-primary:hover:not(:disabled){filter:brightness(1.06)}',
      '.uw-primary:disabled{opacity:.5;cursor:default;filter:none}',
      '.uw-ghost{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:var(--dsw-radius-sm,6px);padding:5px 10px;min-height:28px;font:inherit;font-size:12px;',
      'color:var(--dsw-alias-label-secondary,inherit);background:transparent;cursor:pointer;white-space:nowrap}',
      '.uw-ghost:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}',
      '.uw-ghost:disabled{opacity:.5;cursor:default}',
      '.uw-updating{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary,inherit);white-space:nowrap}',
      '.uw-spinner{width:12px;height:12px;border-radius:50%;border:1.5px solid currentColor;border-top-color:transparent;animation:uw-rotate .8s linear infinite;flex:none}',
      '.uw-row-message{grid-column:1 / -1;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;',
      'font-size:12px;line-height:1.45;color:var(--dsw-alias-state-error-primary,#dc2626);overflow-wrap:anywhere}',
      '.uw-step{grid-column:1 / -1;font-size:11px;line-height:1.4;color:var(--dsw-alias-label-secondary,inherit)}',
      '.uw-notice{font-size:12px;line-height:1.45;padding:0 2px;overflow-wrap:anywhere}',
      '.uw-notice[data-tone="ok"]{color:var(--dsw-alias-state-success-primary,#15803d)}',
      '.uw-notice[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary,#b45309)}',
      '.uw-notice[data-tone="error"]{color:var(--dsw-alias-state-error-primary,#dc2626)}',
      '.uw-notice[data-tone="info"]{color:var(--dsw-alias-label-secondary,inherit)}',
      '.uw-check-error{font-size:11px;line-height:1.4;padding:0 2px;color:var(--dsw-alias-state-warn-primary,#b45309);overflow-wrap:anywhere}',
      '.uw-footer{display:flex;align-items:center;gap:8px}',
      '.uw-spacer{flex:1 1 auto}',
      '.uw-indicator-wrap{position:fixed;right:20px;bottom:20px;z-index:1000;pointer-events:none}',
      '.uw-indicator{position:relative;width:38px;height:38px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;padding:0;',
      'border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.28));background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-2,#fff));',
      'color:var(--dsw-alias-state-business-primary,#2F6BFF);box-shadow:var(--dsw-elevation-prominent,0 10px 24px rgba(0,0,0,.18));cursor:pointer;pointer-events:auto}',
      '.uw-indicator:hover{filter:brightness(1.05)}',
      '.uw-indicator-badge{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;padding:0 4px;border-radius:999px;',
      'background:var(--dsw-alias-state-business-primary,#2F6BFF);color:var(--dsw-alias-label-primary-foreground,#fff);',
      'font-size:10px;font-weight:700;line-height:14px;text-align:center;border:2px solid var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-2,#fff));box-sizing:border-box}',
      '.uw-indicator:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,#2F6BFF);outline-offset:2px}',
      '.uw-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}',
      '.uw-name:focus-visible,.uw-primary:focus-visible,.uw-ghost:focus-visible,.uw-iconbtn:focus-visible{',
      'outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,#2F6BFF);outline-offset:2px}',
      '@media (max-width:600px){.uw-card{left:12px;right:12px;bottom:12px;width:auto;max-height:min(78vh,600px)}.uw-indicator-wrap{right:12px;bottom:12px}}',
    ].join('')

    /** Settings card styles; the Settings page keeps its own card padding. */
    const SETTINGS_CSS = [
      '.uw-settings{display:flex;flex-direction:column}',
      '.uw-settings-row{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:14px 0;border-bottom:.5px solid var(--dsw-alias-border-l2)}',
      '.uw-settings-row:last-child{border-bottom:none}',
      '.uw-settings-text{flex:1;min-width:0}',
      '.uw-settings-title{font-size:14px;line-height:20px;font-weight:400;color:var(--dsw-alias-label-primary)}',
      '.uw-settings-desc{margin-top:3px;font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}',
      '.uw-settings-desc[data-tone="error"]{color:var(--dsw-alias-state-error-primary)}',
      '.uw-settings-seg{display:inline-flex;align-items:center;gap:2px;padding:2px;border-radius:var(--dsw-radius-md);',
      'background:var(--dsw-alias-interactive-bg-hover);flex:none}',
      '.uw-settings-segbtn{height:26px;padding:0 10px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;',
      'color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:26px;cursor:pointer;white-space:nowrap}',
      '.uw-settings-segbtn:hover:not(:disabled){color:var(--dsw-alias-label-primary)}',
      '.uw-settings-segbtn[data-active="true"]{background:var(--dsw-specific-sidebar-fill,var(--dsw-alias-settings-card-fill,#fff));',
      'color:var(--dsw-alias-label-primary);font-weight:500;box-shadow:0 1px 2px rgba(0,0,0,.08)}',
      '.uw-settings-segbtn:disabled{opacity:.45;cursor:default}',
      '.uw-settings-switch{position:relative;flex:none;width:36px;height:20px;padding:0;border:0;border-radius:999px;',
      'background:var(--dsw-alias-border-l2);cursor:pointer;transition:background-color .15s ease}',
      '.uw-settings-switch[aria-checked="true"]{background:var(--dsw-alias-state-business-primary)}',
      '.uw-settings-switchthumb{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;',
      'background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.18);transition:transform .15s ease}',
      '.uw-settings-switch[aria-checked="true"] .uw-settings-switchthumb{transform:translateX(16px)}',
      '.uw-settings-action{flex:none;display:flex;align-items:center;gap:8px}',
      '.uw-settings-action .uw-primary{flex:none;border:1px solid transparent;border-radius:var(--dsw-radius-sm,6px);padding:5px 10px;min-height:28px;',
      'font:inherit;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary-foreground,#fff);',
      'background:var(--dsw-alias-state-business-primary,#2F6BFF);cursor:pointer;white-space:nowrap}',
      '.uw-settings-action .uw-primary:hover:not(:disabled){filter:brightness(1.06)}',
      '.uw-settings-action .uw-primary:disabled{opacity:.5;cursor:default;filter:none}',
      '.uw-settings-action .uw-ghost{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:var(--dsw-radius-sm,6px);',
      'padding:5px 10px;min-height:28px;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary,inherit);',
      'background:transparent;cursor:pointer;white-space:nowrap}',
      '.uw-settings-action .uw-ghost:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}',
      '.uw-settings-segbtn:focus-visible,.uw-settings-switch:focus-visible,.uw-settings-action .uw-primary:focus-visible,.uw-settings-action .uw-ghost:focus-visible{',
      'outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}',
      '@media (prefers-reduced-motion:reduce){.uw-settings-switch,.uw-settings-switchthumb{transition:none}}',
    ].join('')

    /** Suscribe a component to the shared controller state. */
    function useControllerState(controller) {
      const [snapshot, setSnapshot] = useState(() => controller.getState())
      useEffect(() => {
        setSnapshot(controller.getState())
        return controller.subscribe(() => setSnapshot(controller.getState()))
      }, [controller])
      return snapshot
    }

    function formatCheckedTime(timestamp) {
      const date = new Date(timestamp)
      const pad = value => String(value).padStart(2, '0')
      return pad(date.getHours()) + ':' + pad(date.getMinutes())
    }

    function outcomeMessage(outcome, translate) {
      const base = translate(outcome.key, outcome.params === undefined ? {} : outcome.params)
      return outcome.detail === undefined || outcome.detail === '' ? base : base + ' (' + outcome.detail + ')'
    }

    function UpdateIcon() {
      return h('svg', { viewBox: '0 0 36 36', width: 18, height: 18, fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M27.3 11.9A11 11 0 0 0 7.4 15.2', stroke: 'currentColor', strokeWidth: 2.8, strokeLinecap: 'round' }),
        h('path', { d: 'M7.1 9.8v5.6h5.6', stroke: 'currentColor', strokeWidth: 2.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M8.7 24.1A11 11 0 0 0 28.6 20.8', stroke: 'currentColor', strokeWidth: 2.8, strokeLinecap: 'round' }),
        h('path', { d: 'M28.9 26.2v-5.6h-5.6', stroke: 'currentColor', strokeWidth: 2.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }

    function RefreshIcon(props) {
      return h('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', 'aria-hidden': true, className: props !== undefined && props.spin === true ? 'uw-spin' : undefined },
        h('path', { d: 'M20 12a8 8 0 1 1-2.34-5.66', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }),
        h('path', { d: 'M20 4v5h-5', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }

    function SettingsSwitch(props) {
      return h('button', {
        type: 'button', role: 'switch', className: 'uw-settings-switch',
        'aria-checked': String(props.checked === true), 'aria-label': props.label,
        onClick: () => { props.onChange(!props.checked) },
      }, h('span', { className: 'uw-settings-switchthumb', 'aria-hidden': true }))
    }

    const VERSION_CSS = [
      '.uw-version{display:flex;flex-direction:column;gap:12px;min-width:0;max-width:720px;margin-top:24px;padding-top:20px;border-top:.5px solid var(--dsw-alias-border-l2)}',
      '.uw-version__head{display:flex;align-items:center;justify-content:space-between;gap:12px}',
      '.uw-version__title{margin:0;font-size:13px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary)}',
      '.uw-version__check{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;padding:4px 8px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}',
      '.uw-version__check:disabled{opacity:.5;cursor:default}',
      '.uw-version__check:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
      '.uw-version__panel{display:flex;align-items:center;gap:12px;padding:12px 14px;border:.5px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2)}',
      '.uw-version__glyph{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;width:28px;height:28px;border-radius:50%;background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 14%,transparent);color:var(--dsw-alias-state-success-primary)}',
      '.uw-version__glyph[data-tone="info"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,transparent);color:var(--dsw-alias-brand-primary)}',
      '.uw-version__glyph[data-tone="warn"]{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 16%,transparent);color:var(--dsw-alias-state-warn-primary)}',
      '.uw-version__glyph[data-tone="error"]{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent);color:var(--dsw-alias-state-error-primary)}',
      '.uw-version__text{display:grid;gap:2px;min-width:0}',
      '.uw-version__status{font-size:13px;font-weight:500;line-height:20px;color:var(--dsw-alias-label-primary)}',
      '.uw-version__sub{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary)}',
      '.uw-version__facts{display:flex;flex-wrap:wrap;gap:12px 40px;margin:0}',
      '.uw-version__fact{display:grid;gap:2px}',
      '.uw-version__fact dt{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary)}',
      '.uw-version__fact dd{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}',
      '.uw-version__footer{display:grid;gap:6px}',
      '.uw-version__link{justify-self:start;font-size:12px;line-height:18px;color:var(--dsw-alias-brand-primary);text-decoration:none}',
      '.uw-version__note{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.uw-version__spinner{box-sizing:border-box;width:14px;height:14px;border:2px solid var(--dsw-alias-state-idle-primary,var(--dsw-alias-border-l2));border-top-color:var(--dsw-alias-label-primary);border-radius:50%;animation:uw-version-spin .8s linear infinite}',
      '@keyframes uw-version-spin{to{transform:rotate(360deg)}}',
      '@media (hover:hover){.uw-version__check:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}.uw-version__link:hover{text-decoration:underline}}',
      '@media (prefers-reduced-motion:reduce){.uw-version__spinner{animation:none}}',
      '.uw-version--rail{max-width:none;margin-top:0;padding-top:0;border-top:0;gap:10px}',
    ].join('')

    /** Fill `{name}` placeholders in one localized message. */
    function localized(t, key, values) {
      let message = t(key)
      for (const name of Object.keys(values ?? {})) message = message.replace(`{${name}}`, String(values[name]))
      return message
    }

    /** Inline refresh glyph; built when rendered so the module factory never calls h at load time. */
    function VersionRefreshGlyph() {
      return h('svg', { viewBox: '0 0 16 16', width: 13, height: 13, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M13 8a5 5 0 1 1-1.5-3.6' }),
        h('path', { d: 'M13.4 2.8v3h-3' }),
      )
    }

    const VERSION_GLYPH_PATHS = {
      ok: [['path', { key: 'check', d: 'M3.2 8.4l3 3 6.6-6.8' }]],
      info: [
        ['path', { key: 'shaft', d: 'M8 2.6v8.2' }],
        ['path', { key: 'head', d: 'M4.8 7.6L8 10.8l3.2-3.2' }],
        ['path', { key: 'base', d: 'M3 13.4h10' }],
      ],
      warn: [
        ['path', { key: 'triangle', d: 'M8 2.4l6 10.4H2z' }],
        ['path', { key: 'mark', d: 'M8 6.2v3.4' }],
        ['circle', { key: 'dot', cx: 8, cy: 11.6, r: 0.6, fill: 'currentColor', stroke: 'none' }],
      ],
      error: [
        ['circle', { key: 'circle', cx: 8, cy: 8, r: 5.6 }],
        ['path', { key: 'x1', d: 'M5.8 5.8l4.4 4.4' }],
        ['path', { key: 'x2', d: 'M10.2 5.8l-4.4 4.4' }],
      ],
    }

    function VersionGlyph({ tone }) {
      const paths = VERSION_GLYPH_PATHS[tone] ?? VERSION_GLYPH_PATHS.warn
      return h('span', { className: 'uw-version__glyph', 'data-tone': tone, 'aria-hidden': 'true' },
        h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' },
          ...paths.map(([type, props]) => h(type, props))),
      )
    }

    /**
     * Version information on Update Watch's own plugin page. The Host asks npm
     * for the latest release; this card compares it with the running package
     * and lets the user ask again. The card only links to the release, so it
     * never offers an update path that could interfere with Update Watch's own
     * plugin update checks.
     */
    function VersionInformation({ t, variant }) {
      const rail = variant === 'rail'
      const [result, setResult] = React.useState(null)
      const [failed, setFailed] = React.useState(false)
      const [busy, setBusy] = React.useState(true)
      const sequence = React.useRef(0)

      async function load(refresh) {
        const current = ++sequence.current
        setBusy(true)
        setFailed(false)
        try {
          const response = await fetch(VERSION_ENDPOINT + (refresh ? '?refresh=1' : ''), { headers: { accept: 'application/json' } })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const value = await response.json()
          if (current !== sequence.current) return
          setResult(value)
        } catch {
          if (current !== sequence.current) return
          setFailed(true)
        } finally {
          if (current === sequence.current) setBusy(false)
        }
      }

      React.useEffect(() => {
        void load(false)
        return () => { sequence.current += 1 }
      }, [])

      let tone = 'ok'
      let title = t('versionChecking')
      let sub = null
      const checkedAt = result !== null && typeof result === 'object' && Number.isFinite(result.checkedAt)
        ? formatCheckedTime(result.checkedAt)
        : null
      if (failed) {
        tone = 'error'
        title = t('versionUnreachable')
        sub = t('versionUnreachableDetail')
      } else if (result !== null && typeof result === 'object') {
        if (result.status === 'update-available') {
          tone = 'info'
          title = localized(t, 'versionAvailable', { version: result.latest })
          sub = checkedAt === null ? null : localized(t, 'versionLastChecked', { time: checkedAt })
        } else if (result.status === 'ahead') {
          tone = 'info'
          title = t('versionAhead')
          sub = localized(t, 'versionAheadDetail', { current: result.current, latest: result.latest })
        } else if (result.status === 'unpublished') {
          tone = 'warn'
          title = t('versionUnpublished')
          sub = t('versionUnpublishedDetail')
        } else if (result.status === 'unknown') {
          tone = 'warn'
          title = t('versionUnknown')
          sub = localized(t, 'versionUnknownDetail', { current: result.current, latest: result.latest })
        } else if (result.status === 'unreachable') {
          tone = 'error'
          title = t('versionUnreachable')
          sub = t('versionUnreachableDetail')
        } else {
          title = t('versionUpToDate')
          sub = checkedAt === null ? null : localized(t, 'versionLastChecked', { time: checkedAt })
        }
      }

      const facts = result !== null && typeof result === 'object'
        && (rail ? typeof result.latest === 'string' : typeof result.current === 'string')
        ? h('dl', { className: 'uw-version__facts' },
          rail ? null : h('div', { className: 'uw-version__fact' }, h('dt', null, t('versionCurrent')), h('dd', null, result.current)),
          typeof result.latest === 'string'
            ? h('div', { className: 'uw-version__fact' }, h('dt', null, t('versionLatest')), h('dd', null, result.latest))
            : null,
          )
        : null
      const footer = result !== null && typeof result === 'object' && result.status === 'update-available'
        ? h('div', { className: 'uw-version__footer' },
          typeof result.releaseUrl === 'string'
            ? h('a', { className: 'uw-version__link', href: result.releaseUrl, target: '_blank', rel: 'noopener noreferrer' }, t('versionRelease'))
            : null,
          h('p', { className: 'uw-version__note' }, t('versionLinkedNote')),
          )
        : null

      return h('div', {
        className: rail ? 'uw-version uw-version--rail' : 'uw-version',
        'data-plugin-version-check': busy && result === null ? 'checking' : failed ? 'error' : (result?.status ?? 'unknown'),
      },
        h('style', null, VERSION_CSS),
        h('div', { className: 'uw-version__head' },
          h('h4', { className: 'uw-version__title' }, t(rail ? 'versionRailTitle' : 'versionTitle')),
          h('button', { type: 'button', className: 'uw-version__check', disabled: busy, onClick: () => { void load(true) } },
            h(VersionRefreshGlyph),
            h('span', null, busy ? t('versionChecking') : t('versionCheck')),
          ),
        ),
        h('div', { className: 'uw-version__panel', role: 'status', 'aria-live': 'polite' },
          busy && result === null
            ? h('span', { className: 'uw-version__spinner', 'aria-hidden': 'true' })
            : h(VersionGlyph, { tone }),
          h('div', { className: 'uw-version__text' },
            h('span', { className: 'uw-version__status' }, title),
            sub === null ? null : h('span', { className: 'uw-version__sub' }, sub),
          ),
        ),
        facts,
        footer,
      )
    }

    const VERSION_RAIL_SELECTOR = `[data-plugin-detail="${PACKAGE_NAME}"] [data-package-info]`

    /**
     * The plugin page owns the right-hand version rail but declares no slot inside
     * it. Mount the status card as the rail's last child, after the native version
     * facts, so it stays beside the settings instead of scrolling below the form.
     */
    function VersionRail({ t }) {
      const [mount, setMount] = React.useState(null)
      React.useEffect(() => {
        if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return undefined
        const aside = document.querySelector(VERSION_RAIL_SELECTOR)
        if (aside === null || typeof aside.append !== 'function') return undefined
        const container = document.createElement('div')
        container.className = 'uw-version-rail'
        container.setAttribute('data-plugin-version-rail', '')
        aside.append(container)
        setMount(container)
        return () => { container.remove() }
      }, [])
      if (mount === null) return null
      return ReactDOM.createPortal(h(VersionInformation, { t, variant: 'rail' }), mount)
    }

    let testInstance

    return {
      inject: ['slots', 'locale', 'remote', 'remote:pluginManager'],
      apply(ctx) {
        if (ctx.locale !== undefined && typeof ctx.locale.register === 'function') {
          ctx.effect(() => ctx.locale.register(NS, DICTIONARIES))
        }
        const t = ctx.locale !== undefined && typeof ctx.locale.bind === 'function'
          ? ctx.locale.bind(NS)
          : (key, params) => {
            const template = DICTIONARIES.en[key] === undefined ? key : DICTIONARIES.en[key]
            if (params === undefined || params === null) return template
            return template.replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
          }
        if (ctx.slots === undefined || typeof ctx.slots.inject !== 'function') return
        const controller = createWatchController(ctx)
        ctx.effect(() => controller.start())

        function resolvePluginTitle(title) {
          try {
            if (typeof title === 'string' && title !== '') return title
            if (title !== undefined && title !== null && typeof title === 'object') {
              if (ctx.locale !== undefined && typeof ctx.locale.resolveText === 'function') {
                const localised = ctx.locale.resolveText(title)
                if (typeof localised === 'string' && localised !== '') return localised
              }
              if (typeof title.en === 'string' && title.en !== '') return title.en
            }
          } catch (_error) {
            // Fall back to the package name.
          }
          return undefined
        }

        function UpdateWatchNotice(props) {
          const translate = props !== undefined && props !== null && typeof props.t === 'function' ? props.t : t
          const state = useControllerState(controller)
          const cardRef = useRef(null)
          const settings = state.settings
          const visible = visibleUpdates(state)
          const notice = state.notice
          const harness = state.harness
          const harnessVisible = harnessShown(state)
          const harnessNeedsAttention = harnessAttention(state)
          const settingsHarnessIdle = settings.showHarnessIdle === true
          const pendingUpdates = state.updates.length > 0
          const harnessReportedNow = harnessReported(harness, settingsHarnessIdle)
          const hasContent = visible.length > 0 || notice !== null || harnessNeedsAttention
            || (state.revealed === true && harnessVisible)
          const canShowCard = hasContent && (state.revealed === true || notice !== null || settings.showNotice !== false)
          if (!canShowCard) {
            if (settings.showIndicator === false || !(pendingUpdates || harnessReportedNow)) return null
            const indicatorCount = state.updates.length + (harnessCountsAsUpdate(harness) ? 1 : 0)
            const indicatorLabel = indicatorCount > 0
              ? translate('indicatorLabel', { count: String(indicatorCount) })
              : translate('indicatorLabelStatus')
            return h('div', { className: 'uw-indicator-wrap', 'data-update-watch-indicator': '' },
              h('style', { 'data-plugin-css': 'dsh-update-watch/notice.css' }, RUNTIME_CSS),
              h('button', {
                type: 'button', className: 'uw-indicator',
                title: indicatorLabel, 'aria-label': indicatorLabel,
                onClick: () => { controller.reveal() },
              },
                h('span', { className: 'uw-icon' }, h(UpdateIcon)),
                indicatorCount > 0
                  ? h('span', { className: 'uw-indicator-badge', 'aria-hidden': true }, String(indicatorCount))
                  : null,
              ),
            )
          }
          const blocking = state.busy !== null || state.batch !== null
          const checking = state.checking === true
          const harnessIsUpdate = harnessVisible && harnessCountsAsUpdate(harness)
          const harnessText = harnessVisible ? harnessMessage(harness, translate) : ''
          const harnessChannelText = harnessVisible ? harnessChannel(harness, translate) : ''
          const cleanCount = visible.filter(item => state.rows[item.name] === undefined).length
          const totalCount = visible.length + (harnessIsUpdate ? 1 : 0)
          const titleText = harnessIsUpdate
            ? translate('titleUpdates')
            : visible.length > 0 ? translate('title') : translate('titleIdle')
          const subtitle = checking
            ? translate('checking')
            : state.lastCheckedAt === null
              ? null
              : translate('lastChecked', { time: formatCheckedTime(state.lastCheckedAt) })
          let progressText = ''
          if (blocking) {
            const busyRow = state.busy !== null ? state.rows[state.busy] : undefined
            const busyItem = state.busy !== null ? state.updates.find(item => item.name === state.busy) : undefined
            const step = busyRow !== undefined && busyRow.phase === 'running'
              && Array.isArray(busyRow.steps) && busyRow.steps.length > 0 ? busyRow.steps[busyRow.steps.length - 1] : undefined
            progressText = busyItem !== undefined && step !== undefined
              ? stepText(step, busyItem, translate)
              : state.batch !== null
                ? translate('updatingAll', { current: String(state.batch.current), total: String(state.batch.total) })
                : translate('updating')
          }
          const liveText = notice !== null
            ? translate(notice.key, notice.params === undefined ? {} : notice.params)
            : progressText !== ''
              ? progressText
              : harnessText !== ''
                ? harnessText
                : checking
                  ? translate('checking')
                  : totalCount > 0
                    ? translate('countAria', { count: String(totalCount) })
                    : ''
          const focusCard = () => {
            const node = cardRef.current
            if (node !== null && node !== undefined && typeof node.focus === 'function') node.focus()
          }

          const renderRow = item => {
            const row = state.rows[item.name]
            const label = resolvePluginTitle(item.title) ?? item.name
            const phase = row === undefined ? 'idle' : row.phase
            const latestStep = row !== undefined && row.phase === 'running'
              && Array.isArray(row.steps) && row.steps.length > 0 ? row.steps[row.steps.length - 1] : undefined
            return h('div', {
              key: item.name,
              className: 'uw-row',
              'data-update-watch-item': item.name,
              'data-phase': phase,
            },
              h('div', { className: 'uw-row-main' },
                h('button', {
                  type: 'button', className: 'uw-name',
                  title: translate('openPlugin', { name: item.name }),
                  'aria-label': translate('openPlugin', { name: item.name }),
                  onClick: () => { controller.openBundle(item.name) },
                }, label),
                label !== item.name ? h('div', { className: 'uw-pkg' }, item.name) : null,
                h('div', { className: 'uw-version' },
                  h('span', null, item.from),
                  h('span', { className: 'uw-arrow', 'aria-hidden': true }, '→'),
                  h('span', { className: 'uw-to' }, item.to),
                ),
              ),
              h('div', { className: 'uw-row-action' },
                phase === 'running'
                  ? h('span', { className: 'uw-updating' },
                    h('span', { className: 'uw-spinner', 'aria-hidden': true }), translate('updating'))
                  : phase === 'idle'
                    ? h('button', {
                      type: 'button', className: 'uw-primary',
                      disabled: blocking,
                      'aria-label': translate('updateAria', { name: item.name, version: item.to }),
                      onClick: () => { void controller.update(item.name); focusCard() },
                    }, translate('update'))
                    : null,
              ),
              latestStep !== undefined ? h('div', { className: 'uw-step' }, stepText(latestStep, item, translate)) : null,
              phase === 'error' && row !== undefined && row.outcome !== undefined
                ? h('div', { className: 'uw-row-message' },
                  h('span', null, outcomeMessage(row.outcome, translate)),
                  row.outcome.action === 'retry'
                    ? h('button', {
                      type: 'button', className: 'uw-ghost', disabled: blocking,
                      onClick: () => { void controller.retry(item.name); focusCard() },
                    }, translate('retry'))
                    : row.outcome.action === 'openPlugins'
                      ? h('button', {
                        type: 'button', className: 'uw-ghost',
                        onClick: () => { controller.openBundle(item.name) },
                      }, translate('openPlugins'))
                      : null,
                )
                : null,
              phase === 'approval' && row !== undefined && row.outcome !== undefined
                ? h('div', { className: 'uw-row-message' },
                  h('span', null, outcomeMessage(row.outcome, translate)),
                  h('button', {
                    type: 'button', className: 'uw-primary', disabled: blocking,
                    onClick: () => { void controller.approveBuilds(item.name); focusCard() },
                  }, translate('approveBuilds')),
                )
                : null,
            )
          }

          const renderHarnessRow = () => {
            const harnessState = state.harness
            const opening = harnessState !== undefined && harnessState !== null && harnessState.opening === true
            return h('div', {
              key: 'harness',
              className: 'uw-row uw-harness',
              'data-update-watch-harness': '',
            },
              h('div', { className: 'uw-row-main' },
                h('div', { className: 'uw-harness-title' }, translate('harnessTitle')),
                h('div', { className: 'uw-harness-text' }, harnessText),
                harnessChannelText === '' ? null : h('div', { className: 'uw-pkg' }, harnessChannelText),
              ),
              h('div', { className: 'uw-row-action' },
                h('button', {
                  type: 'button', className: 'uw-primary', disabled: opening,
                  'aria-busy': opening ? 'true' : undefined,
                  onClick: () => { controller.openHarnessUpdater() },
                }, opening ? translate('harnessOpening') : translate('harnessOpenUpdater')),
              ),
            )
          }

          const onKeyDown = event => {
            if (event.key === 'Escape' && !blocking) {
              event.stopPropagation()
              controller.dismissAll()
            }
          }

          return h('div', {
            ref: cardRef,
            className: 'uw-card', role: 'region', 'aria-label': titleText, tabIndex: -1,
            'aria-busy': blocking ? 'true' : undefined,
            'data-update-watch': '', onKeyDown,
          },
            h('style', { 'data-plugin-css': 'dsh-update-watch/notice.css' }, RUNTIME_CSS),
            h('div', { className: 'uw-header' },
              h('div', { className: 'uw-heading' },
                h('span', { className: 'uw-icon' }, h(UpdateIcon)),
                h('div', { style: { minWidth: 0 } },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 } },
                    h('span', { className: 'uw-title' }, titleText),
                    totalCount > 0
                      ? h('span', {
                        className: 'uw-count',
                        'aria-label': translate('countAria', { count: String(totalCount) }),
                      }, String(totalCount))
                      : null,
                  ),
                  subtitle === null ? null : h('div', { className: 'uw-sub' }, subtitle),
                ),
              ),
              h('div', { className: 'uw-header-actions' },
                h('button', {
                  type: 'button', className: 'uw-iconbtn', disabled: checking || blocking,
                  title: translate('checkNow'), 'aria-label': translate('checkNow'),
                  onClick: () => { void controller.checkNow(); focusCard() },
                }, h(RefreshIcon, { spin: checking })),
                h('button', {
                  type: 'button', className: 'uw-iconbtn', disabled: blocking,
                  title: translate('close'), 'aria-label': translate('close'),
                  onClick: () => { controller.dismissAll() },
                }, '×'),
              ),
            ),
            visible.length > 0 || harnessVisible
              ? h('div', { className: 'uw-list' },
                harnessVisible ? renderHarnessRow() : null,
                ...visible.map(renderRow))
              : null,
            notice === null ? null : h('div', {
              className: 'uw-notice', 'data-tone': notice.tone,
            }, translate(notice.key, notice.params === undefined ? {} : notice.params)),
            visible.length > 0 && state.checkError !== null && notice === null
              ? h('div', { className: 'uw-check-error', role: 'status' },
                translate('checkFailed', { message: state.checkError }))
              : null,
            h('div', { className: 'uw-footer' },
              cleanCount > 1
                ? h('button', {
                  type: 'button', className: 'uw-primary', disabled: blocking,
                  onClick: () => { void controller.updateAll(); focusCard() },
                }, state.batch !== null && state.busy !== null
                  ? translate('updatingAll', { current: String(state.batch.current), total: String(state.batch.total) })
                  : translate('updateAll'))
                : null,
              h('span', { className: 'uw-spacer' }),
              h('button', {
                type: 'button', className: 'uw-ghost',
                onClick: () => { controller.openPlugins() },
              }, translate('openPlugins')),
              h('button', {
                type: 'button', className: 'uw-ghost', disabled: blocking,
                onClick: () => { controller.dismissAll() },
              }, translate('dismiss')),
            ),
            h('div', { className: 'uw-sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }, liveText),
          )
        }

        /** Channel selector and Stable compatibility styles. */
        const CHANNEL_CSS = [
          '.uw-channel{display:flex;flex-direction:column;gap:10px;padding:14px 0;border-bottom:.5px solid var(--dsw-alias-border-l2)}',
          '.uw-channel-main{display:flex;align-items:flex-start;justify-content:space-between;gap:20px}',
          '.uw-channel-text{flex:1;min-width:0}',
          '.uw-channel-title{font-size:14px;line-height:20px;font-weight:400;color:var(--dsw-alias-label-primary)}',
          '.uw-channel-desc{margin-top:3px;font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}',
          '.uw-channel-control{flex:none;display:flex;align-items:center;gap:8px}',
          '.uw-channel-select{appearance:auto;flex:none;height:36px;min-width:140px;padding:0 10px;border-radius:var(--dsw-radius-md,10px);',
          'border:1px solid transparent;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;cursor:pointer}',
          '.uw-channel-select:disabled{opacity:.55;cursor:default}',
          '.uw-channel-select:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,#2F6BFF);outline-offset:1px}',
          '.uw-channel-msg{margin-top:6px;font-size:12px;line-height:17px;overflow-wrap:anywhere}',
          '.uw-channel-msg[data-tone="ok"]{color:var(--dsw-alias-state-success-primary,#15803d)}',
          '.uw-channel-msg[data-tone="error"]{color:var(--dsw-alias-state-error-primary,#dc2626)}',
          '.uw-channel-msg[data-tone="info"]{color:var(--dsw-alias-label-secondary)}',
          '.uw-channel-compat{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-top:8px;padding:8px 10px;',
          'border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-bg-layer-1,rgba(127,127,127,.06));font-size:12px;line-height:17px;overflow-wrap:anywhere}',
          '.uw-channel-compat[data-tone="ok"]{color:var(--dsw-alias-state-success-primary,#15803d)}',
          '.uw-channel-compat[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary,#b45309)}',
          '.uw-channel-compat[data-tone="error"]{color:var(--dsw-alias-state-error-primary,#dc2626)}',
          '.uw-channel-compat[data-tone="muted"]{color:var(--dsw-alias-label-secondary)}',
          '.uw-channel-compat-text{min-width:0;flex:1}',
          '.uw-channel-compat-title{font-weight:600}',
          '.uw-channel-compat-detail{margin-top:2px;color:var(--dsw-alias-label-secondary)}',
          '.uw-channel-retry{flex:none;border:0;background:none;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;',
          'text-decoration:underline;cursor:pointer;white-space:nowrap}',
          '.uw-channel-retry:hover:not(:disabled){color:var(--dsw-alias-label-primary)}',
          '.uw-channel-retry:disabled{opacity:.5;cursor:default}',
          '.uw-channel-retry:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,#2F6BFF);outline-offset:2px}',
          '.uw-channel-warning{margin-top:2px;padding:12px;border-radius:var(--dsw-radius-md,10px);border:1px solid var(--dsw-alias-state-warn-primary,#b45309);',
          'background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#b45309) 8%,transparent)}',
          '.uw-channel-warning-title{font-size:13px;font-weight:600;line-height:18px;color:var(--dsw-alias-label-primary)}',
          '.uw-channel-warning-body{margin-top:4px;font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}',
          '.uw-channel-blockers{margin:8px 0 0;padding-left:18px;font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}',
          '.uw-channel-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:10px}',
          '.uw-channel-btn{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:var(--dsw-radius-sm,6px);padding:5px 10px;min-height:28px;',
          'font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary,inherit);background:transparent;cursor:pointer;white-space:nowrap}',
          '.uw-channel-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}',
          '.uw-channel-btn:disabled{opacity:.5;cursor:default}',
          '.uw-channel-btn--danger{border-color:transparent;background:var(--dsw-alias-state-error-primary,#dc2626);color:#fff;font-weight:600}',
          '.uw-channel-btn--danger:hover:not(:disabled){filter:brightness(1.06)}',
          '.uw-channel-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,#2F6BFF);outline-offset:2px}',
          '@media (max-width:560px){.uw-channel-main{flex-direction:column;gap:10px}.uw-channel-control{align-self:stretch}.uw-channel-select{width:100%}}',
        ].join('')

        /** Resolve one channel id to the selector label. */
        function channelDisplayName(translate, channel) {
          if (channel === 'stable') return translate('channelStable')
          if (channel === 'develop') return translate('channelDevelop')
          if (channel === 'nightly') return translate('channelNightly')
          return String(channel)
        }

        /** Turn a channel save failure reason into a readable line. */
        function channelFailureMessage(translate, reason) {
          const keys = {
            save: 'channelReasonSave', uncertain: 'channelReasonUncertain', format: 'channelReasonFormat',
            permission: 'channelReasonPermission', apply: 'channelReasonApply', cleanup: 'channelReasonCleanup',
            configuration: 'channelReasonConfiguration',
          }
          return translate(keys[reason] === undefined ? keys.apply : keys[reason])
        }

        /** One warning-list line naming a plugin and the requirement it misses. */
        function blockerSummary(blocker) {
          const name = blocker !== null && blocker !== undefined && typeof blocker.name === 'string' ? blocker.name : 'plugin'
          const version = blocker !== null && blocker !== undefined && typeof blocker.version === 'string' && blocker.version !== '' ? ' ' + blocker.version : ''
          const requirements = blocker !== null && blocker !== undefined && blocker.requirements !== null && typeof blocker.requirements === 'object'
            ? Object.entries(blocker.requirements).map(([key, range]) => key + ' ' + range).join('; ')
            : ''
          const error = blocker !== null && blocker !== undefined && typeof blocker.error === 'string' ? blocker.error : ''
          const detail = requirements !== '' ? requirements : error
          return name + version + (detail === '' ? '' : ' — ' + detail)
        }

        /**
         * Desktop update channel selector with a Stable-channel plugin
         * compatibility preflight. It shadows the built-in row by reusing its
         * list-slot id at a lower shadowing priority while this plugin is on.
         */
        function UpdateChannelRow(props) {
          const translate = props !== undefined && props !== null && typeof props.t === 'function' ? props.t : t
          const state = useControllerState(controller)
          const harness = state.harness
          const channelState = harness !== undefined && harness !== null ? harness.channel : undefined
          const currentChannel = channelState !== undefined && channelState !== null && typeof channelState.channel === 'string'
            ? channelState.channel : undefined
          const unlocked = channelState !== undefined && channelState !== null && channelState.unlocked === true
          const bridgeChanging = channelState !== undefined && channelState !== null && channelState.changing === true
          const channelError = channelState !== undefined && channelState !== null && typeof channelState.error === 'string'
            ? channelState.error : undefined
          const channels = desktopChannelsBridge()
          const canSelect = channels !== undefined && typeof channels.set === 'function'
          const [report, setReport] = useState(null)
          const [stableBusy, setStableBusy] = useState(false)
          const [stableFailed, setStableFailed] = useState(false)
          const [pendingTarget, setPendingTarget] = useState(null)
          const [confirmation, setConfirmation] = useState(null)
          const [applying, setApplying] = useState(false)
          const [message, setMessage] = useState(null)
          const stableSequence = useRef(0)

          async function loadStable(refresh) {
            const mark = ++stableSequence.current
            setStableBusy(true)
            setStableFailed(false)
            try {
              const value = await fetchCompatibilityReport('stable', refresh)
              if (mark !== stableSequence.current) return
              if (value !== null && typeof value === 'object') {
                setReport(value)
                if (value.status !== 'ok') setStableFailed(true)
              } else {
                setReport(null)
                setStableFailed(true)
              }
            } catch (_error) {
              if (mark !== stableSequence.current) return
              setReport(null)
              setStableFailed(true)
            } finally {
              if (mark === stableSequence.current) setStableBusy(false)
            }
          }

          useEffect(() => {
            void loadStable(false)
            return () => { stableSequence.current += 1 }
          }, [])

          async function applyChannel(target) {
            const bridge = desktopChannelsBridge()
            if (bridge === undefined || typeof bridge.set !== 'function') {
              setConfirmation(null)
              setMessage({ tone: 'error', text: translate('channelSwitchFailed', { message: translate('channelUnavailable') }) })
              return
            }
            setApplying(true)
            setConfirmation(null)
            try {
              const result = await bridge.set(target)
              const label = channelDisplayName(translate, target)
              if (result !== null && typeof result === 'object' && result.kind === 'failed') {
                setMessage({ tone: 'error', text: translate('channelSwitchFailed', { message: channelFailureMessage(translate, result.reason) }) })
              } else if (result !== null && typeof result === 'object' && result.kind === 'unchanged') {
                setMessage(null)
              } else {
                setMessage({ tone: 'ok', text: translate('channelApplied', { channel: label }) })
              }
            } catch (error) {
              setMessage({ tone: 'error', text: translate('channelSwitchFailed', { message: errorMessage(error, 'unavailable') }) })
            } finally {
              setApplying(false)
            }
          }

          async function requestChannel(target) {
            if (typeof target !== 'string' || target === '') return
            if (pendingTarget !== null || applying || bridgeChanging) return
            if (target === currentChannel) return
            setMessage(null)
            setPendingTarget(target)
            let outcome
            try {
              outcome = await fetchCompatibilityReport(target, true)
            } catch (error) {
              outcome = { status: 'error', reason: errorMessage(error, 'unavailable'), blockers: [] }
            }
            setPendingTarget(null)
            if (outcome !== null && typeof outcome === 'object' && outcome.status === 'ok') {
              const blockers = Array.isArray(outcome.blockers) ? outcome.blockers : []
              if (blockers.length === 0) {
                await applyChannel(target)
                return
              }
              setConfirmation({
                target,
                targetVersion: typeof outcome.targetVersion === 'string' ? outcome.targetVersion : '',
                blockers,
                verified: true,
              })
              return
            }
            setConfirmation({
              target,
              targetVersion: outcome !== null && typeof outcome === 'object' && typeof outcome.targetVersion === 'string' ? outcome.targetVersion : '',
              blockers: [],
              verified: false,
              reason: outcome !== null && typeof outcome === 'object' && typeof outcome.reason === 'string' ? outcome.reason : 'unavailable',
            })
          }

          if (!canSelect) return null
          const busy = pendingTarget !== null || applying || bridgeChanging || currentChannel === undefined
          let stableTone = 'muted'
          let stableState = 'unknown'
          let stableText = translate('channelStableUnknown')
          let stableDetail = ''
          if (stableBusy && report === null) {
            stableState = 'checking'
            stableText = translate('channelStableChecking')
          } else if (stableFailed || report === null) {
            if (stableFailed) {
              stableTone = 'error'
              stableState = 'error'
              const reason = report !== null && typeof report === 'object' && typeof report.reason === 'string' ? report.reason : 'unavailable'
              stableText = translate('channelStableFailed', { message: reason })
            }
          } else if (report.status === 'ok') {
            const blockers = Array.isArray(report.blockers) ? report.blockers : []
            const version = typeof report.targetVersion === 'string' ? report.targetVersion : ''
            if (blockers.length === 0) {
              stableTone = 'ok'
              stableState = 'ok'
              stableText = translate('channelStableOk', { version })
            } else {
              stableTone = 'warn'
              stableState = 'blocked'
              stableText = translate('channelStableBlocked', { count: String(blockers.length), version })
              stableDetail = blockers.map(blockerSummary).join(', ')
            }
          } else {
            stableTone = 'error'
            stableState = 'error'
            const reason = typeof report.reason === 'string' ? report.reason : 'unavailable'
            stableText = translate('channelStableFailed', { message: reason })
          }
          const optionIds = ['stable', 'develop', ...(unlocked ? ['nightly'] : [])]
          const selectedValue = currentChannel !== undefined && optionIds.includes(currentChannel) ? currentChannel : ''
          const pendingText = pendingTarget !== null
            ? translate('channelCheckingTarget', { channel: channelDisplayName(translate, pendingTarget) }) : ''
          const warning = confirmation === null ? null : h('div', {
            className: 'uw-channel-warning',
            role: 'alertdialog',
            'aria-label': confirmation.verified
              ? translate('channelWarnTitle', { channel: channelDisplayName(translate, confirmation.target) })
              : translate('channelWarnUnverifiedTitle'),
            'data-update-watch-channel-warning': confirmation.verified ? 'incompatible' : 'unverified',
          },
            h('div', { className: 'uw-channel-warning-title' }, confirmation.verified
              ? translate('channelWarnTitle', { channel: channelDisplayName(translate, confirmation.target) })
              : translate('channelWarnUnverifiedTitle')),
            h('div', { className: 'uw-channel-warning-body' }, confirmation.verified
              ? translate('channelWarnBody', {
                count: String(confirmation.blockers.length),
                channel: channelDisplayName(translate, confirmation.target),
                version: confirmation.targetVersion,
              })
              : translate('channelWarnUnverifiedBody', {
                channel: channelDisplayName(translate, confirmation.target),
                message: confirmation.reason,
              })),
            confirmation.blockers.length === 0 ? null : h('ul', { className: 'uw-channel-blockers' },
              confirmation.blockers.map((blocker, index) => h('li', { key: (blocker.name ?? 'plugin') + ':' + String(index) }, blockerSummary(blocker)))),
            h('div', { className: 'uw-channel-actions' },
              h('button', {
                type: 'button', className: 'uw-channel-btn', disabled: applying,
                'data-update-watch-channel-cancel': '',
                onClick: () => { if (!applying) setConfirmation(null) },
              }, translate('channelWarnCancel')),
              h('button', {
                type: 'button', className: 'uw-channel-btn uw-channel-btn--danger', disabled: applying,
                'data-update-watch-channel-confirm': '',
                onClick: () => { void applyChannel(confirmation.target) },
              }, applying ? translate('channelApplying') : translate('channelWarnSwitchAnyway')),
            ),
          )
          return h('div', {
            className: 'uw-channel', role: 'group', 'aria-label': translate('channelRowTitle'),
            'data-update-watch-channel-row': '',
          },
            h('style', { 'data-plugin-css': 'dsh-update-watch/channel.css' }, CHANNEL_CSS),
            h('div', { className: 'uw-channel-main' },
              h('div', { className: 'uw-channel-text' },
                h('div', { className: 'uw-channel-title' }, translate('channelRowTitle')),
                h('div', { className: 'uw-channel-desc' }, translate('channelRowDesc')),
                channelError !== undefined && channelError !== 'cleanup'
                  ? h('div', { className: 'uw-channel-msg', 'data-tone': 'error', role: 'alert' }, translate('channelError'))
                  : null,
                pendingText === '' ? null : h('div', {
                  className: 'uw-channel-msg', 'data-tone': 'info', role: 'status',
                  'data-update-watch-channel-checking': '',
                }, pendingText),
                message === null ? null : h('div', {
                  className: 'uw-channel-msg', 'data-tone': message.tone, role: 'status', 'aria-live': 'polite',
                  'data-update-watch-channel-message': message.tone,
                }, message.text),
                h('div', {
                  className: 'uw-channel-compat',
                  'data-update-watch-stable-compat': '',
                  'data-state': stableState,
                  'data-tone': stableTone,
                  role: 'status', 'aria-live': 'polite',
                },
                  h('div', { className: 'uw-channel-compat-text' },
                    h('div', null,
                      h('span', { className: 'uw-channel-compat-title' }, translate('channelStableCheck') + ': '),
                      h('span', null, stableText),
                    ),
                    stableDetail === '' ? null : h('div', { className: 'uw-channel-compat-detail' }, stableDetail),
                  ),
                  h('button', {
                    type: 'button', className: 'uw-channel-retry', disabled: stableBusy,
                    'data-update-watch-stable-recheck': '',
                    onClick: () => { void loadStable(true) },
                  }, translate('channelCheckAgain')),
                ),
              ),
              h('div', { className: 'uw-channel-control' },
                h('select', {
                  className: 'uw-channel-select', 'aria-label': translate('channelRowTitle'),
                  'data-update-watch-channel-select': '',
                  value: selectedValue, disabled: busy,
                  onChange: event => {
                    const value = event !== null && event !== undefined && event.target !== undefined ? event.target.value : undefined
                    if (typeof value === 'string') void requestChannel(value)
                  },
                },
                  currentChannel === undefined || !optionIds.includes(currentChannel)
                    ? h('option', { value: '', disabled: true }, currentChannel === undefined ? translate('channelUnavailable') : channelDisplayName(translate, currentChannel))
                    : null,
                  optionIds.map(id => h('option', { key: id, value: id }, channelDisplayName(translate, id))),
                ),
              ),
            ),
            warning,
          )
        }

        function UpdateWatchSettings(props) {
          const translate = props !== undefined && props !== null && typeof props.t === 'function' ? props.t : t
          const state = useControllerState(controller)
          const settings = state.settings
          const checking = state.checking === true
          const blocking = state.busy !== null || state.batch !== null
          const availableCount = visibleUpdates(state).length
          const dismissedCount = Object.keys(state.dismissed).length
          let checkStatus
          let checkTone = 'neutral'
          if (checking) {
            checkStatus = translate('settingsChecking')
          } else if (state.lastCheckedAt === null) {
            checkStatus = translate('settingsIdle')
          } else if (state.checkError !== null) {
            checkStatus = translate('settingsFailed', { message: state.checkError })
            checkTone = 'error'
          } else if (availableCount > 0) {
            checkStatus = translate('settingsFound', { count: String(availableCount) })
          } else {
            checkStatus = translate('settingsNone')
          }
          const rows = []
          if (harnessReported(state.harness, settings.showHarnessIdle === true)) {
            const harnessState = state.harness
            const harnessMessageText = harnessMessage(harnessState, translate)
            const harnessChannelText = harnessChannel(harnessState, translate)
            const opening = harnessState.opening === true
            rows.push(h('div', {
              key: 'harness', className: 'uw-settings-row',
              'data-update-watch-harness-settings': '',
            },
              h('div', { className: 'uw-settings-text' },
                h('div', { className: 'uw-settings-title' }, translate('harnessTitle')),
                harnessMessageText === '' ? null
                  : h('div', { className: 'uw-settings-desc' }, harnessMessageText),
                harnessChannelText === '' ? null
                  : h('div', { className: 'uw-settings-desc' }, harnessChannelText),
              ),
              h('div', { className: 'uw-settings-action' },
                h('button', {
                  type: 'button', className: 'uw-primary', disabled: opening,
                  'aria-busy': opening ? 'true' : undefined,
                  onClick: () => { controller.openHarnessUpdater() },
                }, opening ? translate('harnessOpening') : translate('harnessOpenUpdater')),
              ),
            ))
          }
          if (desktopUpdatesBridge() !== undefined) {
            rows.push(h('div', {
              key: 'harness-idle', className: 'uw-settings-row',
              'data-update-watch-harness-idle-setting': '',
            },
              h('div', { className: 'uw-settings-text' },
                h('div', { className: 'uw-settings-title' }, translate('settingsHarnessIdle')),
                h('div', { className: 'uw-settings-desc' }, translate('settingsHarnessIdleDesc')),
              ),
              h(SettingsSwitch, {
                checked: settings.showHarnessIdle === true, label: translate('settingsHarnessIdle'),
                onChange: next => { controller.updateSettings({ showHarnessIdle: next }) },
              }),
            ))
          }
          rows.push(h('div', { key: 'auto', className: 'uw-settings-row' },
            h('div', { className: 'uw-settings-text' },
              h('div', { className: 'uw-settings-title' }, translate('settingsAuto')),
              h('div', { className: 'uw-settings-desc' }, translate('settingsAutoDesc')),
            ),
            h(SettingsSwitch, {
              checked: settings.autoCheck, label: translate('settingsAuto'),
              onChange: next => { controller.updateSettings({ autoCheck: next }) },
            }),
          ))
          rows.push(h('div', { key: 'interval', className: 'uw-settings-row' },
            h('div', { className: 'uw-settings-text' },
              h('div', { className: 'uw-settings-title' }, translate('settingsInterval')),
              h('div', { className: 'uw-settings-desc' }, translate('settingsIntervalDesc')),
            ),
            h('div', { className: 'uw-settings-seg', role: 'radiogroup', 'aria-label': translate('settingsInterval') },
              INTERVAL_OPTIONS.map((minutes, index) => h('button', {
                key: minutes, type: 'button', role: 'radio', className: 'uw-settings-segbtn',
                'aria-checked': String(settings.intervalMinutes === minutes),
                tabIndex: settings.intervalMinutes === minutes ? 0 : -1,
                'data-active': settings.intervalMinutes === minutes ? 'true' : 'false',
                disabled: !settings.autoCheck,
                onClick: () => { controller.updateSettings({ intervalMinutes: minutes }) },
                onKeyDown: event => {
                  if (event.key !== 'ArrowRight' && event.key !== 'ArrowDown'
                    && event.key !== 'ArrowLeft' && event.key !== 'ArrowUp') return
                  if (!settings.autoCheck) return
                  event.preventDefault()
                  const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1
                  const next = INTERVAL_OPTIONS[(index + delta + INTERVAL_OPTIONS.length) % INTERVAL_OPTIONS.length]
                  controller.updateSettings({ intervalMinutes: next })
                  const group = event.currentTarget.parentElement
                  const buttons = group !== null && group !== undefined ? group.querySelectorAll('[role="radio"]') : []
                  const nextButton = buttons[INTERVAL_OPTIONS.indexOf(next)]
                  if (nextButton !== undefined && typeof nextButton.focus === 'function') nextButton.focus()
                },
              }, translate('settingsMinutes', { count: String(minutes) }))),
            ),
          ))
          rows.push(h('div', { key: 'prerelease', className: 'uw-settings-row' },
            h('div', { className: 'uw-settings-text' },
              h('div', { className: 'uw-settings-title' }, translate('settingsPrerelease')),
              h('div', { className: 'uw-settings-desc' }, translate('settingsPrereleaseDesc')),
            ),
            h(SettingsSwitch, {
              checked: settings.includePrereleases, label: translate('settingsPrerelease'),
              onChange: next => { controller.updateSettings({ includePrereleases: next }) },
            }),
          ))
          rows.push(h('div', {
            key: 'show-notice', className: 'uw-settings-row',
            'data-update-watch-show-notice-setting': '',
          },
            h('div', { className: 'uw-settings-text' },
              h('div', { className: 'uw-settings-title' }, translate('settingsShowNotice')),
              h('div', { className: 'uw-settings-desc' }, translate('settingsShowNoticeDesc')),
            ),
            h(SettingsSwitch, {
              checked: settings.showNotice !== false, label: translate('settingsShowNotice'),
              onChange: next => { controller.updateSettings({ showNotice: next }) },
            }),
          ))
          rows.push(h('div', {
            key: 'show-indicator', className: 'uw-settings-row',
            'data-update-watch-show-indicator-setting': '',
          },
            h('div', { className: 'uw-settings-text' },
              h('div', { className: 'uw-settings-title' }, translate('settingsShowIndicator')),
              h('div', { className: 'uw-settings-desc' }, translate('settingsShowIndicatorDesc')),
            ),
            h(SettingsSwitch, {
              checked: settings.showIndicator !== false, label: translate('settingsShowIndicator'),
              onChange: next => { controller.updateSettings({ showIndicator: next }) },
            }),
          ))
          rows.push(h('div', { key: 'now', className: 'uw-settings-row' },
            h('div', { className: 'uw-settings-text' },
              h('div', { className: 'uw-settings-title' }, translate('settingsCheckNow')),
              h('div', { className: 'uw-settings-desc' }, translate('settingsCheckDesc')),
              h('div', {
                className: 'uw-settings-desc', 'data-tone': checkTone,
                role: 'status', 'aria-live': 'polite',
              }, checkStatus),
            ),
            h('div', { className: 'uw-settings-action' },
              h('button', {
                type: 'button', className: 'uw-primary', disabled: checking || blocking,
                onClick: () => { void controller.checkNow() },
              }, checking ? translate('settingsChecking') : translate('settingsCheckNow')),
            ),
          ))
          if (dismissedCount > 0) {
            rows.push(h('div', { key: 'dismissed', className: 'uw-settings-row' },
              h('div', { className: 'uw-settings-text' },
                h('div', { className: 'uw-settings-title' }, translate('settingsDismissed')),
                h('div', { className: 'uw-settings-desc' },
                  translate('settingsDismissedDesc', { count: String(dismissedCount) })),
              ),
              h('div', { className: 'uw-settings-action' },
                h('button', {
                  type: 'button', className: 'uw-ghost',
                  onClick: () => { controller.resetDismissed() },
                }, translate('settingsResetDismissed')),
              ),
            ))
          }
          return h('div', { className: 'uw-settings' },
            h('style', { 'data-plugin-css': 'dsh-update-watch/settings.css' }, SETTINGS_CSS),
            rows,
          )
        }

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'update-watch.notice',
          locale: NS,
        }, UpdateWatchNotice))
        ctx.slots.inject('settings.general.group.updates.item', () => ctx.slots.register({
          name: 'settings.general.group.updates.item',
          id: 'update-watch',
          order: 102,
          label: () => t('settingsGroupTitle'),
          locale: NS,
        }, UpdateWatchSettings))
        const channelBridge = desktopChannelsBridge()
        if (channelBridge !== undefined && typeof channelBridge.set === 'function') {
          // Shadow the built-in Desktop channel row (same list-slot id, lower
          // priority) so switching channels runs the Stable-compatibility preflight.
          ctx.slots.inject('settings.general.group.updates.item', () => ctx.slots.register({
            name: 'settings.general.group.updates.item',
            id: 'desktop-update-channel',
            priority: -1,
            order: 100,
            label: () => t('channelRowTitle'),
            locale: NS,
          }, UpdateChannelRow))
        }
        // The same notification settings on My Plugins -> Update watch -> Settings.
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register(
          { name: 'plugins.bundle.config', key: PACKAGE_NAME },
          (props) => props?.view === 'summary' ? h('span', null, t('summary')) : h(UpdateWatchSettings, { t }),
        ))
        // Version check beside the settings for this locally linked bundle.
        ctx.slots.inject('plugins.bundle.settings', () => ctx.slots.register(
          { name: 'plugins.bundle.settings', id: 'update-watch-version', order: 60, label: () => t('versionTitle') },
          (props) => props?.subject?.pkg?.name === PACKAGE_NAME ? h(VersionRail, { t }) : null,
        ))
        testInstance = { controller, UpdateWatchNotice, UpdateWatchSettings, UpdateChannelRow }
      },
      /** Exposed for the package's own tests; the Loader ignores it. */
      __test: {
        DICTIONARIES, DEFAULT_SETTINGS, INTERVAL_OPTIONS, SETTINGS_KEY, DISMISSED_KEY,
        storageArea, readJSON, writeJSON, normalizeSettings, readSettings, readDismissed,
        trimDismissed, sameSettings, sameDismissed, installable, updateCandidate, updateCandidates, failedChange,
        pendingUpdateBuilds, changeReason, outcomeOfUpdate, visibleUpdates, stepText,
        newRequestId, findUpdates, checkWithTimeout, raceTimeout, createWatchController, errorMessage, truncate,
        desktopCarrier, desktopUpdatesBridge, desktopChannelsBridge, harnessSignature, harnessReported,
        harnessShown, harnessAttention, harnessCountsAsUpdate, harnessMessage, harnessChannel,
        fetchCompatibilityReport, checkCandidateAgainstStable, candidateAcceptsStable,
        COMPAT_ENDPOINT, COMPAT_CANDIDATE_ENDPOINT,
        getInstance: () => testInstance,
      },
    }
  },
})
