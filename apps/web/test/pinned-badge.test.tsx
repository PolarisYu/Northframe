import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PublicPost } from '@northframe/content'
import { PinnedBadge } from '../components/pinned-badge'
import { PostCard } from '../components/post-card'

function post(top: number): PublicPost {
  return {
    metadata: {
      title: '置顶文章',
      slug: 'pinned-post',
      summary: '摘要',
      publishedAt: '2026-01-01T00:00:00.000Z',
      category: '测试',
      tags: [],
      top,
      template: 'metro-technical',
      visibility: 'public',
    },
    content: '',
    excerpt: '摘要',
  }
}

test('pinned badge renders an accessible triangle ribbon with a pushpin icon', () => {
  const html = renderToStaticMarkup(<PinnedBadge />)
  assert.match(html, /class="pinned-badge"/)
  assert.match(html, /role="img"/)
  assert.match(html, /aria-label="置顶文章"/)
  assert.match(html, /<svg/)
  assert.match(html, /<path/)
})

test('post cards only show the pinned badge when top is greater than zero', () => {
  const normal = renderToStaticMarkup(<PostCard post={post(0)} index={0} />)
  assert.doesNotMatch(normal, /pinned-badge/)
  assert.doesNotMatch(normal, /is-pinned/)

  const pinned = renderToStaticMarkup(<PostCard post={post(2)} index={0} />)
  assert.match(pinned, /class="post-card is-pinned"/)
  assert.match(pinned, /class="pinned-badge"/)
  assert.match(pinned, /aria-label="置顶文章"/)
  assert.match(pinned, /href="\/post\/pinned-post"/)
})
