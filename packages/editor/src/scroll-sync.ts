export interface PreviewAnchor {
  id: string
  startLine: number
  endLine: number
  /** Content-relative top of the rendered block in the preview scroll container. */
  top: number
  /** Rendered block height. */
  height: number
}

export interface SourceScrollMetrics {
  lineHeight: number
  lineCount: number
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value))
}

function sortedAnchors(anchors: PreviewAnchor[]) {
  return [...anchors].sort((left, right) => left.startLine - right.startLine)
}

/**
 * Convert a source textarea scroll offset (unwrapped lines with fixed line
 * height) into a fractional 1-based source line.
 */
export function sourceScrollToLine(scrollTop: number, metrics: SourceScrollMetrics) {
  const line = 1 + Math.max(0, scrollTop) / Math.max(1, metrics.lineHeight)
  return clamp(line, 1, Math.max(1, metrics.lineCount))
}

export function lineToSourceScrollTop(line: number, metrics: SourceScrollMetrics, maxScroll = Number.POSITIVE_INFINITY) {
  const top = (clamp(line, 1, Math.max(1, metrics.lineCount)) - 1) * Math.max(1, metrics.lineHeight)
  return clamp(top, 0, Math.max(0, maxScroll))
}

/**
 * Map a source scroll offset to the preview scroll offset using rendered block
 * anchors. The first anchor establishes the baseline so the preview starts at
 * its own top (template chrome such as an article header remains visible at
 * source line 1 and scrolls away naturally).
 */
export function sourceScrollToPreviewTop(
  scrollTop: number,
  source: SourceScrollMetrics,
  anchorsInput: PreviewAnchor[],
  previewMaxScroll: number,
) {
  if (previewMaxScroll <= 0) return 0
  const anchors = sortedAnchors(anchorsInput).filter((anchor) => anchor.height > 0)
  if (anchors.length === 0) return 0
  const line = sourceScrollToLine(scrollTop, source)
  const base = anchors[0]!.top
  const first = anchors[0]!
  if (line <= first.startLine) return 0

  for (let index = 0; index < anchors.length; index += 1) {
    const anchor = anchors[index]!
    const next = anchors[index + 1]
    const spanEnd = next ? next.startLine : Math.max(anchor.startLine + 1, source.lineCount + 1)
    if (line >= anchor.startLine && line < spanEnd) {
      const ratio = (line - anchor.startLine) / Math.max(1, spanEnd - anchor.startLine)
      const target = (anchor.top - base) + ratio * anchor.height
      return clamp(target, 0, previewMaxScroll)
    }
  }

  // Past the last anchor: approach its bottom and clamp to the real max scroll.
  const last = anchors[anchors.length - 1]!
  const lastSpanEnd = Math.max(last.startLine + 1, source.lineCount + 1)
  const ratio = clamp((line - last.startLine) / Math.max(1, lastSpanEnd - last.startLine), 0, 1)
  return clamp((last.top - base) + ratio * last.height, 0, previewMaxScroll)
}

/**
 * Inverse mapping: a preview scroll offset maps to the corresponding source
 * scroll offset, so dragging the preview scrollbar also moves the source pane.
 */
export function previewScrollToSourceTop(
  previewScrollTop: number,
  source: SourceScrollMetrics,
  anchorsInput: PreviewAnchor[],
  previewMaxScroll: number,
  sourceMaxScroll = Number.POSITIVE_INFINITY,
) {
  const anchors = sortedAnchors(anchorsInput).filter((anchor) => anchor.height > 0)
  if (anchors.length === 0) return 0
  const base = anchors[0]!.top
  if (previewScrollTop <= base) {
    return lineToSourceScrollTop(1, source, sourceMaxScroll)
  }
  const y = previewScrollTop
  for (let index = 0; index < anchors.length; index += 1) {
    const anchor = anchors[index]!
    const next = anchors[index + 1]
    const bottom = anchor.top + anchor.height
    if (y >= anchor.top && y <= bottom) {
      const spanEnd = next ? next.startLine : Math.max(anchor.startLine + 1, source.lineCount + 1)
      const ratio = clamp((y - anchor.top) / Math.max(1, anchor.height), 0, 1)
      const line = anchor.startLine + ratio * Math.max(1, spanEnd - anchor.startLine)
      return lineToSourceScrollTop(line, source, sourceMaxScroll)
    }
    if (next && y > bottom && y < next.top) {
      // Gap between blocks (rendered margins): hold at the next block's first line.
      return lineToSourceScrollTop(next.startLine, source, sourceMaxScroll)
    }
  }
  const last = anchors[anchors.length - 1]!
  const lastBottom = last.top + last.height
  const remaining = Math.max(0, previewMaxScroll - lastBottom)
  if (remaining <= 0 || previewScrollTop <= lastBottom) {
    return lineToSourceScrollTop(Math.min(source.lineCount, last.startLine), source, sourceMaxScroll)
  }
  const ratio = clamp((y - lastBottom) / remaining, 0, 1)
  const line = last.startLine + ratio * Math.max(1, source.lineCount - last.startLine)
  return lineToSourceScrollTop(line, source, sourceMaxScroll)
}
