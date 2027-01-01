import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')

/** Compare plain JSON so objects built inside the vm sandbox match host-realm expectations. */
const plain = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))
const same = (actual, expected) => assert.deepEqual(plain(actual), plain(expected))

function makeReact() {
  return {
    createElement(type, props, ...children) {
      const flat = children.flat(Infinity)
      if (typeof type === 'function') return type({ ...(props ?? {}), children: flat })
      return { type, props: props ?? {}, children: flat }
    },
    useState(initial) {
      return [typeof initial === 'function' ? initial() : initial, () => {}]
    },
    useEffect() {},
    useRef(initial) { return { current: initial } },
  }
}

function createSandbox(seed = {}) {
  let definition
  const store = new Map(Object.entries(seed))
  const localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)) },
    removeItem: key => { store.delete(key) },
  }
  const windowListeners = new Map()
  const window = {
    localStorage,
    __ModuleLoader__: {
      load(value) { definition = value },
    },
    addEventListener(type, listener) {
      const list = windowListeners.get(type) ?? []
      list.push(listener)
      windowListeners.set(type, list)
    },
    removeEventListener(type, listener) {
      const list = windowListeners.get(type) ?? []
      windowListeners.set(type, list.filter(entry => entry !== listener))
    },
    dispatchEvent() {},
  }
  const documentListeners = new Map()
  const document = {
    visibilityState: 'visible',
    addEventListener(type, listener) {
      const list = documentListeners.get(type) ?? []
      list.push(listener)
      documentListeners.set(type, list)
    },
    removeEventListener(type, listener) {
      const list = documentListeners.get(type) ?? []
      documentListeners.set(type, list.filter(entry => entry !== listener))
    },
  }
  const sandbox = {
    window, document, console, localStorage,
    setTimeout, clearTimeout, setInterval, clearInterval,
    AbortController: globalThis.AbortController,
    crypto: globalThis.crypto,
  }
  vm.runInNewContext(source, sandbox)
  assert.ok(definition, 'the client half registers through window.__ModuleLoader__.load')
  assert.equal(definition.id, 'dsh-update-watch')
  const react = makeReact()
  const reactDom = {
    createPortal: (children, container) => ({ type: 'portal', props: {}, children, container }),
  }
  const module = definition.factory(name => {
    if (name === 'react') return react
    if (name === 'react-dom') return reactDom
    throw new Error('unexpected require: ' + name)
  })
  return { definition, module, react, reactDom, store, window, document, windowListeners, documentListeners, test: module.__test }
}

function versionEntry(version, extra = {}) {
  return { version, tags: [], prerelease: version.includes('-'), bundle: true, ...extra }
}

function listed(versions, options = {}) {
  return {
    ok: true,
    value: {
      status: 'listed',
      installed: options.installed ?? '1.0.0',
      registry: options.registry === undefined ? null : options.registry,
      attempts: [],
      versions,
      omitted: 0,
    },
  }
}

function bundleEntry(name, version, extra = {}) {
  return {
    name, version, installed: true, official: false, availability: 'profile', enabled: true,
    removable: true, update: 'registry', rows: [], overrides: [], ...extra,
  }
}

function createManager(config) {
  const calls = { listBundles: 0, listVersions: [], updateBundle: [] }
  const manager = {
    calls,
    async listBundles(options) {
      calls.listBundles += 1
      const result = typeof config.listBundles === 'function' ? config.listBundles(calls) : config.listBundles
      if (result instanceof Error) throw result
      return result
    },
    async listVersions(name, options, signal) {
      calls.listVersions.push({ name, options, signal })
      const source = config.versions
      const result = typeof source === 'function' ? source(name, calls) : source?.[name]
      if (result instanceof Error) throw result
      return result
    },
    async updateBundle(name, version, options) {
      calls.updateBundle.push({ name, version, options })
      if (typeof config.updateBundle === 'function') return config.updateBundle(name, version, options, calls)
      return {
        ok: true,
        value: {
          from: '1.0.0', to: version, step: 'install',
          result: { application: 'applied', stage: 'install', changed: true, target: name },
        },
      }
    },
  }
  return manager
}

function controllerHarness(sandbox, manager) {
  const handlers = new Map()
  const effects = []
  const registrations = []
  const ctx = {
    remote: {
      pluginManager: manager,
      $on(name, listener) {
        const list = handlers.get(name) ?? []
        list.push(listener)
        handlers.set(name, list)
        return () => {
          const current = handlers.get(name) ?? []
          handlers.set(name, current.filter(entry => entry !== listener))
        }
      },
    },
    locale: {
      register() { return () => {} },
      bind() { return (key, params) => key },
    },
    slots: {
      inject(_name, callback) { callback() },
      register(spec, component) { registrations.push({ spec, component }); return () => {} },
    },
    effect(fn) { const cleanup = fn(); effects.push(cleanup) },
    get() { return undefined },
  }
  const controller = sandbox.test.createWatchController(ctx)
  return {
    controller, ctx, handlers, effects, registrations,
    windowListeners: sandbox.windowListeners, documentListeners: sandbox.documentListeners,
  }
}

test('version candidates follow the Plugins page rules', () => {
  const { test: helpers } = createSandbox()
  assert.equal(helpers.installable(versionEntry('1.0.0')), true)
  assert.equal(helpers.installable(versionEntry('1.0.0', { bundle: false })), false)
  assert.equal(helpers.installable(versionEntry('1.0.0', { incompatible: { version: '1.0.0' } })), false)
  const versions = [
    versionEntry('1.4.0-beta.1'),
    versionEntry('1.3.0', { deprecated: 'broken' }),
    versionEntry('1.2.0', { bundle: false }),
    versionEntry('1.1.0', { incompatible: { version: '1.1.0' } }),
    versionEntry('1.0.1'),
    versionEntry('1.0.0'),
  ]
  const list = { status: 'listed', installed: '0.9.0', registry: null, versions, attempts: [], omitted: 0 }
  assert.equal(helpers.updateCandidate(list).version, '1.0.1')
  assert.equal(helpers.updateCandidate(list, true).version, '1.4.0-beta.1')
  assert.equal(helpers.updateCandidate({ status: 'refused', versions }, false), undefined)
  assert.equal(helpers.updateCandidate({ status: 'listed', versions: [] }, false), undefined)
})

test('outcome classification mirrors every Host update result', () => {
  const { test: helpers } = createSandbox()
  const item = { name: 'foo', from: '1.0.0', to: '1.1.0' }
  const change = (application, extra = {}) => ({ application, stage: 'install', changed: true, target: 'foo', ...extra })

  const refused = helpers.outcomeOfUpdate({ step: 'check', result: change('failed', { error: { code: 'invalid-spec', diagnostic: 'not a version newer than 1.0.0' } }) }, item)
  assert.equal(refused.key, 'updateRefused')
  assert.equal(refused.action, 'retry')
  assert.match(refused.detail, /not a version newer than 1\.0\.0/)

  assert.equal(helpers.outcomeOfUpdate({ step: 'remove', result: change('failed', { error: { code: 'operation-error' } }) }, item).key, 'updateRemoveFailed')

  const done = helpers.outcomeOfUpdate({ step: 'install', result: change('applied') }, item)
  assert.equal(done.key, 'updateDone')
  assert.equal(done.tone, 'ok')
  assert.equal(done.action, undefined)

  const restart = helpers.outcomeOfUpdate({ step: 'install', result: change('restart-required') }, item)
  assert.equal(restart.key, 'updateRestart')
  assert.equal(restart.tone, 'warn')

  const kept = helpers.outcomeOfUpdate({ step: 'install', result: change('failed', { error: { code: 'operation-error', diagnostic: 'boom' } }) }, item)
  assert.equal(kept.key, 'updateKept')
  assert.equal(kept.action, 'retry')
  assert.match(kept.detail, /boom/)

  const restored = helpers.outcomeOfUpdate({
    step: 'install',
    result: change('failed', { error: { code: 'operation-error', diagnostic: 'boom' } }),
    restore: change('applied'),
  }, item)
  assert.equal(restored.key, 'updateRestored')
  assert.equal(restored.action, 'retry')

  const broken = helpers.outcomeOfUpdate({
    step: 'install',
    result: change('failed'),
    restore: change('failed'),
  }, item)
  assert.equal(broken.key, 'updateBroken')
  assert.equal(broken.action, 'openPlugins')

  const approval = helpers.outcomeOfUpdate({
    step: 'install',
    result: change('failed', { pendingBuilds: ['sharp', '', 7] }),
  }, item)
  assert.equal(approval.key, 'updateNeedsApproval')
  assert.equal(approval.action, 'approve')
  same(approval.pendingBuilds, ['sharp'])

  const brokenPending = helpers.outcomeOfUpdate({
    step: 'install',
    result: change('failed', { pendingBuilds: ['sharp'] }),
    restore: change('failed'),
  }, item)
  assert.equal(brokenPending.key, 'updateBroken')
  assert.equal(brokenPending.pendingBuilds, undefined)

  assert.equal(helpers.outcomeOfUpdate(undefined, item).key, 'updateUnknown')
})

