/**
 * Stable-channel plugin compatibility checks.
 *
 * DSH's own plugin check compares engines.dsh (or DSH peer ranges) with the
 * running runtime. This module adds the second opinion the Desktop updater
 * never asks for: does every enabled profile plugin also accept the build the
 * target update channel currently publishes? It also reads a candidate plugin
 * version's manifest from the registry and checks it against the Stable build.
 */

import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import semver from 'semver'
import { DEFAULT_REGISTRIES } from './version-check.js'

/** The Desktop update channels ordered as the selector shows them. */
export const CHANNELS = Object.freeze(['stable', 'develop', 'nightly'])
const WORKSPACE_PEER_RANGES = Object.freeze(['workspace:^', 'workspace:~', 'workspace:*'])
const FEED_TIMEOUT_MS = 8_000
const CACHE_TTL_MS = 5 * 60_000
const FAILURE_TTL_MS = 30_000
const PACKAGE_NAME_PATTERN = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/i

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function timeoutSignal(timeoutMs) {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(timeoutMs)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  if (typeof timer.unref === 'function') timer.unref()
  return controller.signal
}

/** Whether a runtime version satisfies one engines.dsh or DSH peer range, as DSH tests it. */
function satisfies(runtimeVersion, range) {
  if (typeof range !== 'string') return false
  const trimmed = range.trim()
  if (trimmed === '') return false
  try {
    return semver.satisfies(runtimeVersion, trimmed, { includePrerelease: true })
  } catch {
    return false
  }
}

/**
 * Evaluate a plugin manifest against one DSH version, mirroring app-boot's rules:
 * a present engines.dsh decides alone; otherwise every DSH peer range must pass.
 * @param manifest - parsed plugin package.json.
 * @param runtimeVersion - exact DSH version to test against.
 * @returns whether it is compatible and the requirements that reject the version.
 */
export function evaluateManifestCompatibility(manifest, runtimeVersion) {
  const requirements = {}
  if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) {
    requirements['engines.dsh'] = '(unreadable manifest)'
    return { compatible: false, requirements }
  }
  if (typeof runtimeVersion !== 'string' || semver.valid(runtimeVersion) === null) {
    requirements['engines.dsh'] = '(invalid target version)'
    return { compatible: false, requirements }
  }
  const engines = manifest.engines
  if (engines !== null && typeof engines === 'object' && !Array.isArray(engines) && Object.hasOwn(engines, 'dsh')) {
    const range = engines.dsh
    if (typeof range !== 'string') {
      requirements['engines.dsh'] = '(not a string)'
    } else if (!satisfies(runtimeVersion, range)) {
      requirements['engines.dsh'] = range
    }
    return { compatible: Object.keys(requirements).length === 0, requirements }
  }
  const peers = manifest.peerDependencies
  if (peers === null || typeof peers !== 'object' || Array.isArray(peers)) {
    return { compatible: true, requirements }
  }
  for (const [name, range] of Object.entries(peers)) {
    if (name !== '@deepseek-ai/dsh' && !name.startsWith('@deepseek-ai/dsh-')) continue
    if (typeof range !== 'string') {
      requirements[name] = '(not a string)'
      continue
    }
    const effective = WORKSPACE_PEER_RANGES.includes(range) ? runtimeVersion : range
    if (!satisfies(runtimeVersion, effective)) requirements[name] = range
  }
  return { compatible: Object.keys(requirements).length === 0, requirements }
}

/** Resolve the profile directory from the Host environment. */
export function resolveProfileDir(env = process.env) {
  if (typeof env.DSH_PROFILE_DIR === 'string' && env.DSH_PROFILE_DIR !== '') return env.DSH_PROFILE_DIR
  const home = typeof env.DSH_HOME === 'string' && env.DSH_HOME !== '' ? env.DSH_HOME : join(env.HOME ?? homedir(), '.dsh')
  const profile = typeof env.DSH_PROFILE === 'string' && env.DSH_PROFILE !== '' ? env.DSH_PROFILE : 'desktop'
  return join(home, 'profiles', profile)
}

