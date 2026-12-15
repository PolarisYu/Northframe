import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { DEFAULT_SITE_SETTINGS } from '@northframe/content/site'

const tokens = readFileSync(path.resolve('..', '..', 'packages', 'ui', 'src', 'tokens.css'), 'utf8')

function variables(block: string) {
  const values = new Map<string, string>()
  for (const match of block.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/gi)) {
    const name = match[1]
    const value = match[2]
    if (name && value) values.set(name, value.trim())
  }
  return values
}

const light = variables(/:root \{([\s\S]*?)\n\}/.exec(tokens)?.[1] ?? '')
const dark = variables(/:root\[data-theme="dark"\] \{([\s\S]*?)\n\}/.exec(tokens)?.[1] ?? '')

function luminance(hex: string) {
  const value = hex.replace('#', '')
  const channels = [0, 2, 4].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16) / 255)
  const linear = channels.map((channel) => (
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  ))
  return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722
}

function contrast(foreground: string, background: string) {
  const a = luminance(foreground)
  const b = luminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function darkenedAccent(hex: string) {
  const value = hex.replace('#', '')
  const channels = [0, 2, 4].map((offset) => (
    Math.round(Number.parseInt(value.slice(offset, offset + 2), 16) * 0.75)
  ))
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

test('secondary light-theme text tokens keep WCAG AA contrast on public surfaces', () => {
  for (const token of ['--muted', '--faint']) {
    const color = light.get(token)
    assert.ok(color?.startsWith('#'), `${token} must be a hex colour`)
    for (const surface of ['--page', '--surface', '--surface-subtle']) {
      const background = light.get(surface)
      assert.ok(background?.startsWith('#'), `${surface} must be a hex colour`)
      assert.ok(
        contrast(color!, background!) >= 4.5,
        `${token} ${color} on ${surface} ${background} has contrast ${contrast(color!, background!).toFixed(2)}`,
      )
    }
  }
})

test('secondary dark-theme text tokens keep WCAG AA contrast on public surfaces', () => {
  for (const token of ['--muted', '--faint']) {
    const color = dark.get(token)
    assert.ok(color?.startsWith('#'), `${token} must be a hex colour`)
    for (const surface of ['--page', '--surface', '--surface-subtle']) {
      const background = dark.get(surface)
      assert.ok(background?.startsWith('#'), `${surface} must be a hex colour`)
      assert.ok(
        contrast(color!, background!) >= 4.5,
        `${token} ${color} on ${surface} ${background} has contrast ${contrast(color!, background!).toFixed(2)}`,
      )
    }
  }
})

test('the default accent category label keeps WCAG AA contrast on its soft background', () => {
  const accent = DEFAULT_SITE_SETTINGS.appearance.accentColor
  const soft = '#dceef9'
  assert.ok(contrast(darkenedAccent(accent), soft) >= 4.5)
  assert.match(light.get('--accent-soft-ink') ?? '', /^color-mix\(in srgb, var\(--accent\) 75%, #000000\)$/)
  assert.equal(dark.get('--accent-soft-ink'), 'var(--accent)')
})