test('findUpdates checks only installed registry bundles', async () => {
  const { test: helpers } = createSandbox()
  const bundles = [
    bundleEntry('foo', '1.0.0', { meta: { title: { en: 'Foo', zh: '福' } } }),
    bundleEntry('linked', '1.0.0', { update: undefined }),
    bundleEntry('gitbundle', '1.0.0', { update: 'git' }),
    bundleEntry('official', '1.0.0', { official: true }),
    bundleEntry('absent', '1.0.0', { installed: false }),
  ]
  const manager = createManager({
    listBundles: { ok: true, value: bundles },
    versions: {
      foo: listed([versionEntry('1.2.0'), versionEntry('1.1.0')], { registry: 'https://registry.npmjs.org/', installed: '1.0.0' }),
      linked: listed([versionEntry('9.0.0')]),
    },
  })
  const result = await helpers.findUpdates(manager, {})
  same(manager.calls.listVersions.map(call => call.name), ['foo'])
  assert.equal(result.updates.length, 1)
  same(result.updates[0], {
    name: 'foo', from: '1.0.0', to: '1.2.0',
    registry: 'https://registry.npmjs.org/',
    title: { en: 'Foo', zh: '福' },
  })
  same(result.targetVersions, { foo: '1.0.0' })
  same(result.failedNames, [])
  assert.equal(result.total, 1)
  assert.equal(manager.calls.listVersions[0].options.registry, undefined)
})

test('findUpdates isolates per-bundle failures and rejects an inventory failure', async () => {
  const { test: helpers } = createSandbox()
  const bundles = [
    bundleEntry('okay', '1.0.0'),
    bundleEntry('refused', '1.0.0'),
    bundleEntry('thrown', '1.0.0'),
  ]
  const manager = createManager({
    listBundles: { ok: true, value: bundles },
    versions: {
      okay: listed([versionEntry('1.1.0')]),
      refused: { ok: false, error: { message: 'registry down' } },
      thrown: new Error('boom'),
    },
  })
  const result = await helpers.findUpdates(manager, {})
  same(result.updates.map(entry => entry.name), ['okay'])
  same([...result.failedNames].sort(), ['refused', 'thrown'])
  same(result.targetVersions, { okay: '1.0.0', refused: '1.0.0', thrown: '1.0.0' })

  const broken = createManager({ listBundles: { ok: false, error: { message: 'no profile' } }, versions: {} })
  await assert.rejects(() => helpers.findUpdates(broken, {}), /no profile/)
  const thrown = createManager({ listBundles: new Error('gone'), versions: {} })
  await assert.rejects(() => helpers.findUpdates(thrown, {}), /gone/)
  const empty = createManager({ listBundles: { ok: true, value: [] }, versions: {} })
  same((await helpers.findUpdates(empty, {})).updates, [])
})

test('findUpdates stops on abort and honours includePrereleases', async () => {
  const { test: helpers } = createSandbox()
  const bundles = [bundleEntry('foo', '1.0.0')]
  const manager = createManager({
    listBundles: { ok: true, value: bundles },
    versions: { foo: listed([versionEntry('2.0.0-beta.1'), versionEntry('1.1.0')]) },
  })
  const stable = await helpers.findUpdates(manager, {})
  assert.equal(stable.updates[0].to, '1.1.0')
  const pre = await helpers.findUpdates(manager, { includePrereleases: true })
  assert.equal(pre.updates[0].to, '2.0.0-beta.1')
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(() => helpers.findUpdates(manager, { signal: controller.signal }), /aborted/i)
})

test('checkWithTimeout gives up on a hanging lookup', async () => {
  const { test: helpers } = createSandbox()
  const manager = createManager({
    listBundles: new Promise(() => {}),
    versions: {},
  })
  await assert.rejects(() => helpers.checkWithTimeout(manager, {}, 25), /Timed out/)
})

test('settings and dismissals are normalized, persisted and bounded', () => {
  const seeded = JSON.stringify({ autoCheck: false, intervalMinutes: 7, includePrereleases: true })
  const sandbox = createSandbox({ 'dsh-update-watch:settings:v1': seeded })
  const { test: helpers } = sandbox
  same(helpers.readSettings(), {
    autoCheck: false, intervalMinutes: 10, includePrereleases: true,
    showHarnessIdle: false, showNotice: true, showIndicator: true,
  })
  same(helpers.normalizeSettings(undefined), helpers.DEFAULT_SETTINGS)
  same(helpers.normalizeSettings({ intervalMinutes: 30, autoCheck: 'yes' }), {
    autoCheck: true, intervalMinutes: 30, includePrereleases: false,
    showHarnessIdle: false, showNotice: true, showIndicator: true,
  })
  same(helpers.readDismissed(), {})
  const many = Object.fromEntries(Array.from({ length: 90 }, (_, index) => ['pkg' + index, '1.0.' + index]))
  const trimmed = helpers.trimDismissed(many)
  assert.equal(Object.keys(trimmed).length, 80)
  assert.equal(trimmed.pkg0, undefined)
  assert.equal(trimmed.pkg89, '1.0.89')
  helpers.writeJSON(helpers.DISMISSED_KEY, { foo: '1.1.0', bad: 4 })
  same(helpers.readDismissed(), { foo: '1.1.0' })
})

test('controller exposes updates from a check and keeps them across failed lookups', async t => {
  const sandbox = createSandbox()
  const { test: helpers } = sandbox
  let failVersions = false
  const manager = createManager({
    listBundles: () => ({ ok: true, value: [bundleEntry('foo', '1.0.0', { meta: { title: 'Foo' } })] }),
    versions: () => failVersions
      ? { ok: false, error: { message: 'network down' } }
      : listed([versionEntry('1.1.0')], { registry: 'https://registry.example/' }),
  })
  const { controller } = controllerHarness(sandbox, manager)
  t.after(() => controller.dispose())
  await controller.checkNow()
  let state = controller.getState()
  assert.equal(state.checking, false)
  assert.equal(typeof state.lastCheckedAt, 'number')
  assert.equal(state.checkError, null)
  same(state.updates.map(entry => [entry.name, entry.to, entry.title]), [['foo', '1.1.0', 'Foo']])

  failVersions = true
  await controller.checkNow()
  state = controller.getState()
  same(state.updates.map(entry => entry.name), ['foo'])
  assert.equal(state.checkError, null)

  manager.listBundles = async () => ({ ok: false, error: { message: 'inventory unavailable' } })
  await controller.checkNow()
  state = controller.getState()
  assert.equal(state.updates.length, 1)
  assert.equal(state.checkError, 'inventory unavailable')
  assert.equal(state.notice.key, 'checkFailed')
  assert.equal(state.notice.tone, 'error')
})

test('controller dismisses by version and shows a newer release again', async t => {
  const sandbox = createSandbox()
  let nextVersion = '1.1.0'
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions: () => listed([versionEntry(nextVersion)]),
  })
  const { controller } = controllerHarness(sandbox, manager)
  t.after(() => controller.dispose())
  await controller.checkNow()
  controller.dismissAll()
  let state = controller.getState()
  same(state.dismissed, { foo: '1.1.0' })
  same(sandbox.test.visibleUpdates(state), [])
  same(JSON.parse(sandbox.store.get('dsh-update-watch:dismissed:v1')), { foo: '1.1.0' })
  nextVersion = '1.2.0'
  await controller.checkNow()
  state = controller.getState()
  assert.equal(sandbox.test.visibleUpdates(state).length, 1)
  assert.equal(sandbox.test.visibleUpdates(state)[0].to, '1.2.0')
  controller.resetDismissed()
  same(controller.getState().dismissed, {})
})

