import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DEFAULT_DYNAMIC_BACKGROUND, DEFAULT_SITE_SETTINGS } from '@northframe/content/site'
import { DynamicBackgroundView as DynamicBackground } from '../components/dynamic-background'
import {
  DYNAMIC_BACKGROUND_BREAKPOINT,
  DYNAMIC_BACKGROUND_STORAGE_KEY,
  dynamicBackgroundAriaLabel,
  isDynamicBackgroundEligible,
  isDynamicBackgroundHomePath,
  resolveDynamicBackgroundPreference,
} from '../lib/dynamic-background'

test('dynamic background preference falls back to the site default until the visitor chooses', () => {
  assert.equal(DYNAMIC_BACKGROUND_STORAGE_KEY, 'nf-dynamic-bg')
  assert.equal(resolveDynamicBackgroundPreference(null, false), false)
  assert.equal(resolveDynamicBackgroundPreference(null, true), true)
  assert.equal(resolveDynamicBackgroundPreference('on', false), true)
  assert.equal(resolveDynamicBackgroundPreference('off', true), false)
  assert.equal(resolveDynamicBackgroundPreference('unexpected', true), true)
})

test('dynamic backgrounds are only eligible on wide desktop viewports', () => {
  assert.equal(DYNAMIC_BACKGROUND_BREAKPOINT, 1024)
  assert.equal(isDynamicBackgroundEligible(390), false)
  assert.equal(isDynamicBackgroundEligible(1023), false)
  assert.equal(isDynamicBackgroundEligible(1024), true)
  assert.equal(isDynamicBackgroundEligible(1440), true)
})

test('automatic dynamic backgrounds are limited to the home path', () => {
  assert.equal(isDynamicBackgroundHomePath('/'), true)
  assert.equal(isDynamicBackgroundHomePath('/archive/'), false)
  assert.equal(isDynamicBackgroundHomePath('/post/demo-metro-technical/'), false)
  assert.equal(isDynamicBackgroundHomePath('/search/'), false)
})

test('toggle aria label describes the current state and custom label', () => {
  assert.equal(dynamicBackgroundAriaLabel('PIXEL BG', false), 'PIXEL BG 动态背景：已关闭，点击开启')
  assert.equal(dynamicBackgroundAriaLabel('像素', true), '像素 动态背景：已开启，点击关闭')
})

test('the public toggle renders for the built-in preset and respects the enable switch', () => {
  const enabled = renderToStaticMarkup(<DynamicBackground settings={DEFAULT_DYNAMIC_BACKGROUND} />)
  assert.match(enabled, /class="nf-dynbg-toggle"/)
  assert.match(enabled, /data-variant="macintosh"/)
  assert.match(enabled, /aria-pressed="false"/)
  assert.match(enabled, /aria-label="PIXEL BG 动态背景：已关闭，点击开启"/)
  assert.match(enabled, /class="nf-dynbg-mac"/)
  assert.match(enabled, /class="mac-crt"/)
  assert.match(enabled, /class="mac-led"/)
  assert.doesNotMatch(enabled, /class="nf-dynbg"/)

  const custom = renderToStaticMarkup(
    <DynamicBackground
      settings={{
        ...DEFAULT_DYNAMIC_BACKGROUND,
        palette: 'mint',
        defaultOn: true,
        toggle: { variant: 'terminal', label: '像素背景' },
      }}
    />,
  )
  assert.match(custom, /data-variant="terminal"/)
  assert.match(custom, /像素背景/)
  assert.match(custom, /aria-label="像素背景 动态背景：已关闭，点击开启"/)
  assert.doesNotMatch(custom, /class="nf-dynbg-mac"/)

  const disabled = renderToStaticMarkup(
    <DynamicBackground settings={{ ...DEFAULT_SITE_SETTINGS.dynamicBackground, enabled: false }} />,
  )
  assert.equal(disabled, '')
})

test('the Macintosh toggle is a 44px icon-sized control with CRT power effects', () => {
  const css = readFileSync(path.resolve('app', 'dynamic-background.css'), 'utf8')
  assert.match(css, /\.nf-dynbg-toggle\[data-variant='macintosh'\]\s*\{[^}]*width:\s*44px[^}]*height:\s*44px/s)
  assert.match(css, /\.nf-dynbg-toggle\[data-variant='macintosh'\]\[data-lit='true'\] \.mac-crt/)
  assert.match(css, /@keyframes mac-boot/)
  assert.match(css, /@keyframes mac-shutdown/)
})

test('dynamic background styles pin the toggle and hide it below the desktop breakpoint', () => {
  const css = readFileSync(path.resolve('app', 'dynamic-background.css'), 'utf8')
  assert.match(css, /\.nf-dynbg-toggle\s*\{[^}]*position:\s*fixed/s)
  assert.match(css, /@media \(max-width: 1023px\)\s*\{[^}]*\.nf-dynbg-toggle[^}]*display:\s*none/s)
  assert.match(css, /html\[data-dynamic-bg='on'\] main/)
})

test('both themes use a content-weighted page-colour scrim for small type', () => {
  const css = readFileSync(path.resolve('app', 'dynamic-background.css'), 'utf8')
  assert.match(css, /\.nf-dynbg::after\s*\{[^}]*radial-gradient\([^}]*ellipse 86% 78% at 50% 42%/s)
  assert.match(css, /\.nf-dynbg::after\s*\{[^}]*color-mix\(in srgb, var\(--page\) 46%, transparent\)/s)
  assert.match(css, /\.nf-dynbg::after\s*\{[^}]*color-mix\(in srgb, var\(--page\) 72%, transparent\)/s)
  assert.match(css, /:root\[data-theme='dark'\] \.nf-dynbg::after\s*\{[^}]*radial-gradient\([^}]*ellipse 86% 78% at 50% 42%/s)
  assert.match(css, /:root\[data-theme='dark'\] \.nf-dynbg::after\s*\{[^}]*color-mix\(in srgb, var\(--page\) 32%, transparent\)/s)
  assert.match(css, /:root\[data-theme='dark'\] \.nf-dynbg::after\s*\{[^}]*color-mix\(in srgb, var\(--page\) 50%, transparent\)/s)
  // The radial wash reaches zero by 84% of the ellipse so corners and edges
  // stay livelier than the reading centre in both themes.
  assert.match(css, /color-mix\(in srgb, var\(--page\) 0%, transparent\) 84%/s)
})
