import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')

const settle = async () => {
  for (let index = 0; index < 6; index += 1) await new Promise(resolve => setImmediate(resolve))
}

function findAll(node, predicate, found = []) {
  if (node === null || node === undefined) return found
  if (Array.isArray(node)) { for (const child of node) findAll(child, predicate, found); return found }
  if (typeof node !== 'object') return found
  if (predicate(node)) found.push(node)
  if (Array.isArray(node.children)) for (const child of node.children) findAll(child, predicate, found)
  return found
}

function textOf(node) {
  const parts = []
  const visit = value => {
    if (value === null || value === undefined) return
    if (Array.isArray(value)) { for (const child of value) visit(child); return }
    if (typeof value === 'string' || typeof value === 'number') { parts.push(String(value)); return }
    if (typeof value === 'object' && Array.isArray(value.children)) { for (const child of value.children) visit(child) }
  }
  visit(node)
  return parts.join(' ')
}

/** Mount UpdateChannelRow with stateful hooks and a stubbed Desktop bridge. */
function createHarness(t, options = {}) {
  let definition
  const state = []
  const refs = []
  const effectStates = []
  let index = 0
  let refIndex = 0
  let effectIndex = 0
  let pendingEffects = []
  const registrations = []
  const effects = []
  const requests = []
  const setCalls = []
  let channelState = { channel: 'develop', unlocked: false, changing: false }
  const channelListeners = new Set()
  const channels = {
    get: async () => channelState,
    subscribe(listener) { channelListeners.add(listener); return () => channelListeners.delete(listener) },
    set: async target => {
      setCalls.push(target)
      return typeof options.onSet === 'function' ? options.onSet(target, channelState) : { kind: 'applied', state: { ...channelState, channel: target } }
    },
    unlockNightly: async () => ({ kind: 'applied', state: channelState }),
  }
  const updates = {
    status: async () => ({ phase: 'idle' }),
    subscribe: () => () => {},
    open: async () => {},
    channels,
  }
  const fetch = async (path) => {
    requests.push(path)
    if (path.startsWith('/update-watch/compat?')) {
      if (typeof options.fetchReport === 'function') return { ok: true, json: async () => options.fetchReport(path) }
      const channel = /channel=([^&]+)/.exec(path)?.[1] ?? 'stable'
      const report = channel === 'stable'
        ? { status: 'ok', channel: 'stable', targetVersion: '0.4.0-rc.2', plugins: [], blockers: [] }
        : { status: 'ok', channel, targetVersion: '0.4.1-alpha.2', plugins: [], blockers: [] }
      return { ok: true, json: async () => report }
    }
    throw new Error('unexpected fetch ' + path)
  }
  const react = {
    createElement(type, props, ...children) {
      const flat = children.flat(Infinity)
      if (typeof type === 'function') return type({ ...(props ?? {}), children: flat })
      return { type, props: props ?? {}, children: flat }
    },
    useState(initial) {
      const at = index++
      if (!(at in state)) state[at] = typeof initial === 'function' ? initial() : initial
      return [state[at], value => { state[at] = typeof value === 'function' ? value(state[at]) : value }]
    },
    useEffect(fn, deps) {
      const at = effectIndex++
      const previous = effectStates[at]
      const same = previous !== undefined && deps !== undefined && previous.deps !== undefined
        && previous.deps.length === deps.length && deps.every((dep, position) => Object.is(dep, previous.deps[position]))
      if (same) return
      effectStates[at] = { deps }
      pendingEffects.push({ at, fn })
    },
    useRef(initial) { const at = refIndex++; if (!(at in refs)) refs[at] = { current: initial }; return refs[at] },
  }
  const reactDom = { createPortal: (children, container) => ({ type: 'portal', props: {}, children, container }) }
  const window = {
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    __ModuleLoader__: { load(value) { definition = value } },
    addEventListener() {},
    removeEventListener() {},
    dshDesktop: { protocolVersion: 1, updates },
  }
  const document = {
    visibilityState: 'visible',
    addEventListener() {},
    removeEventListener() {},
    querySelector: () => null,
    createElement: () => ({ setAttribute() {}, append() {}, remove() {} }),
  }
  vm.runInNewContext(source, {
    window, document, console, fetch,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    AbortController, crypto: globalThis.crypto,
    encodeURIComponent, parseFloat, Number,
  })
  const module = definition.factory((id) => {
    if (id === 'react') return react
    if (id === 'react-dom') return reactDom
    throw new Error('unexpected require: ' + id)
  })
  const dictionary = module.__test.DICTIONARIES.en
  const translate = (key, params = {}) => (dictionary[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
  const manager = {
    async listBundles() { return { ok: true, value: [] } },
    async listVersions() { return { ok: true, value: { status: 'refused', reason: 'none', attempts: [] } } },
    async updateBundle() { throw new Error('not expected') },
  }
  const ctx = {
    remote: { pluginManager: manager, $on: () => () => {} },
    locale: { register: () => () => {}, bind: () => translate },
    slots: { inject(_name, callback) { callback() }, register(spec, component) { registrations.push({ spec, component }); return () => {} } },
    effect(fn) { const cleanup = fn(); effects.push(cleanup) },
    get() { return undefined },
  }
  module.apply(ctx)
  const instance = module.__test.getInstance()
  t.after(() => { for (const cleanup of effects.reverse()) if (typeof cleanup === 'function') cleanup() })
  const emitChannel = next => {
    channelState = next
    for (const listener of channelListeners) listener(next)
  }
  function render() {
    index = 0
    refIndex = 0
    effectIndex = 0
    pendingEffects = []
    const tree = instance.UpdateChannelRow({ t: translate })
    for (const { at, fn } of pendingEffects) {
      const previous = effectStates[at]
      if (previous !== undefined && typeof previous.cleanup === 'function') previous.cleanup()
      const cleanup = fn()
      effectStates[at].cleanup = cleanup
    }
    return tree
  }
  return { render, emitChannel, requests, setCalls, channels, translate, instance }
}

const BLOCKER = {
  name: 'bad-plugin', version: '1.0.0', compatible: false,
  requirements: { 'engines.dsh': '>=0.4.1-alpha.1 <0.5.0-0' },
}

test('stable status shows blockers and switching asks before applying', async (t) => {
  const harness = createHarness(t, {
    fetchReport: path => ({ status: 'ok', channel: path.includes('channel=stable') ? 'stable' : 'develop', targetVersion: path.includes('channel=stable') ? '0.4.0-rc.2' : '0.4.1-alpha.2', plugins: [BLOCKER], blockers: [BLOCKER] }),
  })
  await settle()
  let tree = harness.render()
  await settle()
  tree = harness.render()
  const status = findAll(tree, node => node.props !== undefined && node.props['data-update-watch-stable-compat'] !== undefined)[0]
  assert.ok(status)
  assert.equal(status.props['data-state'], 'blocked')
  assert.match(textOf(status), /1 enabled plugin\(s\) do not support Stable 0\.4\.0-rc\.2\./)
  assert.match(textOf(status), /bad-plugin 1\.0\.0/)
  const select = findAll(tree, node => node.props !== undefined && node.props['data-update-watch-channel-select'] !== undefined)[0]
  assert.ok(select)
  assert.equal(select.props.value, 'develop')
  select.props.onChange({ target: { value: 'stable' } })
  await settle()
  tree = harness.render()
  let warning = findAll(tree, node => node.props !== undefined && node.props['data-update-watch-channel-warning'] !== undefined)[0]
  assert.ok(warning)
  assert.equal(warning.props['data-update-watch-channel-warning'], 'incompatible')
  assert.match(textOf(warning), /Switch to Stable\?/)
  assert.match(textOf(warning), /bad-plugin 1\.0\.0/)
  assert.match(textOf(warning), /engines\.dsh >=0\.4\.1-alpha\.1/)
  assert.deepEqual(harness.setCalls, [])
  const confirm = findAll(warning, node => node.props !== undefined && node.props['data-update-watch-channel-confirm'] !== undefined)[0]
  assert.ok(confirm)
  confirm.props.onClick()
  await settle()
  tree = harness.render()
  assert.deepEqual(harness.setCalls, ['stable'])
  warning = findAll(tree, node => node.props !== undefined && node.props['data-update-watch-channel-warning'] !== undefined)[0]
  assert.equal(warning, undefined)
  assert.match(textOf(tree), /Update channel changed to Stable\./)
  assert.ok(harness.requests.some(path => path.includes('/update-watch/compat?channel=stable') && path.includes('refresh=1')))
})

test('cancelling the pre-switch warning leaves the channel unchanged', async (t) => {
  const harness = createHarness(t, {
    fetchReport: () => ({ status: 'ok', channel: 'stable', targetVersion: '0.4.0-rc.2', plugins: [BLOCKER], blockers: [BLOCKER] }),
  })
  await settle()
  let tree = harness.render()
  await settle()
  tree = harness.render()
  const select = findAll(tree, node => node.props !== undefined && node.props['data-update-watch-channel-select'] !== undefined)[0]
  select.props.onChange({ target: { value: 'stable' } })
  await settle()
  tree = harness.render()
  const warning = findAll(tree, node => node.props !== undefined && node.props['data-update-watch-channel-warning'] !== undefined)[0]
  assert.ok(warning)
  const cancel = findAll(warning, node => node.props !== undefined && node.props['data-update-watch-channel-cancel'] !== undefined)[0]
  assert.ok(cancel)
  cancel.props.onClick()
  tree = harness.render()
  assert.equal(findAll(tree, node => node.props !== undefined && node.props['data-update-watch-channel-warning'] !== undefined).length, 0)
  assert.deepEqual(harness.setCalls, [])
})

test('a compatible switch applies immediately and an unverified switch still warns', async (t) => {
  const clean = createHarness(t, {})
  await settle()
  let tree = clean.render()
  await settle()
  tree = clean.render()
  const select = findAll(tree, node => node.props !== undefined && node.props['data-update-watch-channel-select'] !== undefined)[0]
  select.props.onChange({ target: { value: 'stable' } })
  await settle()
  tree = clean.render()
  assert.deepEqual(clean.setCalls, ['stable'])
  assert.equal(findAll(tree, node => node.props !== undefined && node.props['data-update-watch-channel-warning'] !== undefined).length, 0)
  assert.match(textOf(tree), /Update channel changed to Stable\./)

  const unverified = createHarness(t, {
    fetchReport: path => path.includes('refresh=1')
      ? { status: 'unavailable', channel: 'stable', targetVersion: null, reason: 'feed-unreachable', plugins: [], blockers: [] }
      : { status: 'ok', channel: 'stable', targetVersion: '0.4.0-rc.2', plugins: [], blockers: [] },
  })
  await settle()
  tree = unverified.render()
  await settle()
  tree = unverified.render()
  const unverifiedSelect = findAll(tree, node => node.props !== undefined && node.props['data-update-watch-channel-select'] !== undefined)[0]
  unverifiedSelect.props.onChange({ target: { value: 'stable' } })
  await settle()
  tree = unverified.render()
  const warning = findAll(tree, node => node.props !== undefined && node.props['data-update-watch-channel-warning'] !== undefined)[0]
  assert.ok(warning)
  assert.equal(warning.props['data-update-watch-channel-warning'], 'unverified')
  assert.match(textOf(warning), /Could not check enabled plugins against Stable: feed-unreachable/)
  assert.deepEqual(unverified.setCalls, [])
  const confirm = findAll(warning, node => node.props !== undefined && node.props['data-update-watch-channel-confirm'] !== undefined)[0]
  confirm.props.onClick()
  await settle()
  assert.deepEqual(unverified.setCalls, ['stable'])
})

test('a failed channel change reports the Host failure reason', async (t) => {
  const harness = createHarness(t, {
    onSet: () => ({ kind: 'failed', reason: 'permission' }),
  })
  await settle()
  let tree = harness.render()
  await settle()
  tree = harness.render()
  const select = findAll(tree, node => node.props !== undefined && node.props['data-update-watch-channel-select'] !== undefined)[0]
  select.props.onChange({ target: { value: 'stable' } })
  await settle()
  tree = harness.render()
  assert.match(textOf(tree), /Could not change the update channel: Permission denied/)
})
