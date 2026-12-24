import assert from 'node:assert/strict'
import test from 'node:test'
import { parseLayoutPreference, resolveEditorLayout } from './editor-layout.ts'

const base = {
  preference: 'auto',
  width: 1524,
  height: 1280,
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0',
  coarsePointer: false,
  maxTouchPoints: 0,
}

const phone = 'Mozilla/5.0 (Linux; Android 15; 23127PN0CC) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36'

test('wide desktop defaults to the split view', () => {
  assert.deepEqual(resolveEditorLayout(base), {
    layout: 'split',
    chrome: 'desktop',
    mobile: false,
    reason: 'wide',
  })
})

test('a narrow phone defaults to the single-column IR editor', () => {
  const result = resolveEditorLayout({
    ...base,
    width: 390,
    height: 844,
    userAgent: phone,
    coarsePointer: true,
    maxTouchPoints: 5,
  })
  assert.equal(result.layout, 'single')
  assert.equal(result.chrome, 'compact')
  assert.equal(result.mobile, true)
  assert.equal(result.reason, 'narrow')
})

test('a phone in landscape stays on the compact single-column editor', () => {
  const result = resolveEditorLayout({
    ...base,
    width: 900,
    height: 400,
    userAgent: phone,
    coarsePointer: true,
    maxTouchPoints: 5,
  })
  assert.equal(result.layout, 'single')
  assert.equal(result.chrome, 'compact')
})

test('a portrait tablet uses the compact editor even above the phone width', () => {
  const result = resolveEditorLayout({
    ...base,
    width: 834,
    height: 1194,
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)',
    coarsePointer: true,
    maxTouchPoints: 5,
  })
  assert.equal(result.layout, 'single')
  assert.equal(result.chrome, 'compact')
})

test('a landscape tablet can use the split view', () => {
  const result = resolveEditorLayout({
    ...base,
    width: 1194,
    height: 834,
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)',
    coarsePointer: true,
    maxTouchPoints: 5,
  })
  assert.equal(result.layout, 'split')
  assert.equal(result.chrome, 'desktop')
})

test('an explicit single preference wins on desktop', () => {
  assert.equal(resolveEditorLayout({ ...base, preference: 'single' }).layout, 'single')
})

test('an explicit split preference never cramps a phone', () => {
  const result = resolveEditorLayout({
    ...base,
    preference: 'split',
    width: 390,
    height: 844,
    userAgent: phone,
    coarsePointer: true,
    maxTouchPoints: 5,
  })
  assert.equal(result.layout, 'single')
  assert.equal(result.chrome, 'compact')
  assert.equal(result.reason, 'preference')
})

test('a narrow desktop window falls back to single column with desktop chrome', () => {
  const result = resolveEditorLayout({ ...base, width: 900, height: 700 })
  assert.equal(result.layout, 'single')
  assert.equal(result.chrome, 'desktop')
})

test('a tall desktop monitor does not force a split by width alone', () => {
  const result = resolveEditorLayout({ ...base, width: 1100, height: 1500 })
  assert.equal(result.layout, 'single')
  assert.equal(result.chrome, 'desktop')
})

test('stored layout preferences parse safely and fall back to auto', () => {
  assert.equal(parseLayoutPreference('single'), 'single')
  assert.equal(parseLayoutPreference('split'), 'split')
  assert.equal(parseLayoutPreference(null), 'auto')
  assert.equal(parseLayoutPreference('bogus'), 'auto')
})