test('controller runs an update with a request id and clears the row on success', async t => {
  const sandbox = createSandbox()
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions: { foo: listed([versionEntry('1.1.0')], { registry: 'https://registry.example/' }) },
  })
  const { controller } = controllerHarness(sandbox, manager)
  t.after(() => controller.dispose())
  await controller.checkNow()
  const result = await controller.update('foo')
  assert.equal(result.ok, true)
  assert.equal(manager.calls.updateBundle.length, 1)
  const call = manager.calls.updateBundle[0]
  assert.equal(call.name, 'foo')
  assert.equal(call.version, '1.1.0')
  assert.equal(call.options.registry, 'https://registry.example/')
  assert.equal(typeof call.options.requestId, 'string')
  assert.ok(call.options.requestId.length > 0)
  assert.equal(call.options.approvedBuilds, undefined)
  const state = controller.getState()
  same(state.updates, [])
  same(state.rows, {})
  assert.equal(state.busy, null)
  assert.equal(state.notice.key, 'updateDone')
  assert.equal(state.notice.tone, 'ok')
})

test('controller asks for build approval and retries with the pending scripts', async t => {
  const sandbox = createSandbox()
  let attempt = 0
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions: { foo: listed([versionEntry('1.1.0')]) },
    updateBundle(name, version, options) {
      attempt += 1
      if (attempt === 1) {
        return {
          ok: true,
          value: {
            from: '1.0.0', to: version, step: 'install',
            result: {
              application: 'failed', stage: 'install', changed: false, target: name,
              pendingBuilds: ['sharp'],
              error: { code: 'operation-error', diagnostic: 'build blocked' },
            },
          },
        }
      }
      return {
        ok: true,
        value: {
          from: '1.0.0', to: version, step: 'install',
          result: { application: 'applied', stage: 'install', changed: true, target: name, approvedBuilds: options.approvedBuilds },
        },
      }
    },
  })
  const { controller } = controllerHarness(sandbox, manager)
  t.after(() => controller.dispose())
  await controller.checkNow()
  const failed = await controller.update('foo')
  assert.equal(failed.ok, false)
  let state = controller.getState()
  assert.equal(state.rows.foo.phase, 'approval')
  same(state.rows.foo.pendingBuilds, ['sharp'])
  assert.equal(state.rows.foo.outcome.key, 'updateNeedsApproval')

  const retried = await controller.approveBuilds('foo')
  assert.equal(retried.ok, true)
  assert.equal(manager.calls.updateBundle.length, 2)
  same(manager.calls.updateBundle[1].options.approvedBuilds, ['sharp'])
  state = controller.getState()
  same(state.updates, [])
  same(state.rows, {})
  assert.equal(state.notice.key, 'updateDone')
})

test('controller updates all visible plugins in order and reports a partial failure', async t => {
  async function runScenario(failSecond) {
    const sandbox = createSandbox()
    const manager = createManager({
      listBundles: {
        ok: true,
        value: [bundleEntry('alpha', '1.0.0'), bundleEntry('beta', '1.0.0')],
      },
      versions: {
        alpha: listed([versionEntry('1.1.0')]),
        beta: listed([versionEntry('1.1.0')]),
      },
      updateBundle(name, version) {
        if (failSecond && name === 'beta') {
          return {
            ok: true,
            value: {
              from: '1.0.0', to: version, step: 'install',
              result: { application: 'failed', stage: 'install', changed: false, target: name, error: { code: 'operation-error' } },
            },
          }
        }
        return {
          ok: true,
          value: {
            from: '1.0.0', to: version, step: 'install',
            result: { application: 'applied', stage: 'install', changed: true, target: name },
          },
        }
      },
    })
    const { controller } = controllerHarness(sandbox, manager)
    t.after(() => controller.dispose())
    await controller.checkNow()
    await controller.updateAll()
    return { controller, manager }
  }

  const all = await runScenario(false)
  same(all.manager.calls.updateBundle.map(call => call.name), ['alpha', 'beta'])
  let state = all.controller.getState()
  same(state.updates, [])
  assert.equal(state.batch, null)
  assert.equal(state.notice.key, 'updateAllDone')
  same(state.notice.params, { count: '2', total: '2' })

  // A failing second update stops the batch and keeps its row for a retry.
  const partial = await runScenario(true)
  same(partial.manager.calls.updateBundle.map(call => call.name), ['alpha', 'beta'])
  state = partial.controller.getState()
  assert.equal(state.notice.key, 'updateAllPartial')
  same(state.notice.params, { count: '1', total: '2' })
  assert.equal(state.rows.beta.phase, 'error')
  assert.equal(state.rows.beta.outcome.key, 'updateKept')
  assert.equal(state.rows.alpha, undefined)
})

test('an in-flight check cannot overwrite a running update', async t => {
  const sandbox = createSandbox()
  let versionsCalls = 0
  let releaseCheck
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions() {
      versionsCalls += 1
      if (versionsCalls === 1) return listed([versionEntry('1.1.0')])
      return new Promise(resolve => { releaseCheck = resolve })
    },
  })
  const { controller } = controllerHarness(sandbox, manager)
  t.after(() => controller.dispose())
  await controller.checkNow()
  assert.equal(controller.getState().updates.length, 1)
  const staleCheck = controller.checkNow()
  await delay(0)
  const result = await controller.update('foo')
  assert.equal(result.ok, true)
  releaseCheck(listed([versionEntry('1.1.0')]))
  await staleCheck
  await delay(0)
  const state = controller.getState()
  same(state.updates, [])
  same(state.rows, {})
  assert.equal(state.notice.key, 'updateDone')
})

test('a stale inventory read cannot re-add a just-updated plugin', async t => {
  const sandbox = createSandbox()
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions: { foo: listed([versionEntry('1.1.0')]) },
  })
  const { controller } = controllerHarness(sandbox, manager)
  t.after(() => controller.dispose())
  await controller.checkNow()
  await controller.update('foo')
  await controller.checkNow()
  same(controller.getState().updates, [])
})


test('update-state progress is recorded on the running row', async t => {
  const sandbox = createSandbox()
  let resolveUpdate
  let seenRequest
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions: { foo: listed([versionEntry('1.1.0')]) },
    updateBundle(name, version, options) {
      seenRequest = options.requestId
      return new Promise(resolve => { resolveUpdate = resolve })
    },
  })
  const { controller, handlers, windowListeners, documentListeners } = controllerHarness(sandbox, manager)
  t.after(() => controller.dispose())
  await controller.checkNow()
  controller.start()
  assert.ok(handlers.get('plugin-manager/changed')?.length >= 1)
  assert.ok(handlers.get('plugin-manager/update-state')?.length >= 1)
  assert.ok(windowListeners.get('focus')?.length >= 1)
  assert.ok(windowListeners.get('online')?.length >= 1)
  assert.ok(windowListeners.get('storage')?.length >= 1)
  assert.ok(documentListeners.get('visibilitychange')?.length >= 1)
  const pending = controller.update('foo')
  await delay(0)
  for (const listener of handlers.get('plugin-manager/update-state') ?? []) {
    listener({ requestId: seenRequest, step: 'checking' })
    listener({ requestId: seenRequest, step: 'installing' })
    listener({ requestId: seenRequest, step: 'installing' })
    listener({ requestId: 'someone-else', step: 'removing' })
  }
  let state = controller.getState()
  assert.equal(state.busy, 'foo')
  assert.equal(state.rows.foo.phase, 'running')
  same(state.rows.foo.steps, ['checking', 'installing'])
  resolveUpdate({
    ok: true,
    value: { from: '1.0.0', to: '1.1.0', step: 'install', result: { application: 'applied', stage: 'install', changed: true, target: 'foo' } },
  })
  const result = await pending
  assert.equal(result.ok, true)
  state = controller.getState()
  assert.equal(state.busy, null)
  assert.equal(controller.start(), controller.start())
})

