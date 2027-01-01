/**
 * Host half of Update Watch.
 *
 * The Client module owns the background checks, the floating notice and the
 * update flow. The Host only answers the version check shown on Update Watch's
 * own My Plugins page, so adding this route does not change how Update Watch
 * discovers or installs updates for other plugins.
 */

import { readFileSync } from 'node:fs'
import { createVersionProbe } from './lib/version-check.js'
import { CHANNELS, createCompatibilityProbe } from './lib/compatibility.js'

export const name = 'update-watch'

// `connection.admit()` resolves its credential verifier through the
// `connection:authentication` sub-service, so a Host that splits the two
// requires the caller to inject both names (colon form since DSH 0.4).
export const inject = ['connection', 'connection:authentication', 'webServer']

/** Same-origin version endpoint for the My Plugins version card. */
export const VERSION_ENDPOINT = '/update-watch/version'
/** Same-origin compatibility report for the running profile. */
export const COMPAT_ENDPOINT = '/update-watch/compat'
/** Same-origin stable-compatibility check for one registry candidate version. */
export const COMPAT_CANDIDATE_ENDPOINT = '/update-watch/compat/candidate'
const PACKAGE_NAME = 'dsh-update-watch'
const REPOSITORY_URL = 'https://github.com/Stijnus/dsh-update-watch'
const packageJson = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

/** Read the installed manifest on each request so a linked bump shows at once. */
function currentVersion() {
  try {
    const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version
    if (typeof version === 'string' && version !== '') return version
  } catch {
    // A missing or unreadable manifest leaves the loaded version.
  }
  return packageJson.version
}

/** Register the owner-only version check route. */
export function apply(ctx) {
  const versionProbe = createVersionProbe({
    name: PACKAGE_NAME,
    current: currentVersion,
    repository: REPOSITORY_URL,
  })
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: VERSION_ENDPOINT,
    handler: (request, response) => serveVersion(ctx, versionProbe, request, response),
  }))
  const compatibility = createCompatibilityProbe()
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: COMPAT_ENDPOINT,
    handler: (request, response) => serveCompat(ctx, compatibility, request, response),
  }))
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: COMPAT_CANDIDATE_ENDPOINT,
    handler: (request, response) => serveCandidateCompatibility(ctx, compatibility, request, response),
  }))
}

async function serveVersion(ctx, probe, request, response) {
  const rejection = ownerRejection(ctx, request)
  if (rejection) return respond(response, rejection.status, { reason: rejection.error })
  if (request.method !== 'GET') return respond(response, 405, { reason: 'method-not-allowed' })
  const url = new URL(request.url ?? VERSION_ENDPOINT, 'http://localhost')
  try {
    return respond(response, 200, await probe(url.searchParams.get('refresh') === '1'))
  } catch {
    return respond(response, 200, {
      name: PACKAGE_NAME,
      current: currentVersion(),
      latest: null,
      status: 'unreachable',
      registry: null,
      npmUrl: `https://www.npmjs.com/package/${PACKAGE_NAME}`,
      releaseUrl: `${REPOSITORY_URL}/releases/latest`,
      checkedAt: Date.now(),
    })
  }
}

async function serveCompat(ctx, compatibility, request, response) {
  const rejection = ownerRejection(ctx, request)
  if (rejection) return respond(response, rejection.status, { reason: rejection.error })
  if (request.method !== 'GET') return respond(response, 405, { reason: 'method-not-allowed' })
  const url = new URL(request.url ?? COMPAT_ENDPOINT, 'http://localhost')
  const channel = url.searchParams.get('channel') ?? 'stable'
  if (!CHANNELS.includes(channel)) return respond(response, 400, { reason: 'invalid-channel' })
  try {
    return respond(response, 200, await compatibility.getReport({
      channel,
      refresh: url.searchParams.get('refresh') === '1',
    }))
  } catch {
    return respond(response, 200, {
      status: 'error',
      channel,
      targetVersion: null,
      plugins: [],
      blockers: [],
      reason: 'compatibility-check-failed',
      checkedAt: Date.now(),
    })
  }
}

async function serveCandidateCompatibility(ctx, compatibility, request, response) {
  const rejection = ownerRejection(ctx, request)
  if (rejection) return respond(response, rejection.status, { reason: rejection.error })
  if (request.method !== 'GET') return respond(response, 405, { reason: 'method-not-allowed' })
  const url = new URL(request.url ?? COMPAT_CANDIDATE_ENDPOINT, 'http://localhost')
  const name = url.searchParams.get('name') ?? ''
  const version = url.searchParams.get('version') ?? ''
  const registry = url.searchParams.get('registry') ?? undefined
  try {
    return respond(response, 200, await compatibility.checkCandidate({ name, version, registry }))
  } catch {
    return respond(response, 200, { status: 'error', name, version })
  }
}

function ownerRejection(ctx, request) {
  const admission = ctx.connection.admit(request)
  if ('rejection' in admission) {
    return { status: admission.rejection, error: admission.rejection === 401 ? 'unauthorized' : 'forbidden' }
  }
  if (admission.peer.principal.kind !== 'owner') return { status: 403, error: 'forbidden' }
  return null
}

function respond(response, status, payload) {
  if (response.writableEnded || response.headersSent === true) return
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  response.end(JSON.stringify(payload))
}
