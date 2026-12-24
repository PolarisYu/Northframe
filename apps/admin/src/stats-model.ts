import type { AdminOverview, AdminStats } from './auth'

export type ChartTone = 'accent' | 'success' | 'warning' | 'danger' | 'muted' | 'teal' | 'violet'

export interface ChartSegment {
  label: string
  value: number
  tone: ChartTone
}

export interface ReadingSummary {
  totalViews: number
  publicArticleCount: number
  averageViews: number
  trackedArticles: number
  categoryCount: number
  topArticle: AdminStats['articles'][number] | null
}

export interface CategoryChart {
  visible: AdminStats['categories']
  hiddenCount: number
  hiddenArticles: number
  maxArticles: number
}

export function formatCount(value: number) {
  if (!Number.isFinite(value)) return '0'
  return Math.max(0, Math.round(value)).toLocaleString('zh-CN')
}

export function formatAverage(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '0'
  if (value >= 100) return formatCount(value)
  return value.toLocaleString('zh-CN', { maximumFractionDigits: 1 })
}

export function buildReadingSummary(stats: AdminStats): ReadingSummary {
  const sorted = [...stats.articles].sort((left, right) => (
    right.views - left.views || left.slug.localeCompare(right.slug)
  ))
  const averageViews = stats.publicArticleCount > 0
    ? stats.totalViews / stats.publicArticleCount
    : 0
  return {
    totalViews: stats.totalViews,
    publicArticleCount: stats.publicArticleCount,
    averageViews,
    trackedArticles: stats.articles.filter((article) => article.views > 0).length,
    categoryCount: stats.categories.length,
    topArticle: sorted[0] ?? null,
  }
}

export function buildTopArticles(articles: AdminStats['articles'], limit = 8) {
  const ranked = articles
    .filter((article) => article.views > 0)
    .sort((left, right) => (
      right.views - left.views || left.slug.localeCompare(right.slug)
    ))
  const visible = ranked.slice(0, Math.max(0, limit))
  const maxViews = visible[0]?.views ?? 0
  return { visible, maxViews, hiddenCount: Math.max(0, ranked.length - visible.length) }
}

export function buildCategoryChart(categories: AdminStats['categories'], limit = 8): CategoryChart {
  const sorted = [...categories].sort((left, right) => (
    right.articles - left.articles
    || right.views - left.views
    || left.name.localeCompare(right.name)
  ))
  const visible = sorted.slice(0, Math.max(0, limit))
  const hidden = sorted.slice(visible.length)
  return {
    visible,
    hiddenCount: hidden.length,
    hiddenArticles: hidden.reduce((sum, category) => sum + category.articles, 0),
    maxArticles: visible[0]?.articles ?? 0,
  }
}

export function barPercent(value: number, max: number) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || value <= 0 || max <= 0) return 0
  return Math.min(100, Math.max(0, (value / max) * 100))
}

export function buildContentSegments(overview: AdminOverview | null): ChartSegment[] {
  if (!overview) return []
  return [
    { label: '公开文章', value: overview.counts.publicArticles, tone: 'accent' },
    { label: '未列出文章', value: overview.counts.unlistedArticles, tone: 'muted' },
    { label: '服务器草稿', value: overview.counts.drafts, tone: 'warning' },
  ]
}

export function buildCommentSegments(overview: AdminOverview | null): ChartSegment[] {
  if (!overview) return []
  return [
    { label: '已通过', value: overview.comments.approved, tone: 'success' },
    { label: '待审核', value: overview.comments.pending, tone: 'warning' },
    { label: '已拒绝', value: overview.comments.rejected, tone: 'danger' },
  ]
}

/** Top tags by linked article count, with all remaining tags folded into one slice. */
export function buildTagSegments(tags: AdminStats['tags'], limit = 5): ChartSegment[] {
  const sorted = tags
    .filter((tag) => tag.articles > 0)
    .sort((left, right) => (
      right.articles - left.articles
      || right.views - left.views
      || left.name.localeCompare(right.name)
    ))
  const top = sorted.slice(0, Math.max(0, limit))
  const rest = sorted.slice(top.length)
  const tones: ChartTone[] = ['accent', 'teal', 'warning', 'danger', 'violet']
  const segments: ChartSegment[] = top.map((tag, index) => ({
    label: `#${tag.name}`,
    value: tag.articles,
    tone: tones[index] ?? 'muted',
  }))
  if (rest.length > 0) {
    segments.push({
      label: '其他标签',
      value: rest.reduce((sum, tag) => sum + tag.articles, 0),
      tone: 'muted',
    })
  }
  return segments
}

export function segmentsTotal(segments: readonly ChartSegment[]) {
  return segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0)
}
