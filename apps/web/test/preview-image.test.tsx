import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PublicPost } from '@northframe/content'
import { firstBodyImage, previewImage } from '../lib/preview-image'
import { PostCard } from '../components/post-card'
import { FeaturedVisual } from '../components/featured-visual'

test('front matter cover wins over the first body image', () => {
  const image = previewImage({
    metadata: { cover: '/media/aa/bb/cover.webp', title: '标题' },
    content: '![正文图](/media/aa/bb/first.webp)',
  })
  assert.deepEqual(image, { src: '/media/aa/bb/cover.webp', alt: '标题' })
})

test('falls back to the first body image and keeps its caption as alt', () => {
  const image = previewImage({
    metadata: { title: '标题' },
    content: ['简介文字', '', '![海边的帆船](/media/aa/bb/photo.webp)', '', '![](/media/cc/dd/second.webp)'].join('\n'),
  })
  assert.deepEqual(image, { src: '/media/aa/bb/photo.webp', alt: '海边的帆船' })
})

test('gallery directive photos are eligible preview images', () => {
  const image = previewImage({
    metadata: { title: '标题' },
    content: [':::gallery 旅行', '![](/media/aa/bb/trip.webp)', ':::'].join('\n'),
  })
  assert.deepEqual(image, { src: '/media/aa/bb/trip.webp', alt: '标题' })
})

test('images inside fenced code are ignored', () => {
  const content = ['```md', '![](/media/aa/bb/in-code.webp)', '```', '', '![](/media/aa/bb/real.webp)'].join('\n')
  assert.deepEqual(firstBodyImage(content), { src: '/media/aa/bb/real.webp', alt: '' })
})

test('raw HTML images from migrated posts are supported', () => {
  const content = '<div align="center"><img src="/media/vanblog/photo.webp" width="2356" height="1413" alt="截图"></div>'
  assert.deepEqual(firstBodyImage(content), { src: '/media/vanblog/photo.webp', alt: '截图' })
})

test('small inline icons are skipped in favour of the next real photo', () => {
  const content = [
    '<img src="/media/vanblog/favicon.jpg" width="300" height="300" alt="图标" />',
    '<img src="/media/vanblog/photo.webp" width="2356" height="1413" alt="照片" />',
  ].join('\n')
  assert.deepEqual(firstBodyImage(content), { src: '/media/vanblog/photo.webp', alt: '照片' })
})

test('unsafe, remote or legacy off-site body images are skipped', () => {
  const content = [
    '![x](javascript:alert(1))',
    '![y](http://example.com/a.png)',
    '![z](https://old-blog.example/图片.png)',
    '![ok](/media/aa/bb/ok.webp)',
  ].join('\n')
  assert.deepEqual(firstBodyImage(content), { src: '/media/aa/bb/ok.webp', alt: 'ok' })
})

test('an https cover is accepted and posts without images have no preview', () => {
  assert.deepEqual(
    previewImage({ metadata: { cover: 'https://example.com/a.webp', title: 'T' }, content: '' }),
    { src: 'https://example.com/a.webp', alt: 'T' },
  )
  assert.equal(previewImage({ metadata: { title: 'T' }, content: '只有文字。' }), null)
})

function post(overrides: Partial<PublicPost['metadata']> = {}, content = ''): PublicPost {
  return {
    metadata: {
      title: '文章标题',
      slug: 'sample',
      summary: '摘要',
      publishedAt: '2026-01-01T00:00:00.000Z',
      category: '生活',
      tags: [],
      top: 0,
      template: 'metro-technical',
      visibility: 'public',
      ...overrides,
    },
    content,
    excerpt: '摘要',
  }
}

test('the featured visual shows the cover, and the original graphic without one', () => {
  const withCover = renderToStaticMarkup(<FeaturedVisual image={{ src: '/media/aa/bb/hero.webp', alt: '封面' }} />)
  assert.match(withCover, /featured-visual has-cover/)
  assert.match(withCover, /src="\/media\/aa\/bb\/hero.webp"/)
  assert.match(withCover, /srcSet="\/media\/aa\/bb\/hero\.gallery-960\.webp 960w/)
  assert.match(withCover, /class="visual-index">01</)
  assert.doesNotMatch(withCover, /visual-label/)

  const withoutCover = renderToStaticMarkup(<FeaturedVisual image={null} />)
  assert.match(withoutCover, /class="featured-visual"/)
  assert.doesNotMatch(withoutCover, /has-cover/)
  assert.doesNotMatch(withoutCover, /<img/)
  assert.match(withoutCover, /class="visual-number">01</)
  assert.match(withoutCover, /NORTHFRAME \/ CONTENT FIRST/)
})

test('the preview card renders the image only when one exists', () => {
  const withImage = renderToStaticMarkup(<PostCard post={post({}, '![](/media/aa/bb/card.webp)')} index={0} />)
  assert.match(withImage, /class="post-card-visual"/)
  assert.match(withImage, /src="\/media\/aa\/bb\/card.webp"/)
  assert.match(withImage, /srcSet="\/media\/aa\/bb\/card\.gallery-960\.webp 960w/)

  const withoutImage = renderToStaticMarkup(<PostCard post={post()} index={0} />)
  assert.doesNotMatch(withoutImage, /post-card-visual/)
})
