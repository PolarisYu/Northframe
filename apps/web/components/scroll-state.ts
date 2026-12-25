export interface HeaderScrollState {
  hidden: boolean
  anchorY: number
}

export const HIDE_AFTER = 48
export const SHOW_AFTER = 24
export const TOP_REVEAL = 80

/**
 * Direction state for the auto-hiding header. Hysteresis keeps touch jitter
 * from flipping the header; keyboard focus inside the header always reveals it,
 * while pointer/touch focus left on a nav link must not pin it open.
 */
export function nextHeaderState(state: HeaderScrollState, y: number, focused = false): HeaderScrollState {
  if (focused || y < TOP_REVEAL) return { hidden: false, anchorY: y }

  if (!state.hidden) {
    // Re-anchor on upward movement so the hide threshold is measured from the
    // highest point reached, not from a stale position.
    if (y < state.anchorY) return { hidden: false, anchorY: y }
    if (y - state.anchorY > HIDE_AFTER) return { hidden: true, anchorY: y }
    return state
  }

  // Once hidden, continued downward travel moves the anchor; a deliberate
  // upward gesture brings the header back.
  if (y > state.anchorY) return { hidden: true, anchorY: y }
  if (state.anchorY - y > SHOW_AFTER) return { hidden: false, anchorY: y }
  return state
}

/**
 * Only browser-visible keyboard focus should pin the header open. Tapping a
 * header navigation link on phones can leave pointer focus inside the header
 * after client-side navigation; treating that as keyboard focus prevents the
 * header from hiding until focus is moved elsewhere.
 */
export function headerHasKeyboardFocus(header: Element | null, activeElement: Element | null): boolean {
  if (!header || !activeElement || !header.contains(activeElement)) return false
  try {
    return activeElement.matches(':focus-visible')
  } catch {
    return false
  }
}
