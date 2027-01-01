import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, access } from 'node:fs/promises'
import { constants } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = path => readFile(new URL(path, root), 'utf8')
const json = async path => JSON.parse(await read(path))
const exists = async path => { await access(new URL(path, root), constants.F_OK) }

test('package.json describes one self-contained bundle', async () => {
  const pkg = await json('package.json')
  assert.equal(pkg.name, 'dsh-update-watch')
  assert.equal(pkg.version, '0.4.6')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.main, 'index.js')
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.author, 'stijnus')
  assert.equal(pkg.publishConfig.access, 'public')
  assert.equal(typeof pkg.scripts.test, 'string')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dsh.client.immediately, true)
  for (const id of ['@deepseek-ai/dsh-api-remotes', '@deepseek-ai/dsh-client-locale', '@deepseek-ai/dsh-client-ui-layout']) {
    assert.ok(pkg.dsh.client.inject.includes(id), id + ' is injected')
  }
  assert.equal(pkg.dsh.compatibility.dsh, pkg.engines.dsh)
  assert.match(pkg.engines.dsh, /^>=0\.4\.0-rc\.\d+ <0\.5\.0-0$/)
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.exports['./icon'], './icon.svg')
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
  for (const file of ['index.js', 'client.js', 'lib', 'cordis.patch.yml', 'icon.svg', 'README.md', 'CHANGELOG.md', 'LICENSE', 'docs']) {
    assert.ok(pkg.files.includes(file), file + ' is packed')
  }
  assert.match(pkg.dsh.catalog.summary.en, /Update all/)
})

test('bundle files and Host entry are consistent', async () => {
  for (const file of ['index.js', 'client.js', 'lib/version-check.js', 'cordis.patch.yml', 'icon.svg', 'docs/DETAIL.md', 'docs/DETAIL.zh.md', 'docs/preview.svg', 'LICENSE']) {
    await exists(file)
  }
  const patch = await read('cordis.patch.yml')
  assert.match(patch, /- insert:/)
  assert.match(patch, /id: update-watch/)
  assert.match(patch, /name: dsh-update-watch/)
  const host = await read('index.js')
  assert.match(host, /export const name = 'update-watch'/)
  assert.match(host, /export const inject = \['connection', 'connection:authentication', 'webServer'\]/)
  assert.match(host, /export function apply\(ctx\)/)
  assert.match(host, /path: VERSION_ENDPOINT/)
  assert.match(host, /const VERSION_ENDPOINT = '\/update-watch\/version'/)
  const client = await read('client.js')
  assert.match(client, /window\.__ModuleLoader__\.load\(\{/)
  assert.match(client, /id: 'dsh-update-watch'/)
  assert.match(client, /factory\(require\) \{/)
  const requires = [...client.matchAll(/require\('([^']+)'\)/g)].map(match => match[1])
  assert.deepEqual(requires, ['react', 'react-dom'])
  assert.doesNotMatch(client, /appendChild\(|document\.body/)
  assert.match(client, /plugins\.bundle\.config/)
  assert.match(client, /plugins\.bundle\.settings/)
  assert.match(client, /data-plugin-detail="\$\{PACKAGE_NAME\}"\] \[data-package-info\]/)
})

test('locale metadata and detail documents point at the preview image', async () => {
  const en = await json('locale/en.json')
  const zh = await json('locale/zh.json')
  assert.equal(en.meta.title, 'Update watch')
  assert.equal(zh.meta.title, '更新监视')
  assert.equal(en.meta.detail, 'docs/DETAIL.md')
  assert.equal(zh.meta.detail, 'docs/DETAIL.zh.md')
  assert.match(en.meta.description, /Settings → General/)
  assert.match(zh.meta.description, /设置 → 通用/)
  assert.ok(en.meta.description.length > 100)
  for (const file of ['docs/DETAIL.md', 'docs/DETAIL.zh.md']) {
    const document = (await read(file)).trim()
    const lines = document.split('\n').filter(line => line.trim() !== '')
    assert.equal(lines.length, 1, file + ' is exactly one image line')
    assert.match(lines[0], /^!\[[^\]]+\]\(preview\.svg\)$/, file + ' references preview.svg')
  }
  const svg = await read('docs/preview.svg')
  assert.match(svg, /width="640" height="360" viewBox="0 0 640 360"/)
  assert.doesNotMatch(svg, /<text|<script|<foreignObject|on[a-z]+=|href="http/)
})

test('README and CHANGELOG describe the released version', async () => {
  const readme = await read('README.md')
  const readmeZh = await read('README.zh-CN.md')
  const changelog = await read('CHANGELOG.md')
  assert.match(readme, /Update all/)
  assert.match(readme, /Settings → General/)
  assert.match(readme, /My Plugins page/)
  assert.match(readme, /Latest release/)
  assert.match(readme, /Check again/)
  assert.match(readmeZh, /插件页/)
  assert.match(readmeZh, /最新发布/)
  assert.match(readme, /npm test/)
  assert.match(readme, /DeepSeek Harness update/)
  assert.match(changelog, /^## Unreleased/m)
  assert.match(changelog, /^## 0\.4\.0/m)
  assert.match(changelog, /^## 0\.4\.2/m)
  assert.match(changelog, /^## 0\.4\.3/m)
  assert.match(changelog, /^## 0\.3\.2/m)
  assert.match(changelog, /^## 0\.3\.1/m)
  assert.match(changelog, /^## 0\.3\.0/m)
  assert.match(changelog, /^## 0\.2\.0/m)
  assert.match(changelog, /^## 0\.1\.0/m)
})

test('icon is a self-contained original glyph', async () => {
  const icon = await read('icon.svg')
  assert.match(icon, /viewBox="0 0 36 36"/)
  assert.match(icon, /<path /)
  assert.doesNotMatch(icon, /<image|href="http|data:image/)
})
