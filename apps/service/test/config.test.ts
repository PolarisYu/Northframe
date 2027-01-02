import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { loadConfig } from '../src/config'

test('rejects blanket trust-proxy and non-HTTPS production origins', () => {
  assert.throws(() => loadConfig({ NORTHFRAME_TRUST_PROXY: 'true' }))
  assert.throws(() => loadConfig({ NODE_ENV: 'production', NORTHFRAME_PUBLIC_ORIGIN: 'http://example.com' }))
  const config = loadConfig({ NORTHFRAME_TRUST_PROXY: '192.0.2.10,2001:db8::1' })
  assert.deepEqual(config.trustProxy, ['192.0.2.10', '2001:db8::1'])
})

test('prevents SQLite state from being placed inside the public static root', () => {
  assert.throws(() => loadConfig({
    NORTHFRAME_WEB_OUTPUT_ROOT: '/tmp/northframe-public',
    NORTHFRAME_STORAGE_ROOT: '/tmp/northframe-public/private/northframe.db',
  }))
})

test('rejects origins containing embedded credentials', () => {
  assert.throws(() => loadConfig({ NORTHFRAME_PUBLIC_ORIGIN: 'https://user:password@example.com' }))
})

test('demo mode defaults off and validates optional owner bypass key', () => {
  const off = loadConfig({})
  assert.equal(off.demoMode, false)
  assert.equal(off.demoOwnerKey, null)
  const on = loadConfig({
    NORTHFRAME_DEMO_MODE: 'true',
    NORTHFRAME_DEMO_OWNER_KEY: 'demo-owner-key-0123456789abcdef',
  })
  assert.equal(on.demoMode, true)
  assert.equal(on.demoOwnerKey, 'demo-owner-key-0123456789abcdef')
  assert.throws(
    () => loadConfig({ NORTHFRAME_DEMO_MODE: 'true', NORTHFRAME_DEMO_OWNER_KEY: 'too-short' }),
    /at least 16 characters/,
  )
})

test('rejects a web output root that contains the repository or app source', () => {
  const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..')
  assert.throws(() => loadConfig({ NORTHFRAME_WEB_OUTPUT_ROOT: repoRoot }))
  assert.throws(() => loadConfig({ NORTHFRAME_WEB_OUTPUT_ROOT: path.join(repoRoot, 'apps') }))
  assert.throws(() => loadConfig({ NORTHFRAME_WEB_OUTPUT_ROOT: path.join(repoRoot, 'apps', 'web') }))
  // The default initial build output inside apps/web/out remains valid.
  assert.doesNotThrow(() => loadConfig({ NORTHFRAME_WEB_OUTPUT_ROOT: path.join(repoRoot, 'apps', 'web', 'out') }))
})

test('resolves site settings beside the public content root by default', () => {
  const config = loadConfig({ NORTHFRAME_PUBLIC_CONTENT_ROOT: '/tmp/northframe-content/public' })
  assert.equal(config.siteSettingsPath, path.resolve('/tmp/northframe-content/site.yaml'))
  const custom = loadConfig({ NORTHFRAME_SITE_SETTINGS_PATH: '/tmp/custom-site.yaml' })
  assert.equal(custom.siteSettingsPath, path.resolve('/tmp/custom-site.yaml'))
})

test('keeps site settings out of the static release root', () => {
  assert.throws(() => loadConfig({
    NORTHFRAME_WEB_OUTPUT_ROOT: '/tmp/northframe-public',
    NORTHFRAME_SITE_SETTINGS_PATH: '/tmp/northframe-public/site.yaml',
  }))
})

test('backup schedule defaults off outside production and daily with retention 7 in production', () => {
  const dev = loadConfig({})
  assert.deepEqual(dev.backupSchedule, { enabled: false, intervalHours: 0, retention: 7 })
  const prod = loadConfig({
    NODE_ENV: 'production',
    NORTHFRAME_PUBLIC_ORIGIN: 'https://blog.example.com',
    NORTHFRAME_ADMIN_ORIGIN: 'https://admin.example.com',
  })
  assert.deepEqual(prod.backupSchedule, { enabled: true, intervalHours: 24, retention: 7 })
})