test('settings changes persist and reschedule; apply registers both slots and cleans up', t => {
  const sandbox = createSandbox()
  const manager = createManager({ listBundles: { ok: true, value: [] }, versions: {} })
  const { controller, effects, registrations, handlers } = controllerHarness(sandbox, manager)
  controller.updateSettings({ intervalMinutes: 30, includePrereleases: true })
  same(controller.getState().settings, {
    autoCheck: true, intervalMinutes: 30, includePrereleases: true,
    showHarnessIdle: false, showNotice: true, showIndicator: true,
  })
  same(JSON.parse(sandbox.store.get('dsh-update-watch:settings:v1')), {
    autoCheck: true, intervalMinutes: 30, includePrereleases: true,
    showHarnessIdle: false, showNotice: true, showIndicator: true,
  })
  controller.updateSettings({ intervalMinutes: 7 })
  assert.equal(controller.getState().settings.intervalMinutes, 30)
  controller.dispose()

  // apply() registers the overlay, settings card, plugin settings tab and version card; it starts the controller.
  const applyHarness = controllerHarness(sandbox, manager)
  t.after(() => { for (const effect of applyHarness.effects.reverse()) if (typeof effect === 'function') effect() })
  sandbox.module.apply(applyHarness.ctx)
  same(applyHarness.registrations.map(entry => entry.spec.name).sort(), [
    'plugins.bundle.config', 'plugins.bundle.settings', 'settings.general.group.updates.item', 'shell.overlay',
  ])
  const notice = applyHarness.registrations.find(entry => entry.spec.name === 'shell.overlay')
  const settings = applyHarness.registrations.find(entry => entry.spec.name === 'settings.general.group.updates.item')
  const bundleConfig = applyHarness.registrations.find(entry => entry.spec.name === 'plugins.bundle.config')
  const bundleSettings = applyHarness.registrations.find(entry => entry.spec.name === 'plugins.bundle.settings')
  assert.equal(notice.spec.id, 'update-watch.notice')
  assert.equal(notice.spec.locale, 'update-watch')
  assert.equal(settings.spec.id, 'update-watch')
  assert.equal(settings.spec.order, 102)
  assert.equal(typeof settings.component, 'function')
  assert.equal(bundleConfig.spec.key, 'dsh-update-watch')
  assert.equal(typeof bundleConfig.component, 'function')
  assert.equal(bundleSettings.spec.id, 'update-watch-version')
  assert.equal(typeof bundleSettings.component, 'function')
  assert.ok(applyHarness.handlers.get('plugin-manager/changed')?.length >= 1)
  assert.ok(applyHarness.handlers.get('plugin-manager/update-state')?.length >= 1)
  for (const effect of applyHarness.effects.reverse()) if (typeof effect === 'function') effect()
  assert.equal(applyHarness.handlers.get('plugin-manager/changed').length, 0)
  for (const effect of effects.reverse()) if (typeof effect === 'function') effect()
})

test('dictionaries cover the same keys in English and Chinese', () => {
  const { test: helpers } = createSandbox()
  const { en, zh } = helpers.DICTIONARIES
  const enKeys = Object.keys(en).sort()
  const zhKeys = Object.keys(zh).sort()
  same(zhKeys, enKeys)
  for (const key of enKeys) {
    assert.equal(typeof en[key], 'string')
    assert.equal(typeof zh[key], 'string')
    assert.ok(en[key].length > 0, key)
    assert.ok(zh[key].length > 0, key)
  }
})

test('notice and settings components render the controller state', async t => {
  const sandbox = createSandbox()
  let failWithBuilds = false
  const manager = createManager({
    listBundles: {
      ok: true,
      value: [
        bundleEntry('foo', '1.0.0', { meta: { title: 'Foo plugin' } }),
        bundleEntry('bar', '2.0.0'),
      ],
    },
    versions: {
      foo: listed([versionEntry('1.1.0')]),
      bar: listed([versionEntry('2.1.0')]),
    },
    updateBundle(name, version) {
      if (failWithBuilds) {
        return {
          ok: true,
          value: {
            from: '1.0.0', to: version, step: 'install',
            result: {
              application: 'failed', stage: 'install', changed: false, target: name,
              pendingBuilds: ['sharp'],
            },
          },
        }
      }
      return {
        ok: true,
        value: { from: '1.0.0', to: version, step: 'install', result: { application: 'applied', stage: 'install', changed: true, target: name } },
      }
    },
  })
  const harness = controllerHarness(sandbox, manager)
  sandbox.module.apply(harness.ctx)
  t.after(() => { for (const effect of harness.effects.reverse()) if (typeof effect === 'function') effect() })
  const instance = sandbox.test.getInstance()
  assert.ok(instance.controller)
  assert.equal(typeof instance.UpdateWatchNotice, 'function')
  assert.equal(typeof instance.UpdateWatchSettings, 'function')
  const dictionary = sandbox.test.DICTIONARIES.en
  const tFunction = (key, params = {}) => (dictionary[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)

  // Nothing to show while no update exists.
  assert.equal(instance.UpdateWatchNotice({ t: tFunction }), null)

  await instance.controller.checkNow()
  await instance.controller.checkNow() // second check to settle the queued state
  const notice = instance.UpdateWatchNotice({ t: tFunction })
  assert.equal(typeof notice, 'object')
  assert.equal(notice.props.className, 'uw-card')
  const noticeText = collectText(notice).join(' ')
  assert.match(noticeText, /Plugin updates available/)
  assert.match(noticeText, /Foo plugin/)
  assert.match(noticeText, /1\.0\.0/)
  assert.match(noticeText, /1\.1\.0/)
  assert.match(noticeText, /Update all/)
  assert.match(noticeText, /Open Plugins/)
  assert.match(noticeText, /Dismiss/)
  const rows = findAll(notice, node => node.props !== undefined && node.props['data-update-watch-item'] !== undefined)
  assert.deepEqual(rows.map(row => row.props['data-update-watch-item']), ['bar', 'foo'])

  // A failed installation with pending build scripts shows the approval action.
  failWithBuilds = true
  instance.controller.update('foo')
  await new Promise(resolve => setTimeout(resolve, 0))
  const pushing = instance.controller.update('bar')
  await pushing
  const afterFail = await instance.controller.update('foo')
  assert.equal(afterFail.ok, false)
  const failedNotice = instance.UpdateWatchNotice({ t: tFunction })
  const failedText = collectText(failedNotice).join(' ')
  assert.match(failedText, /build scripts need approval \(sharp\)/)
  assert.match(failedText, /Allow build scripts and retry/)

  const settings = instance.UpdateWatchSettings({ t: tFunction })
  const settingsText = collectText(settings).join(' ')
  assert.match(settingsText, /Check for plugin updates in the background/)
  assert.match(settingsText, /How often to check/)
  assert.match(settingsText, /Include prerelease versions/)
  assert.match(settingsText, /Check now/)
  assert.match(settingsText, /Ask npm for new versions immediately/)
  assert.match(settingsText, /10 min/)
  assert.equal(findAll(settings, node => node.props !== undefined && node.props['data-update-watch-show-notice-setting'] !== undefined).length, 1)
  assert.equal(findAll(settings, node => node.props !== undefined && node.props['data-update-watch-show-indicator-setting'] !== undefined).length, 1)
  const switches = findAll(settings, node => node.props !== undefined && node.props.role === 'switch')
  assert.equal(switches.length, 4)
  switches[0].props.onClick()
  assert.equal(instance.controller.getState().settings.autoCheck, false)
})

test('notice copy reflects the Chinese dictionary', async t => {
  const sandbox = createSandbox()
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions: { foo: listed([versionEntry('1.1.0')]) },
  })
  const harness = controllerHarness(sandbox, manager)
  sandbox.module.apply(harness.ctx)
  t.after(() => { for (const effect of harness.effects.reverse()) if (typeof effect === 'function') effect() })
  const instance = sandbox.test.getInstance()
  await instance.controller.checkNow()
  const zh = sandbox.test.DICTIONARIES.zh
  const translate = (key, params = {}) => (zh[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
  const notice = instance.UpdateWatchNotice({ t: translate })
  assert.equal(typeof notice, 'object')
  const text = collectText(notice).join(' ')
  assert.match(text, /有可用的插件更新/)
  assert.match(text, /打开插件页/)
  assert.match(text, /不再提示/)
})

function findAll(node, predicate, out = []) {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) { for (const child of node) findAll(child, predicate, out); return out }
  if (predicate(node)) out.push(node)
  if (node.children !== undefined) findAll(node.children, predicate, out)
  return out
}

