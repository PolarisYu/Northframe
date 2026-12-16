/** Map a scroll offset between two independently scrollable panes by ratio. */
export function syncedScrollTop(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
  targetScrollHeight: number,
  targetClientHeight: number,
) {
  const sourceRange = Math.max(0, scrollHeight - clientHeight)
  const targetRange = Math.max(0, targetScrollHeight - targetClientHeight)
  if (sourceRange <= 0 || targetRange <= 0) return 0
  const ratio = Math.min(1, Math.max(0, scrollTop / sourceRange))
  return Math.round(ratio * targetRange)
}
