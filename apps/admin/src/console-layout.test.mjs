import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const css = await readFile(new URL('./styles.css', import.meta.url), 'utf8')

function block(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css)
  assert.ok(match, `missing ${selector}`)
  return match[1]
}

test('console shell is bounded and centred on wide screens', () => {
  const shell = block('.console-shell')
  assert.match(shell, /max-width\s*:\s*1760px/)
  assert.match(shell, /margin-inline\s*:\s*auto/)

  const main = block('.console-main')
  assert.match(main, /margin-inline\s*:\s*auto/)

  const login = block('.console-login')
  assert.match(login, /align-items\s*:\s*center/)
  assert.match(login, /margin-inline\s*:\s*auto/)

  const loginForm = /\.login-form\s*\{([^}]*)\}/g
  const matches = [...css.matchAll(loginForm)]
  assert.ok(matches.some((match) => /align-self\s*:\s*center/.test(match[1])))
})

test('admin header stays sticky and the sidebar fills the remaining viewport', () => {
  const header = block('.console-header')
  assert.match(header, /position\s*:\s*sticky/)
  assert.match(header, /top\s*:\s*0/)

  const nav = block('.console-nav')
  assert.match(nav, /position\s*:\s*sticky/)
  assert.match(nav, /top\s*:\s*var\(--console-header-h\)/)
  assert.match(nav, /height\s*:\s*calc\(100dvh\s*-\s*var\(--console-header-h\)\)/)
})
