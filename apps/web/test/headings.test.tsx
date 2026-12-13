import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Markdown } from '../components/markdown'
import { framedPhotoScale, PhotoJournalGallery } from '../components/photo-gallery'
import { GALLERY_IMAGE_SIZES, galleryImageSrcSet } from '../components/gallery-media'
import { CollapsibleToc } from '../components/article-toc'
import { extractToc } from '../lib/toc'

function render(source: string) {
  return renderToStaticMarkup(<Markdown>{source}</Markdown>)
}

function headingIds(html: string) {
  return [...html.matchAll(/<h[23] id="([^"]*)"/g)].map((match) => match[1])
}

test('TOC and rendered headings share collision-proof IDs across directive fragments', () => {
  const source = [
    '## A', '', '## A-2', '', '## A', '', '## 🚀', '', '## !!!', '',
    ':::tip', '## A', ':::', '', '## A',
  ].join('\n')
  const expected = ['a', 'a-2', 'a-3', 'section', 'section-2', 'a-4', 'a-5']
  assert.deepEqual(extractToc(source).map((entry) => entry.id), expected)
  assert.deepEqual(headingIds(render(source)), expected)
  assert.equal(new Set(extractToc(source).map((entry) => entry.id)).size, expected.length)
})

test('TOC text and IDs use parsed inline content rather than raw Markdown punctuation', () => {
  const source = [
    '## [Docs](https://example.com)', '',
    '## AT&amp;T', '',
    '## <span>Inline</span>', '',
    '## C#', '',
    '## snake_case_name',
  ].join('\n')
  const toc = extractToc(source)
  assert.deepEqual(toc.map((entry) => entry.text), ['Docs', 'AT&T', 'Inline', 'C#', 'snake_case_name'])
  assert.deepEqual(toc.map((entry) => entry.id), ['docs', 'at-t', 'inline', 'c', 'snakecasename'])
  assert.deepEqual(headingIds(render(source)), toc.map((entry) => entry.id))
})

test('empty-gallery Markdown fallbacks join the same heading ID space', () => {
  const source = ['## A', '', ':::gallery 空相册', '## A', ':::'].join('\n')
  const toc = extractToc(source)
  assert.deepEqual(toc.map((entry) => entry.id), ['a', 'a-2'])
  assert.deepEqual(headingIds(render(source)), ['a', 'a-2'])
  assert.match(render(source), /nf-gallery--empty/)
})

test('TOC accepts legal indented and Setext headings but never headings inside code', () => {
  const source = [
    '   ## Indented', '',
    'Setext heading', '---', '',
    '```md',
    '## hidden one',
    '```not-a-close',
    '## still code',
    '```', '',
    '### Child',
  ].join('\n')
  const toc = extractToc(source)
  assert.deepEqual(toc, [
    { id: 'indented', text: 'Indented', level: 2 },
    { id: 'setext-heading', text: 'Setext heading', level: 2 },
    { id: 'child', text: 'Child', level: 3 },
  ])
  assert.deepEqual(headingIds(render(source)), toc.map((entry) => entry.id))
})

const galleryProps = {
  title: '旅行',
  fallback: '',
  items: [
    { src: '/media/a.webp', alt: '第一张', caption: '清晨' },
    { src: '/media/b.webp', alt: '第二张', caption: '傍晚' },
  ],
}

test('overly tall photos shrink uniformly without cropping wide photos', () => {
  assert.equal(framedPhotoScale(1), 1)
  assert.equal(framedPhotoScale(0.44), 1)
  assert.equal(framedPhotoScale(1.2), 1)
  assert.ok(Math.abs(framedPhotoScale(1.75) - 1.2 / 1.75) < 1e-12)
})

test('gallery media uses the same display derivatives in both modes', () => {
  assert.equal(
    galleryImageSrcSet('/media/ab/cd/photo.webp'),
    '/media/ab/cd/photo.gallery-960.webp 960w, /media/ab/cd/photo.gallery-1600.webp 1600w',
  )
  assert.equal(galleryImageSrcSet('/media/photo.png'), undefined)
  assert.equal(galleryImageSrcSet('https://example.com/photo.webp'), undefined)
  assert.equal(galleryImageSrcSet('/media/photo.gallery-960.webp'), undefined)
  assert.equal(GALLERY_IMAGE_SIZES, '(max-width: 640px) calc(100vw - 34px), 620px')
})

test('gallery SSR is deterministic and only the top card is keyboard-focusable', () => {
  const first = renderToStaticMarkup(<PhotoJournalGallery {...galleryProps} />)
  const second = renderToStaticMarkup(<PhotoJournalGallery {...galleryProps} />)
  assert.equal(first, second)
  assert.match(first, /aria-label="旅行：照片查看器"/)
  assert.match(first, /srcSet="\/media\/a.gallery-960.webp 960w, \/media\/a.gallery-1600.webp 1600w"/)
  assert.match(first, /sizes="\(max-width: 640px\) calc\(100vw - 34px\), 620px"/)
  assert.deepEqual(
    [...first.matchAll(/class="photo-zoom-trigger"[^>]*tabindex="(-?\d+)"/g)].map((match) => match[1]),
    ['0', '-1'],
  )
})

test('multiple gallery instances have unique View Transition names', () => {
  const html = renderToStaticMarkup(
    <div><PhotoJournalGallery {...galleryProps} /><PhotoJournalGallery {...galleryProps} /></div>,
  )
  const names = [...html.matchAll(/view-transition-name:([^;"]+)/g)].map((match) => match[1])
  assert.equal(names.length, 4)
  assert.equal(new Set(names).size, 4)
})

test('the Swiss collapsible TOC has an always-available desktop variant', () => {
  const html = renderToStaticMarkup(
    <CollapsibleToc entries={[{ id: 'chapter', text: 'Chapter', level: 2 }]} always />,
  )
  assert.match(html, /article-toc-mobile article-toc-mobile--always/)
  assert.match(html, /href="#chapter"/)
})
