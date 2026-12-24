import assert from 'node:assert/strict'
import test from 'node:test'
import {
  barPercent,
  buildCategoryChart,
  buildCommentSegments,
  buildContentSegments,
  buildReadingSummary,
  buildTagSegments,
  buildTopArticles,
  formatAverage,
  formatCount,
  segmentsTotal,
} from './stats-model.ts'

const stats = {
  totalViews: 120,
  publicArticleCount: 4,
  categories: [
    { name: 'Tech', articles: 2, views: 100 },
    { name: 'Life', articles: 1, views: 20 },
    { name: 'Photo', articles: 1, views: 0 },
  ],
  articles: [
    { slug: 'c', title: 'C', category: 'Tech', publishedAt: '2026-01-03', views: 10, updatedAt: null },
    { slug: 'a', title: 'A', category: 'Tech', publishedAt: '2026-01-01', views: 80, updatedAt: '2026-01-05' },
    { slug: 'b', title: 'B', category: 'Life', publishedAt: '2026-01-02', views: 30, updatedAt: null },
    { slug: 'd', title: 'D', category: 'Photo', publishedAt: '2026-01-04', views: 0, updatedAt: null },
  ],
}

test('reading summary derives average, tracked count and top article', () => {
  const summary = buildReadingSummary(stats)
  assert.equal(summary.averageViews, 30)
  assert.equal(summary.trackedArticles, 3)
  assert.equal(summary.categoryCount, 3)
  assert.equal(summary.topArticle?.slug, 'a')
  assert.equal(formatCount(12345), '12,345')
  assert.equal(formatAverage(12.345), '12.3')
  assert.equal(formatAverage(150.4), '150')
  assert.equal(formatAverage(Number.NaN), '0')
})

test('top articles and category charts sort, limit and hide overflow cleanly', () => {
  const top = buildTopArticles(stats.articles, 2)
  assert.deepEqual(top.visible.map((article) => article.slug), ['a', 'b'])
  assert.equal(top.maxViews, 80)
  assert.equal(top.hiddenCount, 1)
  assert.equal(buildTopArticles(stats.articles, 8).visible.length, 3)
  assert.equal(barPercent(20, 80), 25)
  assert.equal(barPercent(0, 0), 0)
  assert.equal(barPercent(10, 5), 100)

  const categories = buildCategoryChart(stats.categories, 2)
  assert.deepEqual(categories.visible.map((category) => category.name), ['Tech', 'Life'])
  assert.equal(categories.maxArticles, 2)
  assert.equal(categories.hiddenCount, 1)
  assert.equal(categories.hiddenArticles, 1)
})

test('site composition and comment donut segments handle missing overview', () => {
  assert.deepEqual(buildContentSegments(null), [])
  assert.deepEqual(buildCommentSegments(null), [])
  const overview = {
    counts: { publicArticles: 5, unlistedArticles: 2, drafts: 1 },
    comments: { pending: 1, approved: 4, rejected: 2, total: 7 },
  }
  const content = buildContentSegments(overview)
  const comments = buildCommentSegments(overview)
  assert.equal(segmentsTotal(content), 8)
  assert.equal(segmentsTotal(comments), 7)
  assert.equal(content[0].tone, 'accent')
  assert.equal(comments[0].tone, 'success')
})

test('tag share keeps the top five tags and folds the rest into 其他标签', () => {
  const tags = [
    { name: 'E', articles: 2, views: 30 },
    { name: 'A', articles: 5, views: 50 },
    { name: 'C', articles: 3, views: 80 },
    { name: 'G', articles: 1, views: 10 },
    { name: 'B', articles: 3, views: 20 },
    { name: 'F', articles: 1, views: 99 },
    { name: 'D', articles: 2, views: 40 },
    { name: 'Zero', articles: 0, views: 99 },
  ]
  const segments = buildTagSegments(tags, 5)
  assert.deepEqual(segments.map((segment) => segment.label), ['#A', '#C', '#B', '#D', '#E', '其他标签'])
  assert.deepEqual(segments.map((segment) => segment.value), [5, 3, 3, 2, 2, 2])
  assert.deepEqual(segments.map((segment) => segment.tone), ['accent', 'teal', 'warning', 'danger', 'violet', 'muted'])
  assert.deepEqual(buildTagSegments([], 5), [])
  assert.deepEqual(buildTagSegments([{ name: 'Zero', articles: 0, views: 1 }], 5), [])
})
