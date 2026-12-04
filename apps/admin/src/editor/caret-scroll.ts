export interface RectLike {
  top: number
  bottom: number
}

export interface VisibleBounds extends RectLike {
  height: number
}

/**
 * Returns the vertical scroll delta needed to bring a caret/block rect into the
 * safe visible area. Positive scrolls the document down (content moves up).
 */
export function caretScrollDelta(rect: RectLike, bounds: VisibleBounds, margin = 12) {
  const topLimit = bounds.top + margin
  const bottomLimit = bounds.bottom - margin

  if (rect.bottom - rect.top > bounds.height - margin * 2) {
    return rect.top - topLimit
  }
  if (rect.bottom > bottomLimit) return rect.bottom - bottomLimit
  if (rect.top < topLimit) return rect.top - topLimit
  return 0
}
