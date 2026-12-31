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

export interface SourceLineMetric {
  top: number
  height: number
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value))
}

/**
 * Map a wrapped source textarea scroll offset to a fractional source line using
 * measured visual line boxes from a hidden mirror (soft-wrapped lines can be
 * taller than one line height).
 */
export function sourceScrollToLineFromLayout(scrollTop: number, lines: SourceLineMetric[]) {
  if (lines.length === 0) return 1
  if (scrollTop <= (lines[0]?.top ?? 0)) return 1
  let low = 0
  let high = lines.length - 1
  let index = 0
  while (low <= high) {
    const middle = (low + high) >> 1
    if ((lines[middle]?.top ?? 0) <= scrollTop) {
      index = middle
      low = middle + 1
    } else {
      high = middle - 1
    }
  }
  const line = lines[index]!
  const progress = clamp((scrollTop - line.top) / Math.max(1, line.height), 0, 1)
  return clamp(index + 1 + progress, 1, lines.length)
}

export function lineToSourceScrollFromLayout(
  line: number,
  lines: SourceLineMetric[],
  maxScroll = Number.POSITIVE_INFINITY,
) {
  if (lines.length === 0) return 0
  const clamped = clamp(line, 1, lines.length)
  const index = Math.min(lines.length - 1, Math.max(0, Math.floor(clamped) - 1))
  const progress = clamped - Math.floor(clamped)
  const metric = lines[index]!
  return clamp(metric.top + progress * metric.height, 0, Math.max(0, maxScroll))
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
 * anchors. Anchors carry content-relative tops (including any template chrome
 * before the first block), so blocks align with the preview viewport top in both
 * directions. Source line 1 maps to preview scroll 0 so the template header is
 * visible at the very top and scrolls away naturally.
 */
export function lineToPreviewTop(
  line: number,
  lineCount: number,
  anchorsInput: PreviewAnchor[],
  previewMaxScroll: number,
) {
  if (previewMaxScroll <= 0) return 0
  const anchors = sortedAnchors(anchorsInput).filter((anchor) => anchor.height > 0)
  if (anchors.length === 0) return 0
  const normalizedLine = clamp(line, 1, Math.max(1, lineCount))
  const first = anchors[0]!
  if (normalizedLine <= first.startLine) return 0

  for (let index = 0; index < anchors.length; index += 1) {
    const anchor = anchors[index]!
    const next = anchors[index + 1]
    const spanEnd = next ? next.startLine : Math.max(anchor.startLine + 1, lineCount + 1)
    if (normalizedLine >= anchor.startLine && normalizedLine < spanEnd) {
      const ratio = (normalizedLine - anchor.startLine) / Math.max(1, spanEnd - anchor.startLine)
      const target = anchor.top + ratio * anchor.height
      return clamp(target, 0, previewMaxScroll)
    }
  }

  // Past the last anchor: approach its bottom and clamp to the real max scroll.
  const last = anchors[anchors.length - 1]!
  const lastSpanEnd = Math.max(last.startLine + 1, lineCount + 1)
  const ratio = clamp((normalizedLine - last.startLine) / Math.max(1, lastSpanEnd - last.startLine), 0, 1)
  return clamp(last.top + ratio * last.height, 0, previewMaxScroll)
}

export function previewScrollToSourceLine(
  previewScrollTop: number,
  lineCount: number,
  anchorsInput: PreviewAnchor[],
  previewMaxScroll: number,
) {
  const anchors = sortedAnchors(anchorsInput).filter((anchor) => anchor.height > 0)
  if (anchors.length === 0) return 1
  const base = anchors[0]!.top
  if (previewScrollTop <= base) return 1
  const y = previewScrollTop
  for (let index = 0; index < anchors.length; index += 1) {
    const anchor = anchors[index]!
    const next = anchors[index + 1]
    const bottom = anchor.top + anchor.height
    if (y >= anchor.top && y <= bottom) {
      const spanEnd = next ? next.startLine : Math.max(anchor.startLine + 1, lineCount + 1)
      const ratio = clamp((y - anchor.top) / Math.max(1, anchor.height), 0, 1)
      return clamp(anchor.startLine + ratio * Math.max(1, spanEnd - anchor.startLine), 1, Math.max(1, lineCount))
    }
    if (next && y > bottom && y < next.top) {
      return clamp(next.startLine, 1, Math.max(1, lineCount))
    }
  }
  const last = anchors[anchors.length - 1]!
  const lastBottom = last.top + last.height
  const remaining = Math.max(0, previewMaxScroll - lastBottom)
  if (remaining <= 0 || previewScrollTop <= lastBottom) {
    return clamp(Math.min(lineCount, last.startLine), 1, Math.max(1, lineCount))
  }
  const ratio = clamp((y - lastBottom) / remaining, 0, 1)
  const line = last.startLine + ratio * Math.max(1, lineCount - last.startLine)
  return clamp(line, 1, Math.max(1, lineCount))
}

/**
 * Map a source scroll offset to the preview scroll offset using rendered block
 * anchors. Anchors carry content-relative tops (including any template chrome
 * before the first block), so blocks align with the preview viewport top in both
 * directions. Source line 1 maps to preview scroll 0 so the template header is
 * visible at the very top and scrolls away naturally.
 */
export function sourceScrollToPreviewTop(
  scrollTop: number,
  source: SourceScrollMetrics,
  anchorsInput: PreviewAnchor[],
  previewMaxScroll: number,
) {
  const line = sourceScrollToLine(scrollTop, source)
  return lineToPreviewTop(line, source.lineCount, anchorsInput, previewMaxScroll)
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
  const line = previewScrollToSourceLine(previewScrollTop, source.lineCount, anchorsInput, previewMaxScroll)
  return lineToSourceScrollTop(line, source, sourceMaxScroll)
}