function collectText(node, out = []) {
  if (node === null || node === undefined || node === false) return out
  if (Array.isArray(node)) { for (const child of node) collectText(child, out); return out }
  if (typeof node === 'object') {
    if (node.children !== undefined) collectText(node.children, out)
    return out
  }
  out.push(String(node))
  return out
}

test('every literal dictionary key used by the client exists in both languages', () => {
  const { test: helpers } = createSandbox()
  const { en, zh } = helpers.DICTIONARIES
  const keys = new Set()
  for (const match of source.matchAll(/\btranslate\('([A-Za-z0-9]+)'|\bt\('([A-Za-z0-9]+)'/g)) keys.add(match[1] ?? match[2])
  for (const key of [
    'updateDone', 'updateRestart', 'updateRefused', 'updateRemoveFailed', 'updateKept', 'updateRestored',
    'updateBroken', 'updateNeedsApproval', 'updateUnknown', 'updateError', 'updateAllDone', 'updateAllPartial',
    'upToDate', 'checkFailed', 'stepChecking', 'stepRemoving', 'stepInstalling', 'stepRestoring',
  ]) keys.add(key)
  for (const key of keys) {
    assert.equal(typeof en[key], 'string', 'en missing ' + key)
    assert.equal(typeof zh[key], 'string', 'zh missing ' + key)
  }
  assert.ok(keys.has('title'))
  assert.ok(keys.has('settingsGroupTitle'))
})

test('one hanging lookup times out without losing the other plugins updates', async () => {
  const { test: helpers } = createSandbox()
  const bundles = [bundleEntry('good', '1.0.0'), bundleEntry('stuck', '1.0.0')]
  const manager = createManager({
    listBundles: { ok: true, value: bundles },
    versions: {
      good: listed([versionEntry('1.1.0')]),
      stuck: new Promise(() => {}),
    },
  })
  const started = Date.now()
  const result = await helpers.findUpdates(manager, { lookupTimeoutMs: 25 })
  assert.ok(Date.now() - started < 2000)
  same(result.updates.map(entry => entry.name), ['good'])
  same(result.failedNames, ['stuck'])
})

test('Update all skips rows that need attention and updates the clean ones', async t => {
  const sandbox = createSandbox()
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0'), bundleEntry('bar', '1.0.0')] },
    versions: {
      foo: listed([versionEntry('1.1.0')]),
      bar: listed([versionEntry('1.1.0')]),
    },
    updateBundle(name, version) {
      if (name === 'foo') {
        return {
          ok: true,
          value: {
            from: '1.0.0', to: version, step: 'install',
            result: { application: 'failed', stage: 'install', changed: false, target: name, pendingBuilds: ['sharp'] },
          },
        }
      }
      return {
        ok: true,
        value: { from: '1.0.0', to: version, step: 'install', result: { application: 'applied', stage: 'install', changed: true, target: name } },
      }
    },
  })
  const { controller } = controllerHarness(sandbox, manager)
  t.after(() => controller.dispose())
  await controller.checkNow()
  await controller.update('foo')
  assert.equal(controller.getState().rows.foo.phase, 'approval')
  manager.calls.updateBundle.length = 0
  await controller.updateAll()
  same(manager.calls.updateBundle.map(call => call.name), ['bar'])
  const state = controller.getState()
  assert.equal(state.rows.foo.phase, 'approval')
  assert.equal(state.notice.key, 'updateAllDone')
  same(state.notice.params, { count: '1', total: '1' })
})

test('Dismiss keeps a pending approval row for a reload and reveals it again', async t => {
  const sandbox = createSandbox()
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions: { foo: listed([versionEntry('1.1.0')]) },
    updateBundle(name, version) {
      return {
        ok: true,
        value: {
          from: '1.0.0', to: version, step: 'install',
          result: { application: 'failed', stage: 'install', changed: false, target: name, pendingBuilds: ['sharp'] },
        },
      }
    },
  })
  const { controller } = controllerHarness(sandbox, manager)
  t.after(() => controller.dispose())
  await controller.checkNow()
  await controller.update('foo')
  assert.equal(controller.getState().rows.foo.phase, 'approval')
  controller.dismissAll()
  let state = controller.getState()
  same(state.dismissed, {})
  same(state.muted, { 'foo@1.1.0': true })
  same(sandbox.test.visibleUpdates(state), [])
  same(JSON.parse(sandbox.store.get('dsh-update-watch:dismissed:v1') || '{}'), {})
  controller.resetDismissed()
  state = controller.getState()
  same(state.muted, {})
  assert.equal(sandbox.test.visibleUpdates(state).length, 1)
  assert.equal(state.rows.foo.phase, 'approval')
})

test('a failed update row shows exactly one retry action', async t => {
  const sandbox = createSandbox()
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions: { foo: listed([versionEntry('1.1.0')]) },
    updateBundle(name, version) {
      return {
        ok: true,
        value: {
          from: '1.0.0', to: version, step: 'install',
          result: { application: 'failed', stage: 'install', changed: false, target: name, error: { code: 'operation-error', diagnostic: 'boom' } },
        },
      }
    },
  })
  const harness = controllerHarness(sandbox, manager)
  sandbox.module.apply(harness.ctx)
  t.after(() => { for (const effect of harness.effects.reverse()) if (typeof effect === 'function') effect() })
  const instance = sandbox.test.getInstance()
  const dictionary = sandbox.test.DICTIONARIES.en
  const translate = (key, params = {}) => (dictionary[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
  await instance.controller.checkNow()
  await instance.controller.update('foo')
  const notice = instance.UpdateWatchNotice({ t: translate })
  const retryButtons = findAll(notice, node => node.type === 'button' && collectText(node).join(' ') === 'Retry')
  assert.equal(retryButtons.length, 1)
  const rowAction = findAll(notice, node => node.props !== undefined && node.props.className === 'uw-row-action')
  assert.equal(findAll(rowAction[0], node => node.type === 'button').length, 0)
  assert.equal(retryButtons[0].props['aria-label'], undefined)
  assert.match(collectText(notice).join(' '), /Could not update|was not updated/)
})

test('changing prerelease settings triggers a fresh check', async t => {
  const sandbox = createSandbox()
  const manager = createManager({
    listBundles: { ok: true, value: [] },
    versions: {},
  })
  const { controller } = controllerHarness(sandbox, manager)
  t.after(() => controller.dispose())
  controller.start()
  const before = manager.calls.listBundles
  controller.updateSettings({ includePrereleases: true })
  await delay(260)
  assert.ok(manager.calls.listBundles > before)
})

test('disposing the plugin aborts an in-flight check and clears checking when an update starts', async t => {
  const sandbox = createSandbox()
  let releaseVersions
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions() {
      return new Promise(resolve => { releaseVersions = resolve })
    },
  })
  const { controller } = controllerHarness(sandbox, manager)
  t.after(() => controller.dispose())
  controller.start()
  const check = controller.checkNow()
  await delay(0)
  assert.equal(controller.getState().checking, true)
  const signal = manager.calls.listVersions[0].signal
  assert.ok(signal)
  controller.dispose()
  assert.equal(signal.aborted, true)
  releaseVersions(listed([versionEntry('1.1.0')]))
  await check
})

