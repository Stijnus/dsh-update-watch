import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { apply, COMPAT_CANDIDATE_ENDPOINT, COMPAT_ENDPOINT } from '../index.js'
import {
  CHANNELS, channelFeedUrl, channelFilePrefix, createCompatibilityProbe,
  evaluateManifestCompatibility, parseFeedVersion, readProfilePlugins,
} from '../lib/compatibility.js'

const STABLE = '0.4.0-rc.2'
const DEVELOP = '0.4.1-alpha.2'
const RANGE = '>=0.4.0-rc.1 <0.5.0-0'

function profileFixture(t, packages) {
  const dir = mkdtempSync(join(tmpdir(), 'update-watch-profile-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const dependencies = {}
  const bundles = []
  for (const pkg of packages) {
    dependencies[pkg.name] = pkg.spec ?? pkg.version ?? '1.0.0'
    if (pkg.enabled !== false) bundles.push(pkg.name)
    if (pkg.omitManifest === true) continue
    const packageDir = join(dir, 'node_modules', ...pkg.name.split('/'))
    mkdirSync(packageDir, { recursive: true })
    writeFileSync(join(packageDir, 'package.json'), JSON.stringify({
      name: pkg.name,
      version: pkg.version ?? '1.0.0',
      engines: pkg.engines,
      peerDependencies: pkg.peerDependencies,
    }))
  }
  writeFileSync(join(dir, 'package.json'), JSON.stringify({
    name: 'dsh-profile-test',
    private: true,
    dependencies,
    dsh: { profile: { bundles } },
  }))
  return dir
}

function fetcher(routes) {
  const calls = []
  const fetchImpl = async (input) => {
    const url = typeof input === 'string' ? input : input.href
    calls.push(url)
    const route = routes[url]
    if (route === undefined) throw new Error('unexpected fetch ' + url)
    if (route instanceof Error) throw route
    if (typeof route === 'function') return route(url)
    if (typeof route === 'string') return new Response(route, { status: 200 })
    if (route.status !== undefined && route.body === undefined) return new Response('', { status: route.status })
    return Response.json(route.body ?? route)
  }
  return { fetchImpl, calls }
}

test('engine ranges follow DSH rules including prereleases', () => {
  const all = { engines: { dsh: RANGE } }
  for (const version of [STABLE, DEVELOP, '0.4.1', '0.4.9']) {
    assert.deepEqual(evaluateManifestCompatibility(all, version), { compatible: true, requirements: {} })
  }
  assert.equal(evaluateManifestCompatibility(all, '0.5.0').compatible, false)
  const newer = { engines: { dsh: '>=0.4.1-alpha.1 <0.5.0-0' } }
  const blocked = evaluateManifestCompatibility(newer, STABLE)
  assert.equal(blocked.compatible, false)
  assert.equal(blocked.requirements['engines.dsh'], '>=0.4.1-alpha.1 <0.5.0-0')
  assert.equal(evaluateManifestCompatibility(newer, DEVELOP).compatible, true)
  assert.equal(evaluateManifestCompatibility({ engines: { dsh: '^0.4.1-alpha.2' } }, STABLE).compatible, false)
  assert.equal(evaluateManifestCompatibility({}, STABLE).compatible, true)
  assert.equal(evaluateManifestCompatibility({ peerDependencies: { '@deepseek-ai/dsh-llm': RANGE } }, STABLE).compatible, true)
  assert.equal(evaluateManifestCompatibility({ peerDependencies: { '@deepseek-ai/dsh-llm': 'workspace:^' } }, STABLE).compatible, true)
  const failingPeer = evaluateManifestCompatibility({ peerDependencies: { '@deepseek-ai/dsh-llm': '>=0.4.1-alpha.1' } }, STABLE)
  assert.equal(failingPeer.compatible, false)
  assert.deepEqual(Object.keys(failingPeer.requirements), ['@deepseek-ai/dsh-llm'])
  assert.equal(evaluateManifestCompatibility({ peerDependencies: { 'other-package': '<1.0.0' } }, STABLE).compatible, true)
  assert.equal(evaluateManifestCompatibility({ engines: { dsh: '' }, peerDependencies: { '@deepseek-ai/dsh-llm': RANGE } }, STABLE).compatible, false)
  assert.equal(evaluateManifestCompatibility({ engines: { dsh: 'not a range' } }, STABLE).compatible, false)
  assert.equal(evaluateManifestCompatibility({ engines: { dsh: 'workspace:^' } }, STABLE).compatible, false)
  assert.equal(evaluateManifestCompatibility({ engines: { dsh: 42 } }, STABLE).compatible, false)
  assert.equal(evaluateManifestCompatibility({}, 'not-a-version').compatible, false)
})

test('feed URLs and YAML versions match electron-updater on each platform', () => {
  assert.equal(channelFilePrefix('darwin', 'arm64'), '-mac')
  assert.equal(channelFilePrefix('win32', 'x64'), '')
  assert.equal(channelFilePrefix('linux', 'x64'), '-linux')
  assert.equal(channelFilePrefix('linux', 'arm64'), '-linux-arm64')
  assert.equal(channelFeedUrl('https://feed.test/mac-arm64/', 'stable', 'darwin', 'arm64'), 'https://feed.test/mac-arm64/stable-mac.yml')
  assert.equal(channelFeedUrl('https://feed.test/mac-arm64', 'develop', 'darwin', 'arm64'), 'https://feed.test/mac-arm64/develop-mac.yml')
  assert.equal(channelFeedUrl('https://feed.test/win/', 'stable', 'win32', 'x64'), 'https://feed.test/win/stable.yml')
  assert.equal(parseFeedVersion('version: 0.4.0-rc.2\nfiles: []\n'), STABLE)
  assert.equal(parseFeedVersion("version: '0.4.1-alpha.2'\n"), DEVELOP)
  assert.equal(parseFeedVersion('files: []\n'), null)
  assert.equal(parseFeedVersion('version: not-semver\n'), null)
  assert.equal(parseFeedVersion(null), null)
  assert.deepEqual([...CHANNELS], ['stable', 'develop', 'nightly'])
})

test('profile reader includes only enabled profile bundles', async (t) => {
  const { readFileSync } = await import('node:fs')
  const dir = profileFixture(t, [
    { name: 'alpha', version: '1.0.0', engines: { dsh: '>=0.4.1-alpha.1' } },
    { name: '@scope/beta', version: '2.0.0', engines: { dsh: RANGE } },
    { name: 'disabled', version: '1.0.0', engines: { dsh: RANGE }, enabled: false },
  ])
  const raw = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  raw.dsh.profile.bundles = ['alpha', '@scope/beta', '@deepseek-ai/official-bundle']
  writeFileSync(join(dir, 'package.json'), JSON.stringify(raw))
  const plugins = readProfilePlugins(dir)
  assert.deepEqual(plugins.map(plugin => plugin.name), ['@scope/beta', 'alpha'])
  assert.equal(plugins[1].manifest.engines.dsh, '>=0.4.1-alpha.1')
  assert.equal(plugins[0].version, '2.0.0')
})

test('profile reader reports unreadable linked manifests without throwing', (t) => {
  const dir = profileFixture(t, [{ name: 'gone', version: '1.0.0', omitManifest: true }])
  const plugins = readProfilePlugins(dir)
  assert.equal(plugins.length, 1)
  assert.equal(plugins[0].manifest, null)
  assert.equal(typeof plugins[0].error, 'string')
})

test('probe resolves channel versions, caches answers and reports blockers', async (t) => {
  const dir = profileFixture(t, [
    { name: 'alpha', version: '1.0.0', engines: { dsh: '>=0.4.1-alpha.1 <0.5.0-0' } },
    { name: 'beta', version: '2.0.0', engines: { dsh: RANGE } },
  ])
  const routes = {
    'https://feed.test/mac-arm64/stable-mac.yml': `version: ${STABLE}\nfiles: []\n`,
    'https://feed.test/mac-arm64/develop-mac.yml': `version: ${DEVELOP}\nfiles: []\n`,
  }
  const { fetchImpl, calls } = fetcher(routes)
  let clock = 1000
  const probe = createCompatibilityProbe({
    profileDir: dir, platform: 'darwin', arch: 'arm64',
    config: { url: 'https://feed.test/mac-arm64/' },
    fetchImpl, now: () => clock, runtimeVersion: DEVELOP,
  })
  const report = await probe.getReport({ channel: 'stable' })
  assert.equal(report.status, 'ok')
  assert.equal(report.targetVersion, STABLE)
  assert.equal(report.runtimeVersion, DEVELOP)
  assert.deepEqual(report.plugins.map(plugin => plugin.name), ['alpha', 'beta'])
  assert.deepEqual(report.blockers.map(plugin => plugin.name), ['alpha'])
  assert.equal(report.blockers[0].requirements['engines.dsh'], '>=0.4.1-alpha.1 <0.5.0-0')
  assert.equal(report.checkedAt, 1000)
  await probe.getReport({ channel: 'stable' })
  assert.equal(calls.length, 1)
  clock = 2000
  await probe.getReport({ channel: 'stable', refresh: true })
  assert.equal(calls.length, 2)
  const develop = await probe.getChannelVersion('develop', true)
  assert.equal(develop.version, DEVELOP)
  assert.match(develop.feedUrl, /develop-mac\.yml$/)
  assert.equal((await probe.getChannelVersion('stable')).version, STABLE)
  await assert.rejects(() => probe.getChannelVersion('bogus'), /unsupported/)
})

test('probe fails soft when the feed or profile is unavailable', async (t) => {
  const dir = profileFixture(t, [{ name: 'alpha', engines: { dsh: RANGE } }])
  const noConfig = createCompatibilityProbe({ profileDir: dir, config: null, fetchImpl: async () => { throw new Error('should not fetch') } })
  const unavailable = await noConfig.getReport({ channel: 'stable' })
  assert.equal(unavailable.status, 'unavailable')
  assert.equal(unavailable.reason, 'no-update-source')
  assert.deepEqual(unavailable.blockers, [])
  const failing = createCompatibilityProbe({
    profileDir: dir, platform: 'darwin', arch: 'arm64', config: { url: 'https://feed.test/mac/' },
    fetchImpl: async () => new Response('down', { status: 503 }),
  })
  const failed = await failing.getReport({ channel: 'stable' })
  assert.equal(failed.status, 'unavailable')
  assert.equal(failed.reason, 'feed-http-503')
  const missingProfile = createCompatibilityProbe({
    profileDir: join(dir, 'missing'), platform: 'darwin', arch: 'arm64', config: { url: 'https://feed.test/mac/' },
    fetchImpl: async () => new Response(`version: ${STABLE}\n`),
  })
  const errored = await missingProfile.getReport({ channel: 'stable' })
  assert.equal(errored.status, 'error')
  assert.equal(errored.targetVersion, STABLE)
  assert.equal(typeof errored.reason, 'string')
})

test('candidate checks resolve the manifest from the first registry that answers', async (t) => {
  const dir = profileFixture(t, [{ name: 'alpha', engines: { dsh: RANGE } }])
  const routes = {
    'https://feed.test/mac-arm64/stable-mac.yml': `version: ${STABLE}\n`,
    'https://registry.npmjs.org/candidate/2.0.0': { name: 'candidate', version: '2.0.0', engines: { dsh: '>=0.4.1-alpha.1 <0.5.0-0' } },
    'https://registry.npmjs.org/candidate/1.5.0': { name: 'candidate', version: '1.5.0', engines: { dsh: RANGE } },
    'https://registry.npmjs.org/candidate/0.9.0': { status: 404 },
    'https://registry.npmjs.org/broken/1.0.0': new Error('offline'),
    'https://registry.npmmirror.com/broken/1.0.0': { name: 'broken', version: '1.0.0', engines: { dsh: RANGE } },
  }
  const { fetchImpl, calls } = fetcher(routes)
  const probe = createCompatibilityProbe({
    profileDir: dir, platform: 'darwin', arch: 'arm64', config: { url: 'https://feed.test/mac-arm64/' }, fetchImpl,
  })
  const incompatible = await probe.checkCandidate({ name: 'candidate', version: '2.0.0' })
  assert.equal(incompatible.status, 'ok')
  assert.equal(incompatible.stableVersion, STABLE)
  assert.equal(incompatible.compatible, false)
  assert.equal(incompatible.requirements['engines.dsh'], '>=0.4.1-alpha.1 <0.5.0-0')
  const compatible = await probe.checkCandidate({ name: 'candidate', version: '1.5.0' })
  assert.equal(compatible.compatible, true)
  assert.deepEqual(compatible.requirements, {})
  const fallback = await probe.checkCandidate({ name: 'broken', version: '1.0.0' })
  assert.equal(fallback.status, 'ok')
  assert.equal(fallback.registry, 'https://registry.npmmirror.com')
  assert.equal(fallback.compatible, true)
  assert.equal(calls.filter(url => url.includes('broken/1.0.0')).length, 2)
  const beforeCacheCount = calls.length
  await probe.checkCandidate({ name: 'candidate', version: '1.5.0' })
  assert.equal(calls.length, beforeCacheCount)
  assert.equal((await probe.checkCandidate({ name: 'candidate', version: '0.9.0' })).status, 'not-found')
  assert.equal((await probe.checkCandidate({ name: '', version: '1.0.0' })).status, 'invalid')
  assert.equal((await probe.checkCandidate({ name: 'candidate', version: 'nope' })).status, 'invalid')
})

async function launchRoutes(t, env) {
  const previous = {}
  for (const key of Object.keys(env)) {
    previous[key] = process.env[key]
    process.env[key] = env[key]
  }
  const originalFetch = globalThis.fetch
  const routes = new Map()
  const ctx = {
    connection: { admit: () => ({ peer: { principal: { kind: 'owner' } } }) },
    effect: (register) => register(),
    webServer: { register: ({ path, handler }) => { routes.set(path, handler); return () => routes.delete(path) } },
  }
  t.after(() => {
    globalThis.fetch = originalFetch
    for (const key of Object.keys(env)) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
  })
  apply(ctx, {})
  assert.deepEqual([...routes.keys()], ['/update-watch/version', COMPAT_ENDPOINT, COMPAT_CANDIDATE_ENDPOINT])
  const server = createServer((request, response) => {
    const handler = routes.get(new URL(request.url, 'http://localhost').pathname)
    if (handler) return handler(request, response)
    response.writeHead(404).end()
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections() }))
  const base = `http://127.0.0.1:${server.address().port}`
  return { request: (path, options) => originalFetch(base + path, options) }
}

test('Host compatibility routes report blockers and check candidates', async (t) => {
  const dir = profileFixture(t, [
    { name: 'alpha', version: '1.0.0', engines: { dsh: '>=0.4.1-alpha.1 <0.5.0-0' } },
    { name: 'beta', version: '2.0.0', engines: { dsh: RANGE } },
  ])
  const updateFile = join(dir, 'app-update.yml')
  writeFileSync(updateFile, 'provider: generic\nurl: https://feed.test/mac-arm64/\nchannel: develop\n')
  const prefix = channelFilePrefix(process.platform, process.arch)
  const stableUrl = `https://feed.test/mac-arm64/stable${prefix}.yml`
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.href
    if (url.startsWith('https://feed.test/')) {
      if (url === stableUrl) return new Response(`version: ${STABLE}\n`, { status: 200 })
      return new Response('missing', { status: 404 })
    }
    if (url === 'https://registry.npmjs.org/candidate/2.0.0') {
      return Response.json({ name: 'candidate', version: '2.0.0', engines: { dsh: '>=0.4.1-alpha.1 <0.5.0-0' } })
    }
    return originalFetch(input, init)
  }
  const { request } = await launchRoutes(t, {
    DSH_PROFILE_DIR: dir,
    DSH_DESKTOP_APP_UPDATE_YML: updateFile,
    DSH_CLIENT_VERSION: DEVELOP,
  })
  const report = await (await request(`${COMPAT_ENDPOINT}?channel=stable`)).json()
  assert.equal(report.status, 'ok')
  assert.equal(report.targetVersion, STABLE)
  assert.deepEqual(report.blockers.map(plugin => plugin.name), ['alpha'])
  assert.equal(report.plugins.length, 2)
  const invalid = await request(`${COMPAT_ENDPOINT}?channel=bogus`)
  assert.equal(invalid.status, 400)
  const candidate = await (await request(`${COMPAT_CANDIDATE_ENDPOINT}?name=candidate&version=2.0.0`)).json()
  assert.equal(candidate.status, 'ok')
  assert.equal(candidate.compatible, false)
  const post = await request(COMPAT_ENDPOINT, { method: 'POST' })
  assert.equal(post.status, 405)
})
