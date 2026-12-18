import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PublicMetadata } from '@northframe/content'
import { EditorialSerif, MetroTechnical, PhotoJournal, ProjectLog, SwissResearch } from '../components/article-templates'

function metadata(overrides: Partial<PublicMetadata> = {}): PublicMetadata {
  return {
    title: '带封面的文章',
    slug: 'cover-story',
    summary: '这是一段用于测试封面标题区的导语。',
    publishedAt: '2026-01-02T03:04:05.000Z',
    category: '测试',
    tags: [],
    top: 0,
    template: 'metro-technical',
    visibility: 'public',
    ...overrides,
  }
}

test('covers render as a title background with centre-relative crop variables', () => {
  const html = renderToStaticMarkup(
    <MetroTechnical
      metadata={metadata({
        cover: '/media/aa/bb/cover.webp',
        coverPosition: { x: 12, y: -8 },
      })}
      content={'## Section\n\nBody'}
    />,
  )
  assert.match(html, /class="photo-header has-cover"/)
  assert.match(html, /--cover-x:12%/)
  assert.match(html, /--cover-y:-8%/)
  assert.match(html, /class="article-cover-bg" aria-hidden="true"/)
  assert.match(html, /src="\/media\/aa\/bb\/cover.webp"/)
  assert.match(html, /srcSet="\/media\/aa\/bb\/cover\.gallery-960\.webp 960w/)
  assert.match(html, /fetchPriority="high"|fetchpriority="high"/)
  assert.match(html, /class="article-cover-scrim" aria-hidden="true"/)
  assert.match(html, /class="article-header-inner"/)
})

test('articles without a cover keep the original title header without a backdrop', () => {
  const html = renderToStaticMarkup(
    <PhotoJournal metadata={metadata({ template: 'photo-journal' })} content="Body" />,
  )
  assert.match(html, /class="photo-header"/)
  assert.doesNotMatch(html, /has-cover/)
  assert.doesNotMatch(html, /article-cover-bg/)
  assert.doesNotMatch(html, /photo-cover/)
})

test('all article templates use the cover title backdrop and no separate photo hero remains', () => {
  const withCover = metadata({
    template: 'photo-journal',
    cover: '/media/aa/bb/cover.webp',
    coverPosition: { x: -20, y: 30 },
  })
  const photo = renderToStaticMarkup(<PhotoJournal metadata={withCover} content="Body" />)
  assert.match(photo, /class="photo-header has-cover"/)
  assert.match(photo, /--cover-x:-20%/)
  assert.match(photo, /--cover-y:30%/)
  assert.doesNotMatch(photo, /class="photo-cover"/)

  const editorial = renderToStaticMarkup(<EditorialSerif metadata={withCover} content="Body" />)
  assert.match(editorial, /class="article-header has-cover"/)
  assert.match(editorial, /class="article-cover-bg"/)
  assert.match(editorial, /class="article-header-inner"/)
})

test('the mobile chapter disclosure sits outside the cover-backed title header', () => {
  const withCover = metadata({ cover: '/media/aa/bb/cover.webp' })
  for (const Template of [MetroTechnical, SwissResearch, ProjectLog]) {
    const html = renderToStaticMarkup(<Template metadata={withCover} content={'## Section\n\nBody'} />)
    const header = /<header class="photo-header has-cover"[\s\S]*?<\/header>/.exec(html)?.[0] ?? ''
    assert.ok(header)
    assert.match(header, /class="article-cover-bg"/)
    assert.doesNotMatch(header, /article-toc-mobile/)
    assert.match(html, /<\/header><details class="article-toc-mobile">/)
    assert.match(html, /class="article-toc"/)
  }
})

test('the mobile chapter disclosure reserves vertical space before article content', () => {
  const css = readFileSync(path.resolve('app', 'globals.css'), 'utf8')
  const rule = /\.article-toc-mobile\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
  assert.match(rule, /margin-bottom:\s*var\(--space-6\)/)
})
