import type { MediaLibraryDetail, MediaLibraryItem } from './auth'

export type MediaSort = 'recent' | 'size' | 'name'

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function mediaFileName(url: string): string {
  const raw = url.split('/').pop() ?? url
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

function escapeMarkdownAlt(value: string): string {
  return value.replace(/[[\]]/g, '\\$&').replace(/\r?\n/g, ' ')
}

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export function mediaAlt(item: MediaLibraryItem, detail?: MediaLibraryDetail | null): string {
  return detail?.alt?.trim() || item.alt?.trim() || mediaFileName(item.url)
}

export function mediaMarkdown(item: MediaLibraryItem, detail?: MediaLibraryDetail | null): string {
  return `![${escapeMarkdownAlt(mediaAlt(item, detail))}](${item.url})`
}

export function mediaHtml(item: MediaLibraryItem, detail?: MediaLibraryDetail | null): string {
  const dimensions = detail?.width && detail.height
    ? ` width="${detail.width}" height="${detail.height}"`
    : ''
  return `<img src="${escapeHtmlAttribute(item.url)}" alt="${escapeHtmlAttribute(mediaAlt(item, detail))}"${dimensions}>`
}

export function filterMediaItems(
  items: MediaLibraryItem[],
  query: string,
  orphanOnly: boolean,
  orphans: Set<string>,
): MediaLibraryItem[] {
  const needle = query.trim().toLowerCase()
  return items.filter((item) => {
    if (orphanOnly && !orphans.has(item.url)) return false
    if (!needle) return true
    return item.url.toLowerCase().includes(needle)
      || mediaFileName(item.url).toLowerCase().includes(needle)
      || item.alt.toLowerCase().includes(needle)
      || item.caption.toLowerCase().includes(needle)
  })
}

export function sortMediaItems(items: MediaLibraryItem[], sort: MediaSort): MediaLibraryItem[] {
  const sorted = [...items]
  if (sort === 'size') return sorted.sort((a, b) => b.bytes - a.bytes)
  if (sort === 'name') {
    return sorted.sort((a, b) => mediaFileName(a.url).localeCompare(mediaFileName(b.url), 'zh-CN'))
  }
  return sorted.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
}
