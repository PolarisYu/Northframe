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

function mediaBlocks(maxWidth) {
  const blocks = []
  const marker = `@media (max-width: ${maxWidth}px) {`
  let from = 0
  while (true) {
    const start = css.indexOf(marker, from)
    if (start === -1) break
    let depth = 0
    let end = start
    for (; end < css.length; end += 1) {
      if (css[end] === '{') depth += 1
      else if (css[end] === '}') {
        depth -= 1
        if (depth === 0) break
      }
    }
    blocks.push(css.slice(start + marker.length, end))
    from = end + 1
  }
  assert.ok(blocks.length > 0, `missing @media ${maxWidth}`)
  return blocks
}

test('narrow console header keeps text labels on one line', () => {
  assert.match(css, /\.console-header > div > span,\s*\.console-header strong\s*\{[^}]*white-space\s*:\s*nowrap/)
  const theme = block('.console-theme-toggle')
  assert.match(theme, /flex\s*:\s*0 0 auto/)
  assert.match(theme, /white-space\s*:\s*nowrap/)

  const compact = mediaBlocks(520).join('\n')
  assert.match(compact, /\.console-theme-toggle > span:last-child\s*\{[^}]*display\s*:\s*none/)
  assert.match(compact, /\.console-theme-toggle\s*\{[^}]*gap\s*:\s*0/)

  const tiny = mediaBlocks(380).join('\n')
  assert.match(tiny, /\.console-header > div > span\s*\{[^}]*display\s*:\s*none/)
})

test('posts heading actions no longer wrap on narrow screens', () => {
  const actions = block('.posts-heading-actions')
  assert.match(actions, /flex\s*:\s*0 0 auto/)
  assert.match(actions, /white-space\s*:\s*nowrap/)
  assert.match(block('.posts-heading-actions button'), /white-space\s*:\s*nowrap/)
  assert.match(block('.posts-count'), /white-space\s*:\s*nowrap/)

  const narrow = mediaBlocks(640).join('\n')
  assert.match(narrow, /\.posts-heading\s*\{[^}]*flex-direction\s*:\s*column/)
})
