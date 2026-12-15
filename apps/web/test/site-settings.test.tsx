import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import YAML from 'yaml'
import { DEFAULT_SITE_SETTINGS } from '@northframe/content/site'
import { accentCssVariables } from '../lib/accent'
import { readSiteSettingsFile, resolveSiteSettingsPath } from '../lib/site'
import { buildSiteMetadata } from '../lib/site-metadata'

test('settings paths resolve explicitly or beside the public content root', () => {
  assert.equal(
    resolveSiteSettingsPath({ NORTHFRAME_SITE_SETTINGS_PATH: 'custom/site.yaml' }),
    path.resolve('custom/site.yaml'),
  )
  assert.equal(
    resolveSiteSettingsPath({ NORTHFRAME_PUBLIC_CONTENT_ROOT: '/srv/site/content/public' }),
    path.resolve('/srv/site/content/site.yaml'),
  )
})

test('the tracked example settings match the compatibility defaults', async () => {
  const file = path.resolve('..', '..', 'examples', 'content', 'site.yaml')
  assert.deepEqual(readSiteSettingsFile(file), DEFAULT_SITE_SETTINGS)
})

test('missing settings use defaults; valid YAML is strictly parsed', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-web-settings-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  assert.deepEqual(readSiteSettingsFile(path.join(root, 'missing.yaml')), DEFAULT_SITE_SETTINGS)

  const custom = structuredClone(DEFAULT_SITE_SETTINGS)
  custom.identity.name = 'SITE_SENTINEL_NAME'
  custom.identity.description = 'SITE_SENTINEL_DESCRIPTION'
  custom.navigation = [{ label: '归档', href: '/archive' }]
  custom.footer.icp = '测试ICP备00000000号-1'
  custom.appearance.accentColor = '#2255aa'
  custom.appearance.accentColorDark = '#88bbee'
  const file = path.join(root, 'site.yaml')
  await writeFile(file, YAML.stringify(custom))
  assert.deepEqual(readSiteSettingsFile(file), custom)

  await writeFile(file, 'identity:\n  name: duplicate\n  name: invalid\n')
  assert.throws(() => readSiteSettingsFile(file), /duplicate|unique|key/i)
})

test('default metadata preserves the existing title and description', () => {
  const metadata = buildSiteMetadata(DEFAULT_SITE_SETTINGS, 'https://blog.example.com')
  assert.equal(metadata.metadataBase?.toString(), 'https://blog.example.com/')
  assert.deepEqual(metadata.title, { default: 'Polari_S_tation', template: '%s | Polari_S_tation' })
  assert.equal(metadata.description, '记录硬件、软件、摄影，以及把想法变成现实的过程。')
  assert.ok(JSON.stringify(metadata.icons).includes('/favicon.ico'))
  assert.ok(JSON.stringify(metadata.icons).includes('/favicon.svg'))
  const graph = metadata.openGraph
  assert.ok(graph && !Array.isArray(graph))
  const graphRecord = graph as Record<string, unknown>
  assert.equal(graphRecord.type, 'website')
  assert.equal(graphRecord.url, '/')
  assert.equal(graphRecord.siteName, 'Polari_S_tation')
  assert.deepEqual(graphRecord.images, [{
    url: '/og-default.png',
    alt: '记录硬件、软件、摄影，以及把想法变成现实的过程。',
    width: 1200,
    height: 630,
  }])
  const twitter = metadata.twitter
  assert.ok(twitter && !Array.isArray(twitter))
  const twitterRecord = twitter as Record<string, unknown>
  assert.equal(twitterRecord.card, 'summary_large_image')
  assert.deepEqual(twitterRecord.images, graphRecord.images)
})

test('custom metadata includes favicon and social sharing defaults', () => {
  const settings = structuredClone(DEFAULT_SITE_SETTINGS)
  settings.identity.favicon = '/media/ab/cd/favicon.webp'
  settings.seo.image = '/media/ab/cd/social.webp'
  const metadata = buildSiteMetadata(settings, 'https://blog.example.com')
  assert.deepEqual(metadata.icons, { icon: '/media/ab/cd/favicon.webp' })
  assert.equal(metadata.openGraph && !Array.isArray(metadata.openGraph) ? metadata.openGraph.siteName : null, settings.identity.name)
  assert.ok(JSON.stringify(metadata).includes('/media/ab/cd/social.webp'))
})

test('accent variables preserve default tokens and cover both themes', () => {
  const defaults = accentCssVariables(DEFAULT_SITE_SETTINGS.appearance)
  assert.equal(defaults['--site-accent-light'], '#0078d4')
  assert.equal(defaults['--site-accent-dark'], '#4cb5f5')
  assert.equal(defaults['--site-accent-soft-light'], '#dceef9')
  assert.equal(defaults['--site-accent-soft-dark'], '#153247')
  assert.equal(defaults['--site-accent-ink-light'], '#ffffff')
  assert.equal(defaults['--site-accent-ink-dark'], '#07151e')

  const custom = accentCssVariables({ accentColor: '#ff0000', accentColorDark: '#0000ff' })
  assert.equal(custom['--site-accent-light'], '#ff0000')
  assert.equal(custom['--site-accent-dark'], '#0000ff')
  assert.match(custom['--site-accent-soft-light'] ?? '', /^#[a-f0-9]{6}$/)
})
