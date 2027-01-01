#!/usr/bin/env node
/**
 * End-to-end check of the published-update path for dsh-update-watch.
 *
 * Drives the real Web UI of a consumer profile through headless Chrome: waits
 * for the Update Watch notice to offer a newer npm version, clicks its Update
 * button, waits for the success message, and verifies the profile manifest and
 * installed package. Nothing is mocked.
 *
 * Prerequisites:
 *   - a running Web profile that installs dsh-update-watch from npm;
 *   - an older registry copy of one plugin in that profile, for example
 *     "dsh plugin --profile web add dsh-workspace-status@0.5.1" while npm
 *     latest is 0.5.2;
 *   - the tokenized URL printed by "dsh web --port <port>";
 *   - Google Chrome and playwright-core (resolvable from the repo, via
 *     PLAYWRIGHT_CORE / --playwright-core, or in the desktop profile's
 *     node_modules).
 *
 * Usage:
 *   node verify/e2e-update.cjs --url <tokenized-url> --profile <profile-dir> \
 *     --name <package> --to <version> [--from <version>] [--timeout <ms>] \
 *     [--out <report.json>] [--screenshots <dir>] [--browser chrome] \
 *     [--playwright-core <dir>] [--headed]
 *
 * Exit code 0 means the notice offered the row, the Update click succeeded,
 * the success message was shown and the profile now holds the target version.
 */
'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const argument = argv[i]
    if (typeof argument !== 'string' || !argument.startsWith('--')) continue
    const key = argument.slice(2)
    const value = argv[i + 1]
    if (value === undefined || value.startsWith('--')) {
      out[key] = true
      continue
    }
    out[key] = value
    i++
  }
  return out
}

function expandHome(value) {
  if (value === '~') return os.homedir()
  if (value.startsWith('~/')) return path.join(os.homedir(), value.slice(2))
  return value
}

function loadPlaywright(args) {
  const tried = []
  const explicit = [args['playwright-core'], process.env.PLAYWRIGHT_CORE].filter((value) => typeof value === 'string' && value.length > 0)
  for (const directory of explicit) {
    const resolved = path.resolve(expandHome(directory))
    tried.push(resolved)
    try {
      return require(resolved)
    } catch (error) {
      // try the next source
    }
  }
  try {
    return require('playwright-core')
  } catch (error) {
    tried.push("require('playwright-core')")
  }
  const guesses = [
    path.join(os.homedir(), '.dsh', 'profiles', 'desktop', 'node_modules', 'playwright-core'),
    path.join(os.homedir(), '.npm-global', 'lib', 'node_modules', '@playwright', 'cli', 'node_modules', 'playwright-core'),
  ]
  for (const guess of guesses) {
    if (!fs.existsSync(guess)) continue
    tried.push(guess)
    try {
      return require(guess)
    } catch (error) {
      // try the next source
    }
  }
  throw new Error('playwright-core not found; pass --playwright-core <dir> or set PLAYWRIGHT_CORE (tried: ' + tried.join(', ') + ')')
}