/** Read the running DSH version from the Desktop environment, when available. */
export function readRuntimeVersion(env = process.env) {
  if (typeof env.DSH_CLIENT_VERSION === 'string' && semver.valid(env.DSH_CLIENT_VERSION) !== null) return env.DSH_CLIENT_VERSION
  if (typeof env.DSH_INSTALL_DIR === 'string' && env.DSH_INSTALL_DIR !== '') {
    try {
      const manifest = JSON.parse(readFileSync(join(env.DSH_INSTALL_DIR, 'package.json'), 'utf8'))
      if (typeof manifest.version === 'string' && semver.valid(manifest.version) !== null) return manifest.version
    } catch {
      // Fall through to unknown.
    }
  }
  return null
}

function unquote(value) {
  const trimmed = value.trim()
  if (trimmed.length >= 2 && ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")))) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

/** Read url and channel from a Desktop app-update.yml file. */
export function readAppUpdateConfig(file) {
  if (typeof file !== 'string' || file === '') return null
  let text
  try { text = readFileSync(file, 'utf8') } catch { return null }
  const urlMatch = /^url:\s*(.+?)\s*$/m.exec(text)
  if (urlMatch === null) return null
  const channelMatch = /^channel:\s*(.+?)\s*$/m.exec(text)
  return {
    url: unquote(urlMatch[1]),
    channel: channelMatch === null ? null : unquote(channelMatch[1]),
    file,
  }
}

/** Find the packaged Desktop update configuration next to the running Host. */
export function resolveAppUpdateFile(env = process.env) {
  if (typeof env.DSH_DESKTOP_APP_UPDATE_YML === 'string' && env.DSH_DESKTOP_APP_UPDATE_YML !== '') {
    return env.DSH_DESKTOP_APP_UPDATE_YML
  }
  const candidates = []
  const anchors = [env.DSH_INSTALL_DIR, process.argv[1]]
  for (const anchor of anchors) {
    if (typeof anchor !== 'string' || anchor === '') continue
    const match = /^(.*?app\.asar)(?:[\\/]|$)/.exec(anchor)
    if (match !== null) candidates.push(join(dirname(match[1]), 'app-update.yml'))
  }
  try {
    const execDir = dirname(process.execPath)
    candidates.push(resolve(execDir, '..', 'Resources', 'app-update.yml'))
    candidates.push(resolve(execDir, 'resources', 'app-update.yml'))
    candidates.push(resolve(execDir, '..', 'resources', 'app-update.yml'))
  } catch {
    // No executable directory available.
  }
  for (const candidate of candidates) {
    try { if (existsSync(candidate)) return candidate } catch { /* Try the next location. */ }
  }
  return null
}

/** The platform suffix electron-updater appends to a generic feed's channel file. */
export function channelFilePrefix(platform = process.platform, arch = process.arch) {
  if (platform === 'linux') return '-linux' + (arch === 'x64' ? '' : `-${arch}`)
  return platform === 'darwin' ? '-mac' : ''
}

/** Build the metadata URL for a channel from the app-update.yml feed URL. */
export function channelFeedUrl(baseUrl, channel, platform = process.platform, arch = process.arch) {
  if (typeof baseUrl !== 'string' || baseUrl === '') throw new Error('missing update feed URL')
  const base = new URL(baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`)
  return new URL(`${channel}${channelFilePrefix(platform, arch)}.yml`, base).href
}

/** Read the top-level version field from a generic channel YAML document. */
export function parseFeedVersion(text) {
  if (typeof text !== 'string') return null
  const match = /^version:\s*['"]?([^\s'"#]+)['"]?\s*$/m.exec(text)
  if (match === null) return null
  return semver.valid(match[1]) === null ? null : match[1]
}

/** Fetch one channel's metadata and return its validated version. */
export async function fetchChannelVersion(url, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? FEED_TIMEOUT_MS
  try {
    const response = await fetchImpl(url, {
      headers: { accept: 'text/yaml, text/plain, */*' },
      redirect: 'follow',
      signal: timeoutSignal(timeoutMs),
    })
    if (!response.ok) return { status: 'unavailable', reason: `feed-http-${response.status}` }
    const version = parseFeedVersion(await response.text())
    if (version === null) return { status: 'unavailable', reason: 'feed-invalid' }
    return { status: 'ok', version }
  } catch {
    return { status: 'unavailable', reason: 'feed-unreachable' }
  }
}

function manifestPath(profileDir, name) {
  return join(profileDir, 'node_modules', ...name.split('/'), 'package.json')
}

function readManifestFile(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

/**
 * Read every enabled profile bundle's package.json from the profile.
 * Installation-provided bundles are excluded: a Stable install supplies its own.
 * @param profileDir - active DSH profile directory.
 * @returns `{name, version, manifest}` entries, with an error entry when unreadable.
 */
export function readProfilePlugins(profileDir) {
  const profile = JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8'))
  const bundles = Array.isArray(profile?.dsh?.profile?.bundles) ? profile.dsh.profile.bundles : []
  const dependencies = profile?.dependencies !== null && typeof profile?.dependencies === 'object' ? profile.dependencies : {}
  const names = [...new Set(bundles)].filter(name => typeof name === 'string' && name !== '' && Object.hasOwn(dependencies, name))
  const plugins = []
  for (const name of names) {
    let manifest
    try {
      manifest = readManifestFile(manifestPath(profileDir, name))
    } catch (directError) {
      const spec = dependencies[name]
      if (typeof spec === 'string' && spec.startsWith('link:')) {
        const linked = spec.slice(5)
        const dir = isAbsolute(linked) ? linked : resolve(profileDir, linked)
        try { manifest = readManifestFile(join(dir, 'package.json')) } catch { manifest = undefined }
      }
      if (manifest === undefined) {
        plugins.push({ name, version: null, manifest: null, error: messageOf(directError) })
        continue
      }
    }
    plugins.push({
      name,
      version: typeof manifest?.version === 'string' ? manifest.version : null,
      manifest,
    })
  }
  return plugins.sort((a, b) => a.name.localeCompare(b.name))
}

function encodePackageName(name) {
  return name.startsWith('@') ? name.replace('/', '%2F') : encodeURIComponent(name)
}

function normalizeRegistry(value) {
  if (typeof value !== 'string' || value === '') return null
  try {
    const url = new URL(value)
    const local = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if (url.protocol !== 'https:' && !local) return null
    return url.href.replace(/\/+$/, '')
  } catch {
    return null
  }
}

function candidateRegistries(registry) {
  const bases = []
  const add = value => {
    const normalized = normalizeRegistry(value)
    if (normalized !== null && !bases.includes(normalized)) bases.push(normalized)
  }
  add(registry)
  for (const fallback of DEFAULT_REGISTRIES) add(fallback)
  return bases
}

/**
 * Build the cached compatibility probe used by the Host routes.
 * @param options - injectable environment, feed configuration, profile and fetch for tests.
 * @returns `{ getChannelVersion, getReport, checkCandidate, profileDir, config }`.
 */
export function createCompatibilityProbe(options = {}) {
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const arch = options.arch ?? process.arch
  const now = options.now ?? (() => Date.now())
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? FEED_TIMEOUT_MS
  const cacheTtlMs = options.cacheTtlMs ?? CACHE_TTL_MS
  const failureTtlMs = options.failureTtlMs ?? FAILURE_TTL_MS
  const profileDir = options.profileDir ?? resolveProfileDir(env)
  const config = options.config !== undefined
    ? options.config
    : readAppUpdateConfig(options.appUpdateFile ?? resolveAppUpdateFile(env))
  const runtimeVersion = options.runtimeVersion !== undefined ? options.runtimeVersion : readRuntimeVersion(env)
  const channelCache = new Map()
  const channelInflight = new Map()
  const candidateCache = new Map()
  const candidateInflight = new Map()

  async function getChannelVersion(channel, refresh = false) {
    if (!CHANNELS.includes(channel)) throw new Error(`unsupported update channel: ${String(channel)}`)
    const cached = channelCache.get(channel)
    const ttl = cached?.result.status === 'ok' ? cacheTtlMs : failureTtlMs
    if (!refresh && cached !== undefined && now() - cached.at < ttl) return cached.result
    if (channelInflight.has(channel)) return channelInflight.get(channel)
    const run = (async () => {
      let result
      if (config === null || typeof config?.url !== 'string' || config.url === '') {
        result = { status: 'unavailable', channel, reason: 'no-update-source', checkedAt: now() }
      } else {
        let url
        try { url = channelFeedUrl(config.url, channel, platform, arch) } catch { url = null }
        if (url === null) {
          result = { status: 'unavailable', channel, reason: 'invalid-update-source', checkedAt: now() }
        } else {
          const fetched = await fetchChannelVersion(url, { fetchImpl, timeoutMs })
          result = fetched.status === 'ok'
            ? { status: 'ok', channel, version: fetched.version, feedUrl: url, checkedAt: now() }
            : { status: 'unavailable', channel, reason: fetched.reason, feedUrl: url, checkedAt: now() }
        }
      }
      channelCache.set(channel, { at: now(), result })
      return result
    })().finally(() => { channelInflight.delete(channel) })
    channelInflight.set(channel, run)
    return run
  }

  async function getReport(request = {}) {
    const channel = request.channel ?? 'stable'
    if (!CHANNELS.includes(channel)) throw new Error(`unsupported update channel: ${String(channel)}`)
    const target = await getChannelVersion(channel, request.refresh === true)
    if (target.status !== 'ok') {
      return {
        status: 'unavailable', channel, targetVersion: null, feedUrl: target.feedUrl ?? null,
        reason: target.reason, checkedAt: now(), runtimeVersion, plugins: [], blockers: [],
      }
    }
    let plugins = []
    let error = null
    try {
      plugins = readProfilePlugins(profileDir).map(plugin => {
        if (plugin.manifest === null) {
          return { name: plugin.name, version: plugin.version, compatible: null, requirements: {}, error: plugin.error }
        }
        const evaluation = evaluateManifestCompatibility(plugin.manifest, target.version)
        return {
          name: plugin.name,
          version: plugin.version,
          compatible: evaluation.compatible,
          requirements: evaluation.requirements,
        }
      })
    } catch (cause) {
      error = messageOf(cause)
    }
    const blockers = plugins.filter(plugin => plugin.compatible === false)
    return {
      status: error === null ? 'ok' : 'error',
      channel,
      targetVersion: target.version,
      feedUrl: target.feedUrl ?? null,
      checkedAt: now(),
      runtimeVersion,
      plugins,
      blockers,
      ...(error === null ? {} : { reason: error }),
    }
  }

  async function checkCandidate(request = {}) {
    const { name, version } = request
    if (typeof name !== 'string' || !PACKAGE_NAME_PATTERN.test(name) || typeof version !== 'string' || semver.valid(version) === null) {
      return { status: 'invalid' }
    }
    const target = await getChannelVersion('stable', false)
    if (target.status !== 'ok') {
      return { status: 'unavailable', name, version, stableVersion: null, reason: target.reason }
    }
    const key = `${typeof request.registry === 'string' ? request.registry : ''}|${name}@${version}`
    const cached = candidateCache.get(key)
    if (cached !== undefined && now() - cached.at < cacheTtlMs) return cached.result
    if (candidateInflight.has(key)) return candidateInflight.get(key)
    const registries = candidateRegistries(request.registry)
    const run = (async () => {
      let found
      let sawNotFound = false
      for (const base of registries) {
        const url = `${base}/${encodePackageName(name)}/${encodeURIComponent(version)}`
        try {
          const response = await fetchImpl(url, {
            headers: { accept: 'application/json' },
            redirect: 'follow',
            signal: timeoutSignal(timeoutMs),
          })
          if (response.status === 404) { sawNotFound = true; continue }
          if (!response.ok) continue
          const manifest = await response.json()
          if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) continue
          found = { manifest, registry: base }
          break
        } catch {
          // Try the next registry.
        }
      }
      let result
      if (found === undefined) {
        result = { status: sawNotFound ? 'not-found' : 'unreachable', name, version, stableVersion: target.version }
      } else {
        const evaluation = evaluateManifestCompatibility(found.manifest, target.version)
        result = {
          status: 'ok', name, version, stableVersion: target.version,
          compatible: evaluation.compatible, requirements: evaluation.requirements,
          registry: found.registry,
        }
      }
      candidateCache.set(key, { at: now(), result })
      return result
    })().finally(() => { candidateInflight.delete(key) })
    candidateInflight.set(key, run)
    return run
  }

  return { getChannelVersion, getReport, checkCandidate, profileDir, config }
}
