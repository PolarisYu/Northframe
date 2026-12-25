import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  APP_VERSION,
  EDITOR_VERSION,
  VERSION_OSS_PROJECTS,
  VERSION_PACKAGES,
  VERSION_PRODUCTS,
  VERSION_REFERENCE_PROJECTS,
} from './version-data.ts'

function packageVersion(relativePath) {
  return JSON.parse(readFileSync(new URL(relativePath, import.meta.url), 'utf8')).version
}

function repoFile(relativePath) {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8')
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

test('version info matches workspace package versions', () => {
  const rootVersion = packageVersion('../../../package.json')
  assert.equal(APP_VERSION, rootVersion)
  assert.equal(EDITOR_VERSION, packageVersion('../../../packages/editor/package.json'))
  const workspacePaths = {
    '@northframe/editor': '../../../packages/editor/package.json',
    '@northframe/article-view': '../../../packages/article-view/package.json',
    '@northframe/ui': '../../../packages/ui/package.json',
    '@northframe/content': '../../../packages/content/package.json',
    '@northframe/admin': '../../../apps/admin/package.json',
    '@northframe/service': '../../../apps/service/package.json',
    '@northframe/web': '../../../apps/web/package.json',
  }
  assert.deepEqual(
    VERSION_PACKAGES.map((item) => item.name).sort(),
    Object.keys(workspacePaths).sort(),
  )
  for (const item of VERSION_PACKAGES) {
    assert.equal(item.version, packageVersion(workspacePaths[item.name]), item.name)
  }
  const lockfile = JSON.parse(repoFile('../../../package-lock.json'))
  assert.equal(lockfile.version, rootVersion)
  assert.equal(lockfile.packages[''].version, rootVersion)
  for (const [name, packagePath] of Object.entries(workspacePaths)) {
    const lockPath = packagePath.replace('../../../', '').replace('/package.json', '')
    assert.equal(lockfile.packages[lockPath]?.version, packageVersion(packagePath), `${name} lockfile`)
  }
  const versionPattern = escapeRegExp(rootVersion)
  assert.match(repoFile('../../../apps/service/src/app.ts'), new RegExp(`version: '${versionPattern}'`))
  assert.match(repoFile('../../../apps/service/src/mcp.ts'), new RegExp(`name: 'northframe', version: '${versionPattern}'`))
  for (const readme of ['README.md', 'README_EN.md']) {
    assert.match(repoFile(`../../../${readme}`), new RegExp(`version-v${versionPattern}-`), readme)
  }
})

test('version info documents Northframe, Northframe Editor and used open-source projects', () => {
  assert.deepEqual(VERSION_PRODUCTS.map((item) => item.id), ['northframe', 'editor'])
  assert.equal(VERSION_PRODUCTS[0].version, APP_VERSION)
  assert.equal(VERSION_PRODUCTS[1].version, EDITOR_VERSION)
  for (const product of VERSION_PRODUCTS) {
    assert.ok(product.license)
    assert.ok(product.highlights.length >= 3)
    assert.ok(product.links.every((link) => link.url.startsWith('https://')))
  }
  const names = VERSION_OSS_PROJECTS.map((item) => item.name).join(' | ')
  for (const expected of [
    'React', 'Next.js', 'Fastify', 'Vite', 'TypeScript', 'Node.js', 'SQLite', 'Zod', 'YAML',
    'KaTeX', 'Mermaid', 'Unified', 'highlight.js', 'sharp', '@modelcontextprotocol/sdk',
    'Pixelarticons', 'OpenCode',
  ]) {
    assert.match(names, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  }
  for (const project of VERSION_OSS_PROJECTS) {
    assert.ok(project.version, project.id)
    assert.ok(project.license, project.id)
    assert.match(project.url, /^https:\/\//, project.id)
    assert.ok(project.description.length > 20, project.id)
  }
})

test('version info documents reference projects with licenses and statuses', () => {
  const referenceNames = VERSION_REFERENCE_PROJECTS.map((item) => item.name)
  for (const expected of ['NextMe', 'Vditor', 'Cherry Markdown', 'CodeMirror 6', 'SilverBullet', 'Milkdown', 'Joplin', 'HedgeDoc', 'rehype-mermaid']) {
    assert.ok(referenceNames.includes(expected), expected)
  }
  for (const project of VERSION_REFERENCE_PROJECTS) {
    assert.ok(project.monogram.length >= 1 && project.monogram.length <= 3)
    assert.ok(project.license && project.status && project.description)
    assert.match(project.url, /^https:\/\//)
  }
})
