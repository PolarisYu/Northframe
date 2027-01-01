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

test('slanted accent caps are centred on their 1px rules', () => {
  for (const selector of ['.hero-grid::before', '.site-footer::before']) {
    const body = rule(selector)
    assert.match(body, /top\s*:\s*-2px/)
    assert.match(body, /height\s*:\s*3px/)
  }

  const sectionCap = /\.featured \.section-heading::after,\s*\.latest \.section-heading::after\s*\{([^}]*)\}/.exec(css)
  assert.ok(sectionCap)
  assert.match(sectionCap[1] ?? '', /bottom\s*:\s*-2px/)
  assert.match(sectionCap[1] ?? '', /height\s*:\s*3px/)
})