function usage() {
  return [
    'usage: node verify/e2e-update.cjs --url <tokenized-url> --profile <profile-dir>',
    '       --name <package> --to <version> [--from <version>] [--timeout <ms>]',
    '       [--out <report.json>] [--screenshots <dir>] [--browser chrome]',
    '       [--playwright-core <dir>] [--headed]',
  ].join('\n')
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const startedAt = Date.now()
  const missing = ['url', 'profile', 'name', 'to'].filter((key) => typeof args[key] !== 'string' || args[key].length === 0)
  if (missing.length > 0) {
    console.error(usage())
    process.exitCode = 2
    return
  }
  const url = args.url
  const name = args.name
  const to = args.to
  const wanted = typeof args.from === 'string' ? args.from : undefined
  const timeoutMs = Number(args.timeout === undefined ? 90000 : args.timeout)
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    console.error('e2e-update: --timeout must be a positive number of milliseconds')
    process.exitCode = 2
    return
  }
  const profileDir = path.resolve(expandHome(args.profile))
  const shotsDir = typeof args.screenshots === 'string' ? path.resolve(expandHome(args.screenshots)) : undefined
  if (shotsDir !== undefined) fs.mkdirSync(shotsDir, { recursive: true })
  const outPath = typeof args.out === 'string' ? path.resolve(expandHome(args.out)) : undefined

  const manifestPath = path.join(profileDir, 'package.json')
  const installedPath = path.join(profileDir, 'node_modules', name, 'package.json')
  const readJson = (file) => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (error) {
      return undefined
    }
  }
  const dependency = () => {
    const manifest = readJson(manifestPath)
    return manifest && manifest.dependencies ? manifest.dependencies[name] : undefined
  }
  const installed = () => {
    const manifest = readJson(installedPath)
    return manifest ? manifest.version : undefined
  }
  const dependencyMatches = (value, version) => value === version || value === '^' + version || value === '~' + version

  const before = installed()
  const beforeDependency = dependency()
  const checks = []
  const shots = []
  function check(id, pass, expected, observed, note) {
    const ok = pass === true
    checks.push({ id, pass: ok, expected, observed, ...(note === undefined ? {} : { note }) })
    const line = (ok ? 'PASS' : 'FAIL') + ' ' + id + ' - expected ' + JSON.stringify(expected) + ', observed ' + JSON.stringify(observed)
    console.log(note === undefined ? line : line + ' (' + note + ')')
  }
  function writeReport(extra) {
    if (outPath === undefined) return
    const after = installed()
    const depAfter = dependency()
    const report = {
      ok: extra.ok === true,
      name,
      from: before === undefined ? null : before,
      to,
      url,
      profile: profileDir,
      outcome: extra.outcome === undefined ? null : extra.outcome,
      checks,
      noticeBefore: extra.noticeBefore === undefined ? null : extra.noticeBefore,
      resultText: extra.resultText === undefined ? null : extra.resultText,
      installed: { before: before === undefined ? null : before, after: after === undefined ? null : after },
      dependency: { before: beforeDependency === undefined ? null : beforeDependency, after: depAfter === undefined ? null : depAfter },
      screenshots: shots,
      durationMs: Date.now() - startedAt,
      time: new Date().toISOString(),
    }
    fs.mkdirSync(path.dirname(outPath), { recursive: true })
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n')
  }
  const escapeRe = (value) => value.replace(/[.*+?^$()|{}\\]/g, '\\$&').replace(/[\[\]]/g, '\\$&')
  const updateLabel = new RegExp('^Update ' + escapeRe(name) + ' to ' + escapeRe(to) + '$')
  const updatedText = new RegExp(escapeRe(name) + ' updated to ' + escapeRe(to))
  const restartText = /Restart DeepSeek Harness to finish/
  const failureText = /Could not update|could not be updated|was not updated|refused the update|need approval|Lost track/
  const snippet = (text) => {
    const index = text.indexOf(name)
    const slice = index < 0 ? text.slice(-300) : text.slice(Math.max(0, index - 120), index + 220)
    return slice.replace(/\s+/g, ' ').trim()
  }

  console.log('e2e-update: ' + name + ' ' + (before === undefined ? '(missing)' : before) + ' -> ' + to + ' in ' + profileDir)
  if (before === to) {
    console.error('e2e-update: ' + name + '@' + to + ' is already installed; install an older registry copy first')
    process.exitCode = 2
    return
  }
  if (wanted !== undefined) {
    check('installed-before', before === wanted, wanted, before === undefined ? '(missing)' : before)
    if (before !== wanted) {
      writeReport({ ok: false, outcome: 'wrong-start-version' })
      process.exitCode = 1
      return
    }
  }

  const playwright = loadPlaywright(args)
  const chromium = playwright.chromium
  let browser
  try {
    browser = await chromium.launch({
      headless: args.headed !== true,
      channel: typeof args.browser === 'string' ? args.browser : 'chrome',
      args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
    })
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
    const page = await context.newPage()
    const pageErrors = []
    page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 300)))
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })

    const shoot = async (label) => {
      if (shotsDir === undefined) return
      const file = path.join(shotsDir, label + '.png')
      await page.screenshot({ path: file })
      shots.push(file)
    }
    const dump = async (label) => {
      const text = await page.evaluate(() => document.body.innerText)
      if (shotsDir !== undefined) fs.writeFileSync(path.join(shotsDir, label + '.txt'), text)
      return text
    }

    const button = page.getByRole('button', { name: updateLabel })
    let offered = false
    const offeredUntil = Date.now() + timeoutMs
    while (Date.now() < offeredUntil) {
      const cont = page.getByRole('button', { name: 'Continue', exact: true })
      const contVisible = await cont.count() > 0 && await cont.first().isVisible().catch(() => false)
      if (contVisible) {
        await cont.first().click().catch(() => {})
        await page.waitForTimeout(500)
      }
      const visible = await button.count() > 0 && await button.first().isVisible().catch(() => false)
      if (visible) {
        offered = true
        break
      }
      await page.waitForTimeout(500)
    }
    const textBefore = await dump('before')
    const noticeBefore = snippet(textBefore)
    await shoot('before')
    console.log('notice before: ' + noticeBefore)
    check('notice-row', offered && textBefore.includes(name) && textBefore.includes(to), name + ' offered (' + (before === undefined ? '?' : before) + ' -> ' + to + ')', offered ? 'offered' : 'not offered', offered ? undefined : 'no Update Watch update row appeared before the timeout')
    if (!offered) {
      writeReport({ ok: false, outcome: 'no-update-offered', noticeBefore })
      process.exitCode = 1
      return
    }

    await button.first().click()
    console.log('clicked Update')

    let outcome = 'timeout'
    let textAfter = ''
    const updatedUntil = Date.now() + timeoutMs
    while (Date.now() < updatedUntil) {
      await page.waitForTimeout(1200)
      textAfter = await page.evaluate(() => document.body.innerText)
      if (updatedText.test(textAfter)) {
        outcome = restartText.test(textAfter) ? 'restart-required' : 'updated'
        break
      }
      if (failureText.test(textAfter)) {
        outcome = 'error'
        break
      }
      if (installed() === to && dependencyMatches(dependency(), to)) {
        await page.waitForTimeout(1500)
        textAfter = await page.evaluate(() => document.body.innerText)
        outcome = 'disk-updated'
        break
      }
    }
    await dump('after')
    await shoot('after')
    const resultText = snippet(textAfter)
    console.log('outcome: ' + outcome)
    console.log('result: ' + resultText)

    const successShown = updatedText.test(textAfter)
    check('ui-success', successShown, name + ' updated to ' + to, successShown ? (outcome === 'restart-required' ? 'updated (restart required)' : 'updated') : outcome, outcome === 'error' ? resultText : undefined)
    check('installed-version', installed() === to, to, installed() === undefined ? '(missing)' : installed())
    check('profile-dependency', dependencyMatches(dependency(), to), to, dependency() === undefined ? '(missing)' : dependency())
    const ok = checks.every((entry) => entry.pass === true) && successShown && installed() === to
    if (pageErrors.length > 0) console.log('page errors: ' + pageErrors.slice(0, 3).join(' | '))
    writeReport({ ok, outcome, noticeBefore, resultText })
    console.log((ok ? 'e2e-update: PASS' : 'e2e-update: FAIL') + ' (' + name + ' ' + (before === undefined ? '?' : before) + ' -> ' + (installed() === undefined ? '?' : installed()) + ')')
    process.exitCode = ok ? 0 : 1
  } catch (error) {
    console.error('e2e-update: ' + (error instanceof Error ? error.message : String(error)))
    writeReport({ ok: false, outcome: 'error' })
    process.exitCode = 1
  } finally {
    if (browser !== undefined) await browser.close().catch(() => {})
  }
}

main().catch((error) => {
  console.error('e2e-update: ' + (error instanceof Error ? error.message : String(error)))
  process.exitCode = 1
})