test('starting an update clears the checking state left by a cancelled check', async t => {
  const sandbox = createSandbox()
  let versionsCalls = 0
  let releaseCheck
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions() {
      versionsCalls += 1
      if (versionsCalls === 1) return listed([versionEntry('1.1.0')])
      return new Promise(resolve => { releaseCheck = resolve })
    },
  })
  const { controller } = controllerHarness(sandbox, manager)
  t.after(() => controller.dispose())
  await controller.checkNow()
  const staleCheck = controller.checkNow()
  await delay(0)
  assert.equal(controller.getState().checking, true)
  const pending = controller.update('foo')
  assert.equal(controller.getState().checking, false)
  releaseCheck(listed([versionEntry('1.1.0')]))
  await staleCheck
  await pending
  assert.equal(controller.getState().checking, false)
})

test('Desktop updater bridge detection requires protocol 1 and the full API', () => {
  const sandbox = createSandbox()
  assert.equal(sandbox.test.desktopUpdatesBridge(), undefined)
  const updates = { status() {}, subscribe() {}, open() {} }
  sandbox.window.dshDesktop = { protocolVersion: 2, updates }
  assert.equal(sandbox.test.desktopUpdatesBridge(), undefined)
  sandbox.window.dshDesktop = { protocolVersion: 1, updates: { status() {}, subscribe() {} } }
  assert.equal(sandbox.test.desktopUpdatesBridge(), undefined)
  sandbox.window.dshDesktop = { protocolVersion: 1, updates }
  assert.equal(sandbox.test.desktopUpdatesBridge(), updates)
  assert.equal(sandbox.test.desktopChannelsBridge(), undefined)
  const channels = { get() {}, subscribe() {} }
  sandbox.window.dshDesktop = { protocolVersion: 1, updates: { ...updates, channels } }
  assert.equal(sandbox.test.desktopChannelsBridge(), channels)
})

