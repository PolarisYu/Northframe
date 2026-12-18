import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_SITE_SETTINGS } from '@northframe/content/site'
import { diffSiteSettings, formatSettingValue } from './settings-diff.ts'

test('unchanged settings have no diff', () => {
  assert.deepEqual(diffSiteSettings(DEFAULT_SITE_SETTINGS, structuredClone(DEFAULT_SITE_SETTINGS)), [])
})

test('the diff labels changed fields and array entries', () => {
  const next = structuredClone(DEFAULT_SITE_SETTINGS)
  next.identity.name = 'New site'
  next.navigation[0].label = '日志'
  next.footer.icp = '测试ICP备123456号'
  const diff = diffSiteSettings(DEFAULT_SITE_SETTINGS, next)
  assert.deepEqual(diff.map((change) => change.label), ['站点名称', '导航 1 · 名称', 'ICP 备案'])
  assert.equal(diff[0]?.before, DEFAULT_SITE_SETTINGS.identity.name)
  assert.equal(diff[0]?.after, 'New site')
})

test('added and removed links appear in the diff', () => {
  const next = structuredClone(DEFAULT_SITE_SETTINGS)
  next.social.push({ label: 'GitHub', href: 'https://github.com/example' })
  assert.equal(diffSiteSettings(DEFAULT_SITE_SETTINGS, next).length, 2)
  next.social = []
  next.navigation = []
  const removed = diffSiteSettings(DEFAULT_SITE_SETTINGS, next)
  assert.ok(removed.some((change) => change.after === undefined))
  assert.equal(formatSettingValue(undefined), '（空）')
  assert.equal(formatSettingValue(''), '（空）')
})

test('dynamic background fields have readable diff labels', () => {
  const next = structuredClone(DEFAULT_SITE_SETTINGS)
  next.dynamicBackground.enabled = false
  next.dynamicBackground.palette = 'mint'
  next.dynamicBackground.toggle.variant = 'minimal'
  next.dynamicBackground.toggle.label = '像素'
  const labels = diffSiteSettings(DEFAULT_SITE_SETTINGS, next).map((change) => change.label)
  assert.deepEqual(labels, ['动态背景功能', '动态背景配色', '动态背景按钮样式', '动态背景按钮文案'])
})
