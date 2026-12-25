import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { HIDE_AFTER, SHOW_AFTER, headerHasKeyboardFocus, nextHeaderState, type HeaderScrollState } from '../components/scroll-state'

function visible(anchorY: number): HeaderScrollState {
  return { hidden: false, anchorY }
}

function hidden(anchorY: number): HeaderScrollState {
  return { hidden: true, anchorY }
}

test('hides only after the downward threshold', () => {
  assert.deepEqual(nextHeaderState(visible(100), 100 + HIDE_AFTER), visible(100))
  assert.deepEqual(nextHeaderState(visible(100), 100 + HIDE_AFTER + 1), hidden(149))
})

test('reveals only after the upward threshold', () => {
  assert.deepEqual(nextHeaderState(hidden(500), 500 - SHOW_AFTER), hidden(500))
  assert.deepEqual(nextHeaderState(hidden(500), 500 - SHOW_AFTER - 1), visible(475))
})

test('small reversals do not flip the header', () => {
  let state = visible(0)
  for (const y of [60, 64, 60, 65, 70]) state = nextHeaderState(state, y)
  assert.equal(state.hidden, false)
  state = nextHeaderState(state, 140)
  assert.equal(state.hidden, true)
  for (const y of [135, 140, 130, 125]) state = nextHeaderState(state, y)
  assert.equal(state.hidden, true)
  assert.equal(nextHeaderState(state, 110).hidden, false)
})

test('continued downward travel moves the hidden anchor', () => {
  assert.deepEqual(nextHeaderState(hidden(500), 560), hidden(560))
})

test('focus and the top of the page always reveal the header', () => {
  assert.deepEqual(nextHeaderState(hidden(500), 510, true), visible(510))
  assert.deepEqual(nextHeaderState(hidden(500), 40), visible(40))
})

test('only keyboard focus inside the header pins the scroll chrome', () => {
  const keyboardLink = { matches: (selector: string) => selector === ':focus-visible' }
  const pointerLink = { matches: () => false }
  const header = { contains: (node: unknown) => node === keyboardLink || node === pointerLink }
  assert.equal(headerHasKeyboardFocus(header as unknown as Element, keyboardLink as unknown as Element), true)
  assert.equal(headerHasKeyboardFocus(header as unknown as Element, pointerLink as unknown as Element), false)
  assert.equal(headerHasKeyboardFocus(null, keyboardLink as unknown as Element), false)
  assert.equal(headerHasKeyboardFocus(header as unknown as Element, null), false)
})

test('hidden header reveals keyboard focus instead of lingering pointer focus', () => {
  const css = readFileSync(path.resolve('app', 'globals.css'), 'utf8')
  assert.match(
    css,
    /\.site-header\[data-hidden\]:has\(:focus-visible\)\s*\{[^}]*transform:\s*translateY\(0\);/s,
  )
  assert.doesNotMatch(css, /\.site-header\[data-hidden\]:focus-within/)
})

test('root opts into Next smooth-scroll route transition handling', () => {
  const layout = readFileSync(path.resolve('app', 'layout.tsx'), 'utf8')
  const tokens = readFileSync(path.resolve('..', '..', 'packages', 'ui', 'src', 'components.css'), 'utf8')
  // CSS smooth scrolling stays enabled, so <html> must carry the attribute
  // Next.js uses to disable it temporarily while resetting route scroll.
  assert.match(layout, /<html[^>]*data-scroll-behavior="smooth"/)
  assert.match(tokens, /html\s*\{[^}]*scroll-behavior:\s*smooth;/s)
})