test('Harness updater copy and visibility follow its presentation phases', () => {
  const { test: helpers } = createSandbox()
  const en = helpers.DICTIONARIES.en
  const translate = (key, params = {}) => (en[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
  const make = presentation => ({ presentation, failed: false, opening: false, channel: undefined })
  assert.equal(helpers.harnessCountsAsUpdate(make({ phase: 'available', version: '1.0.0' })), true)
  assert.equal(helpers.harnessCountsAsUpdate(make({ phase: 'error' })), false)
  assert.equal(helpers.harnessMessage(make({ phase: 'available', version: '1.0.0' }), translate), 'DeepSeek Harness 1.0.0 is available.')
  assert.equal(helpers.harnessMessage(make({ phase: 'available' }), translate), 'DeepSeek Harness is available.')
  assert.equal(helpers.harnessMessage(make({ phase: 'downloading', version: '1.0.0', percent: 42.6 }), translate), 'Downloading DeepSeek Harness 1.0.0… 43% complete.')
  assert.equal(helpers.harnessMessage(make({ phase: 'verifying', version: '1.0.0' }), translate), 'Verifying DeepSeek Harness 1.0.0…')
  assert.equal(helpers.harnessMessage(make({ phase: 'installing', version: '1.0.0' }), translate), 'Installing DeepSeek Harness 1.0.0…')
  assert.equal(helpers.harnessMessage(make({ phase: 'ready', version: '1.0.0' }), translate), 'DeepSeek Harness 1.0.0 is ready to install.')
  assert.equal(helpers.harnessReported(make({ phase: 'idle' })), false)
  assert.equal(helpers.harnessReported(make({ phase: 'checking' })), false)
  assert.equal(helpers.harnessReported(make({ phase: 'available', version: '1.0.0' })), true)
  assert.equal(helpers.harnessReported(make({ phase: 'error' })), true)
  assert.equal(helpers.harnessReported({ presentation: undefined, failed: true }), true)
  assert.equal(helpers.harnessMessage(make({ phase: 'idle' }), translate), 'No DeepSeek Harness update is pending.')
  assert.equal(helpers.harnessMessage(make({ phase: 'checking' }), translate), 'Checking for DeepSeek Harness updates…')
  assert.equal(helpers.harnessReported(make({ phase: 'idle' }), true), true)
  assert.equal(helpers.harnessReported(make({ phase: 'checking' }), true), true)
  assert.equal(helpers.harnessMessage(make({ phase: 'error' }), translate), 'The DeepSeek Harness update failed. Open the updater for details.')
  assert.equal(helpers.harnessMessage(make({ phase: 'error', failure: 'check' }), translate), 'Could not check for DeepSeek Harness updates. Open the updater for details.')
  assert.equal(helpers.harnessMessage(make({ phase: 'error', failure: 'check-network' }), translate), 'Could not check for DeepSeek Harness updates. Open the updater for details.')
  assert.equal(helpers.harnessMessage(make({ phase: 'error', failure: 'download' }), translate), 'The DeepSeek Harness update failed. Open the updater for details.')
  assert.equal(helpers.harnessMessage(make({ phase: 'idle', configurationError: 'format' }), translate), 'DeepSeek Harness updates are paused. Open the updater for details.')
  assert.equal(helpers.harnessMessage({ presentation: undefined, failed: true }, translate), 'DeepSeek Harness update status is unavailable.')
  assert.equal(helpers.harnessChannel({ channel: { channel: 'nightly' } }, translate), 'Update channel: Nightly')
  assert.equal(helpers.harnessChannel({ channel: { channel: 'develop' } }, translate), 'Update channel: Development')
  assert.equal(helpers.harnessChannel({ channel: { channel: 'stable' } }, translate), 'Update channel: Stable')
  assert.equal(helpers.harnessShown({ harness: null, harnessMuted: undefined }), false)
  const checking = make({ phase: 'checking' })
  assert.equal(helpers.harnessShown({ harness: checking, harnessMuted: undefined }), false)
  const available = make({ phase: 'available', version: '1.0.0' })
  assert.equal(helpers.harnessShown({ harness: available, harnessMuted: undefined }), true)
  assert.equal(helpers.harnessAttention({ harness: available, harnessMuted: undefined }), true)
  assert.equal(helpers.harnessShown({ harness: available, harnessMuted: 'available|1.0.0||' }), false)
  const failed = { presentation: undefined, failed: true, opening: false, channel: undefined }
  assert.equal(helpers.harnessShown({ harness: failed, harnessMuted: undefined }), true)
  assert.equal(helpers.harnessAttention({ harness: failed, harnessMuted: undefined }), false)
})

test('controller mirrors Desktop updater status, channel, open() and dismissal', async t => {
  const sandbox = createSandbox()
  let pushed
  let opened = 0
  sandbox.window.dshDesktop = {
    protocolVersion: 1,
    updates: {
      status: async () => ({ phase: 'available', version: '0.5.0' }),
      subscribe(listener) { pushed = listener; return () => { pushed = undefined } },
      open: async () => { opened += 1 },
      channels: {
        get: async () => ({ channel: 'develop', unlocked: false, changing: false }),
        subscribe() { return () => {} },
      },
    },
  }
  const manager = createManager({ listBundles: { ok: true, value: [] }, versions: {} })
  const { controller } = controllerHarness(sandbox, manager)
  t.after(() => controller.dispose())
  controller.start()
  await delay(0)
  let state = controller.getState()
  assert.equal(state.harness.presentation.phase, 'available')
  assert.equal(state.harness.presentation.version, '0.5.0')
  assert.equal(state.harness.channel.channel, 'develop')
  assert.equal(sandbox.test.harnessAttention(state), true)
  controller.openHarnessUpdater()
  await delay(0)
  assert.equal(opened, 1)
  assert.equal(controller.getState().harness.opening, false)
  pushed({ phase: 'downloading', version: '0.5.0', percent: 42 })
  state = controller.getState()
  assert.equal(state.harness.presentation.phase, 'downloading')
  controller.dismissAll()
  state = controller.getState()
  assert.equal(state.harnessMuted, 'downloading|0.5.0||')
  assert.equal(sandbox.test.harnessShown(state), false)
  assert.equal(sandbox.test.harnessAttention(state), false)
  pushed({ phase: 'available', version: '0.6.0' })
  state = controller.getState()
  assert.equal(sandbox.test.harnessShown(state), true)
  controller.dispose()
  assert.equal(pushed, undefined)
})

test('notice renders the Desktop Harness row and opens the updater from it', async t => {
  const sandbox = createSandbox()
  let pushed
  let opened = 0
  sandbox.window.dshDesktop = {
    protocolVersion: 1,
    updates: {
      status: async () => ({ phase: 'available', version: '0.5.0' }),
      subscribe(listener) { pushed = listener; return () => { pushed = undefined } },
      open: async () => { opened += 1 },
      channels: {
        get: async () => ({ channel: 'develop', unlocked: false, changing: false }),
        subscribe() { return () => {} },
      },
    },
  }
  const manager = createManager({ listBundles: { ok: true, value: [] }, versions: {} })
  const harness = controllerHarness(sandbox, manager)
  sandbox.module.apply(harness.ctx)
  t.after(() => { for (const effect of harness.effects.reverse()) if (typeof effect === 'function') effect() })
  const instance = sandbox.test.getInstance()
  await delay(0)
  const dictionary = sandbox.test.DICTIONARIES.en
  const translate = (key, params = {}) => (dictionary[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
  const notice = instance.UpdateWatchNotice({ t: translate })
  assert.equal(typeof notice, 'object')
  const text = collectText(notice).join(' ')
  assert.match(text, /Updates available/)
  assert.match(text, /DeepSeek Harness update/)
  assert.match(text, /DeepSeek Harness 0\.5\.0 is available\./)
  assert.match(text, /Update channel: Development/)
  const harnessRows = findAll(notice, node => node.props !== undefined && node.props['data-update-watch-harness'] !== undefined)
  assert.equal(harnessRows.length, 1)
  assert.equal(findAll(notice, node => node.props !== undefined && node.props['data-update-watch-item'] !== undefined).length, 0)
  const button = findAll(notice, node => node.type === 'button' && collectText(node).join(' ') === 'Open updater')[0]
  assert.ok(button)
  button.props.onClick()
  await delay(0)
  assert.equal(opened, 1)
  pushed({ phase: 'downloading', version: '0.5.0', percent: 42 })
  const progress = instance.UpdateWatchNotice({ t: translate })
  assert.match(collectText(progress).join(' '), /Downloading DeepSeek Harness 0\.5\.0… 42% complete\./)
  instance.controller.dismissAll()
  const hidden = instance.UpdateWatchNotice({ t: translate })
  assert.equal(typeof hidden, 'object')
  assert.equal(findAll(hidden, node => node.props !== undefined && node.props['data-update-watch-indicator'] !== undefined).length, 1)
  same(instance.controller.getState().dismissed, {})
  const indicator = findAll(hidden, node => node.type === 'button')[0]
  assert.ok(indicator)
  indicator.props.onClick()
  pushed({ phase: 'available', version: '0.6.0' })
  const newer = instance.UpdateWatchNotice({ t: translate })
  assert.match(collectText(newer).join(' '), /DeepSeek Harness 0\.6\.0 is available\./)
})

test('Settings shows the mirrored Harness row on Desktop and hides it in Web', async t => {
  const web = createSandbox()
  const webManager = createManager({ listBundles: { ok: true, value: [] }, versions: {} })
  const webHarness = controllerHarness(web, webManager)
  web.module.apply(webHarness.ctx)
  t.after(() => { for (const effect of webHarness.effects.reverse()) if (typeof effect === 'function') effect() })
  const webInstance = web.test.getInstance()
  await delay(0)
  const webEn = web.test.DICTIONARIES.en
  const webTranslate = (key, params = {}) => (webEn[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
  const webSettings = webInstance.UpdateWatchSettings({ t: webTranslate })
  assert.equal(findAll(webSettings, node => node.props !== undefined && node.props['data-update-watch-harness-settings'] !== undefined).length, 0)

  const sandbox = createSandbox()
  let opened = 0
  sandbox.window.dshDesktop = {
    protocolVersion: 1,
    updates: {
      status: async () => ({ phase: 'error', failure: 'check' }),
      subscribe() { return () => {} },
      open: async () => { opened += 1 },
      channels: {
        get: async () => ({ channel: 'develop', unlocked: false, changing: false }),
        subscribe() { return () => {} },
      },
    },
  }
  const manager = createManager({ listBundles: { ok: true, value: [] }, versions: {} })
  const harness = controllerHarness(sandbox, manager)
  sandbox.module.apply(harness.ctx)
  t.after(() => { for (const effect of harness.effects.reverse()) if (typeof effect === 'function') effect() })
  const instance = sandbox.test.getInstance()
  await delay(0)
  const dictionary = sandbox.test.DICTIONARIES.en
  const translate = (key, params = {}) => (dictionary[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
  const settings = instance.UpdateWatchSettings({ t: translate })
  const text = collectText(settings).join(' ')
  assert.match(text, /DeepSeek Harness update/)
  assert.match(text, /Could not check for DeepSeek Harness updates\. Open the updater for details\./)
  assert.match(text, /Update channel: Development/)
  const rows = findAll(settings, node => node.props !== undefined && node.props['data-update-watch-harness-settings'] !== undefined)
  assert.equal(rows.length, 1)
  const openButton = findAll(rows[0], node => node.type === 'button' && collectText(node).join(' ') === 'Open updater')[0]
  assert.ok(openButton)
  openButton.props.onClick()
  await delay(0)
  assert.equal(opened, 1)
})

test('idle and checking Harness states stay out of the notice and Settings', async t => {
  const sandbox = createSandbox()
  let pushed
  sandbox.window.dshDesktop = {
    protocolVersion: 1,
    updates: {
      status: async () => ({ phase: 'checking' }),
      subscribe(listener) { pushed = listener; return () => { pushed = undefined } },
      open: async () => {},
    },
  }
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions: { foo: listed([versionEntry('1.1.0')]) },
  })
  const harness = controllerHarness(sandbox, manager)
  sandbox.module.apply(harness.ctx)
  t.after(() => { for (const effect of harness.effects.reverse()) if (typeof effect === 'function') effect() })
  const instance = sandbox.test.getInstance()
  await delay(0)
  await instance.controller.checkNow()
  const dictionary = sandbox.test.DICTIONARIES.en
  const translate = (key, params = {}) => (dictionary[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
  const harnessRows = node => findAll(node, item => item.props !== undefined && item.props['data-update-watch-harness'] !== undefined).length
  const settingsRows = node => findAll(node, item => item.props !== undefined && item.props['data-update-watch-harness-settings'] !== undefined).length
  // A plugin update keeps the notice visible; the checking Harness state adds no row.
  let notice = instance.UpdateWatchNotice({ t: translate })
  assert.equal(typeof notice, 'object')
  assert.equal(harnessRows(notice), 0)
  assert.equal(settingsRows(instance.UpdateWatchSettings({ t: translate })), 0)
  pushed({ phase: 'idle' })
  notice = instance.UpdateWatchNotice({ t: translate })
  assert.equal(harnessRows(notice), 0)
  assert.equal(settingsRows(instance.UpdateWatchSettings({ t: translate })), 0)
  pushed({ phase: 'available', version: '1.0.0' })
  assert.equal(harnessRows(instance.UpdateWatchNotice({ t: translate })), 1)
  assert.equal(settingsRows(instance.UpdateWatchSettings({ t: translate })), 1)
})

test('Dismiss leaves a small update indicator that reopens the notice', async t => {
  const sandbox = createSandbox()
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions: { foo: listed([versionEntry('1.1.0')]) },
  })
  const harness = controllerHarness(sandbox, manager)
  sandbox.module.apply(harness.ctx)
  t.after(() => { for (const effect of harness.effects.reverse()) if (typeof effect === 'function') effect() })
  const instance = sandbox.test.getInstance()
  const dictionary = sandbox.test.DICTIONARIES.en
  const translate = (key, params = {}) => (dictionary[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
  await instance.controller.checkNow()
  let view = instance.UpdateWatchNotice({ t: translate })
  assert.equal(view.props.className, 'uw-card')
  assert.equal(findAll(view, node => node.props !== undefined && node.props['data-update-watch-indicator'] !== undefined).length, 0)
  instance.controller.dismissAll()
  view = instance.UpdateWatchNotice({ t: translate })
  assert.equal(typeof view, 'object')
  assert.equal(findAll(view, node => node.props !== undefined && node.props['data-update-watch-indicator'] !== undefined).length, 1)
  assert.equal(findAll(view, node => node.props !== undefined && node.props.className === 'uw-card').length, 0)
  const indicator = findAll(view, node => node.type === 'button' && node.props['aria-label'] === 'Updates available: 1')[0]
  assert.ok(indicator)
  indicator.props.onClick()
  view = instance.UpdateWatchNotice({ t: translate })
  assert.equal(view.props.className, 'uw-card')
  assert.match(collectText(view).join(' '), /1\.1\.0/)
  assert.equal(findAll(view, node => node.props !== undefined && node.props['data-update-watch-indicator'] !== undefined).length, 0)
})

test('notification settings hide the popup and indicator and persist', async t => {
  const sandbox = createSandbox()
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions: { foo: listed([versionEntry('1.1.0')]) },
  })
  const harness = controllerHarness(sandbox, manager)
  sandbox.module.apply(harness.ctx)
  t.after(() => { for (const effect of harness.effects.reverse()) if (typeof effect === 'function') effect() })
  const instance = sandbox.test.getInstance()
  const dictionary = sandbox.test.DICTIONARIES.en
  const translate = (key, params = {}) => (dictionary[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
  await instance.controller.checkNow()
  instance.controller.updateSettings({ showNotice: false })
  let view = instance.UpdateWatchNotice({ t: translate })
  assert.equal(findAll(view, node => node.props !== undefined && node.props['data-update-watch-indicator'] !== undefined).length, 1)
  const indicator = findAll(view, node => node.type === 'button' && node.props['aria-label'] === 'Updates available: 1')[0]
  assert.ok(indicator)
  indicator.props.onClick()
  view = instance.UpdateWatchNotice({ t: translate })
  assert.equal(view.props.className, 'uw-card')
  instance.controller.updateSettings({ showIndicator: false })
  instance.controller.dismissAll()
  assert.equal(instance.UpdateWatchNotice({ t: translate }), null)
  const stored = JSON.parse(sandbox.store.get('dsh-update-watch:settings:v1'))
  assert.equal(stored.showNotice, false)
  assert.equal(stored.showIndicator, false)
  const reloaded = createSandbox({ 'dsh-update-watch:settings:v1': JSON.stringify(stored) })
  same(reloaded.test.readSettings(), {
    autoCheck: true, intervalMinutes: 10, includePrereleases: false,
    showHarnessIdle: false, showNotice: false, showIndicator: false,
  })
})

test('debug setting reveals idle and checking Harness rows and persists', async t => {
  const sandbox = createSandbox()
  let pushed
  sandbox.window.dshDesktop = {
    protocolVersion: 1,
    updates: {
      status: async () => ({ phase: 'checking' }),
      subscribe(listener) { pushed = listener; return () => { pushed = undefined } },
      open: async () => {},
    },
  }
  const manager = createManager({ listBundles: { ok: true, value: [] }, versions: {} })
  const harness = controllerHarness(sandbox, manager)
  sandbox.module.apply(harness.ctx)
  t.after(() => { for (const effect of harness.effects.reverse()) if (typeof effect === 'function') effect() })
  const instance = sandbox.test.getInstance()
  await delay(0)
  const dictionary = sandbox.test.DICTIONARIES.en
  const translate = (key, params = {}) => (dictionary[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
  assert.equal(instance.UpdateWatchNotice({ t: translate }), null)
  const settings = instance.UpdateWatchSettings({ t: translate })
  assert.equal(findAll(settings, node => node.props !== undefined && node.props['data-update-watch-harness-idle-setting'] !== undefined).length, 1)
  instance.controller.updateSettings({ showHarnessIdle: true })
  const notice = instance.UpdateWatchNotice({ t: translate })
  assert.equal(typeof notice, 'object')
  assert.equal(notice.props.className, 'uw-card')
  assert.match(collectText(notice).join(' '), /Checking for DeepSeek Harness updates…/)
  const openSettings = instance.UpdateWatchSettings({ t: translate })
  assert.match(collectText(openSettings).join(' '), /Checking for DeepSeek Harness updates…/)
  pushed({ phase: 'idle' })
  const idleNotice = instance.UpdateWatchNotice({ t: translate })
  assert.match(collectText(idleNotice).join(' '), /No DeepSeek Harness update is pending\./)
  assert.equal(JSON.parse(sandbox.store.get('dsh-update-watch:settings:v1')).showHarnessIdle, true)
  instance.controller.updateSettings({ showHarnessIdle: false })
  assert.equal(instance.UpdateWatchNotice({ t: translate }), null)
})

test('update candidates skip versions that reject the Stable build', async () => {
  const { test: helpers } = createSandbox()
  const manager = createManager({
    listBundles: { ok: true, value: [bundleEntry('foo', '1.0.0')] },
    versions: { foo: listed([versionEntry('2.0.0'), versionEntry('1.5.0'), versionEntry('1.1.0')]) },
  })
  const seen = []
  const result = await helpers.findUpdates(manager, {
    candidateCheck: async (name, version) => {
      seen.push(version)
      return { status: 'ok', compatible: version !== '2.0.0' }
    },
  })
  same(seen, ['2.0.0', '1.5.0'])
  assert.equal(result.updates.length, 1)
  assert.equal(result.updates[0].to, '1.5.0')
  same(helpers.updateCandidates({ status: 'listed', versions: [versionEntry('2.0.0'), versionEntry('1.5.0')] }).map(entry => entry.version), ['2.0.0', '1.5.0'])
  const blocked = await helpers.findUpdates(manager, { candidateCheck: async () => ({ status: 'ok', compatible: false }) })
  assert.equal(blocked.updates.length, 0)
  const unavailable = await helpers.findUpdates(manager, { candidateCheck: async () => ({ status: 'unavailable' }) })
  assert.equal(unavailable.updates[0].to, '2.0.0')
  assert.equal(await helpers.candidateAcceptsStable('foo', '1.0.0', null, { candidateCheck: async () => { throw new Error('offline') } }), true)
})

test('desktop channel bridge registers a shadowing update-channel row', t => {
  const sandbox = createSandbox()
  const channels = {
    get: async () => ({ channel: 'develop', unlocked: false, changing: false }),
    subscribe: () => () => {},
    set: async () => ({ kind: 'applied', state: { channel: 'stable', unlocked: false, changing: false } }),
  }
  sandbox.window.dshDesktop = {
    protocolVersion: 1,
    updates: {
      status: async () => ({ phase: 'idle' }),
      subscribe: () => () => {},
      open: async () => {},
      channels,
    },
  }
  const manager = createManager({ listBundles: { ok: true, value: [] }, versions: {} })
  const applyHarness = controllerHarness(sandbox, manager)
  t.after(() => { for (const effect of applyHarness.effects.reverse()) if (typeof effect === 'function') effect() })
  sandbox.module.apply(applyHarness.ctx)
  const row = applyHarness.registrations.find(entry => entry.spec.name === 'settings.general.group.updates.item' && entry.spec.id === 'desktop-update-channel')
  assert.ok(row)
  assert.equal(row.spec.priority, -1)
  assert.equal(row.spec.order, 100)
  assert.equal(typeof row.component, 'function')
  const instance = sandbox.test.getInstance()
  assert.equal(typeof instance.UpdateChannelRow, 'function')
  assert.equal(sandbox.test.desktopChannelsBridge(), channels)
})

test('without a channels setter the built-in channel row is not shadowed', t => {
  const sandbox = createSandbox()
  sandbox.window.dshDesktop = {
    protocolVersion: 1,
    updates: {
      status: async () => ({ phase: 'idle' }),
      subscribe: () => () => {},
      open: async () => {},
      channels: { get: async () => ({ channel: 'develop', unlocked: false, changing: false }), subscribe: () => () => {} },
    },
  }
  const manager = createManager({ listBundles: { ok: true, value: [] }, versions: {} })
  const applyHarness = controllerHarness(sandbox, manager)
  t.after(() => { for (const effect of applyHarness.effects.reverse()) if (typeof effect === 'function') effect() })
  sandbox.module.apply(applyHarness.ctx)
  assert.equal(applyHarness.registrations.filter(entry => entry.spec.id === 'desktop-update-channel').length, 0)
})