test('backup schedule accepts env overrides and rejects invalid values', () => {
  const custom = loadConfig({
    NORTHFRAME_BACKUP_SCHEDULE_HOURS: '6',
    NORTHFRAME_BACKUP_RETENTION: '3',
  })
  assert.deepEqual(custom.backupSchedule, { enabled: true, intervalHours: 6, retention: 3 })
  const disabled = loadConfig({
    NODE_ENV: 'production',
    NORTHFRAME_PUBLIC_ORIGIN: 'https://blog.example.com',
    NORTHFRAME_ADMIN_ORIGIN: 'https://admin.example.com',
    NORTHFRAME_BACKUP_SCHEDULE_HOURS: '0',
  })
  assert.deepEqual(disabled.backupSchedule, { enabled: false, intervalHours: 0, retention: 7 })
  assert.throws(() => loadConfig({ NORTHFRAME_BACKUP_SCHEDULE_HOURS: '-1' }))
  assert.throws(() => loadConfig({ NORTHFRAME_BACKUP_SCHEDULE_HOURS: '169' }))
  assert.throws(() => loadConfig({ NORTHFRAME_BACKUP_SCHEDULE_HOURS: '1.5' }))
  assert.throws(() => loadConfig({ NORTHFRAME_BACKUP_RETENTION: '0' }))
  assert.throws(() => loadConfig({ NORTHFRAME_BACKUP_RETENTION: '101' }))
})

test('rejects static roots that overlap state, content or each other', () => {
  const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..')
  const base = {
    NORTHFRAME_STORAGE_ROOT: '/tmp/nf-roots/storage',
    NORTHFRAME_PUBLIC_CONTENT_ROOT: '/tmp/nf-roots/content/public',
    NORTHFRAME_DRAFTS_ROOT: '/tmp/nf-roots/content/drafts',
    NORTHFRAME_PRIVATE_CONTENT_ROOT: '/tmp/nf-roots/content/private',
  }
  assert.doesNotThrow(() => loadConfig(base))
  assert.throws(
    () => loadConfig({ ...base, NORTHFRAME_MEDIA_ROOT: base.NORTHFRAME_STORAGE_ROOT }),
    /NORTHFRAME_MEDIA_ROOT must not contain NORTHFRAME_STORAGE_ROOT/,
  )
  assert.throws(
    () => loadConfig({ ...base, NORTHFRAME_MEDIA_ROOT: repoRoot }),
    /NORTHFRAME_MEDIA_ROOT must not contain the repository/,
  )
  assert.throws(
    () => loadConfig({ ...base, NORTHFRAME_MEDIA_ROOT: '/tmp/nf-roots/content/public/media' }),
    /NORTHFRAME_MEDIA_ROOT must be outside NORTHFRAME_PUBLIC_CONTENT_ROOT/,
  )
  assert.throws(
    () => loadConfig({
      ...base,
      NORTHFRAME_MEDIA_ROOT: '/tmp/nf-roots/media',
      NORTHFRAME_PRIVATE_MEDIA_ROOT: '/tmp/nf-roots/media/private',
    }),
    /must not overlap/,
  )
  assert.throws(
    () => loadConfig({ ...base, NORTHFRAME_ADMIN_OUTPUT_ROOT: '/tmp/nf-roots' }),
    /NORTHFRAME_ADMIN_OUTPUT_ROOT must not contain NORTHFRAME_STORAGE_ROOT/,
  )
  assert.throws(
    () => loadConfig({ ...base, NORTHFRAME_ADMIN_OUTPUT_ROOT: '/tmp/nf-roots/storage/admin' }),
    /NORTHFRAME_ADMIN_OUTPUT_ROOT must be outside NORTHFRAME_STORAGE_ROOT/,
  )
  assert.throws(
    () => loadConfig({ ...base, NORTHFRAME_ADMIN_OUTPUT_ROOT: repoRoot }),
    /NORTHFRAME_ADMIN_OUTPUT_ROOT/,
  )
})

test('site settings cannot point into public, draft or private content', () => {
  for (const [root, settings] of [
    ['/tmp/content/public', '/tmp/content/public/site.yaml'],
    ['/tmp/content/drafts', '/tmp/content/drafts/site.yaml'],
    ['/tmp/content/private', '/tmp/content/private/site.yaml'],
  ]) {
    assert.throws(() => loadConfig({
      NORTHFRAME_PUBLIC_CONTENT_ROOT: '/tmp/content/public',
      NORTHFRAME_DRAFTS_ROOT: '/tmp/content/drafts',
      NORTHFRAME_PRIVATE_CONTENT_ROOT: '/tmp/content/private',
      NORTHFRAME_SITE_SETTINGS_PATH: settings,
    }), root)
  }
})
