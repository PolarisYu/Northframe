import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const css = readFileSync(path.resolve('app', 'globals.css'), 'utf8')

function rule(selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css)
  assert.ok(match, `missing ${selector}`)
  return match[1] ?? ''
}

test('home accent caps reuse the Metro article h2 split-line style', () => {
  const articleRule = rule('.prose h2')
  assert.match(articleRule, /44px\s+3px/)

  for (const selector of ['.hero-grid::before', '.site-footer::before']) {
    const body = rule(selector)
    assert.match(body, /top\s*:\s*0/)
    assert.match(body, /left\s*:\s*0/)
    assert.match(body, /width\s*:\s*44px/)
    assert.match(body, /height\s*:\s*3px/)
    assert.match(body, /background\s*:\s*var\(--accent\)/)
    assert.doesNotMatch(body, /clip-path/)
  }

  const sectionCap = /\.featured \.section-heading::after,\s*\.latest \.section-heading::after\s*\{([^}]*)\}/.exec(css)
  assert.ok(sectionCap)
  const sectionBody = sectionCap[1] ?? ''
  assert.match(sectionBody, /bottom\s*:\s*-4px/)
  assert.match(sectionBody, /left\s*:\s*0/)
  assert.match(sectionBody, /width\s*:\s*44px/)
  assert.match(sectionBody, /height\s*:\s*3px/)
  assert.doesNotMatch(sectionBody, /clip-path/)
})
