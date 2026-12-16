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

test('console layout follows the full-width VanBlog-style app shell', () => {
  const shell = block('.console-shell')
  assert.match(shell, /width\s*:\s*100%/)
  assert.doesNotMatch(shell, /max-width\s*:\s*1760px/)

  const body = block('.console-body')
  assert.match(body, /grid-template-columns\s*:\s*240px\s+minmax\(0,\s*1fr\)/)

  const main = /\.console-view > \.console-main:not\(\.article-editor\)\s*\{([^}]*)\}/.exec(css)
  assert.ok(main)
  assert.match(main[1], /max-width\s*:\s*1360px/)
  assert.match(main[1], /margin-inline\s*:\s*auto/)

  const login = block('.console-login')
  assert.match(login, /place-items\s*:\s*center/)

  const loginCard = block('.login-card')
  assert.match(loginCard, /width\s*:\s*min\(100%,\s*420px\)/)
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
