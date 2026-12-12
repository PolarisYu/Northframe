'use client'

import { useEffect, useState } from 'react'

const TOP_BUTTON_THRESHOLD = 480

/** Auto-hides the sticky header on downward scroll and offers a back-to-top button. */
export function ScrollChrome() {
  const [showTop, setShowTop] = useState(false)

  useEffect(() => {
    const header = document.querySelector<HTMLElement>('.site-header')
    const root = document.documentElement
    let anchorY = window.scrollY
    let headerHidden = false
    let frame = 0

    const syncHeaderHeight = () => {
      if (!header) return
      root.style.setProperty('--header-height', `${Math.round(header.getBoundingClientRect().height)}px`)
    }

    const setHeaderHidden = (hidden: boolean) => {
      if (headerHidden === hidden) return
      headerHidden = hidden
      header?.toggleAttribute('data-hidden', hidden)
    }

    const onFocusIn = () => {
      if (!header?.contains(document.activeElement)) return
      anchorY = window.scrollY
      setHeaderHidden(false)
    }

    const update = () => {
      frame = 0
      const y = window.scrollY

      if (header?.contains(document.activeElement)) {
        anchorY = y
        setHeaderHidden(false)
      } else if (y < 80) {
        anchorY = y
        setHeaderHidden(false)
      } else if (!headerHidden) {
        // Re-anchor on upward movement so the hide threshold is measured
        // from the highest point reached, not from a stale position.
        if (y < anchorY) anchorY = y
        else if (y - anchorY > 48) {
          setHeaderHidden(true)
          anchorY = y
        }
      } else {
        // Once hidden, any continued downward travel moves the anchor; a
        // deliberate upward gesture of 24px brings the header back.
        if (y > anchorY) anchorY = y
        else if (anchorY - y > 24) {
          setHeaderHidden(false)
          anchorY = y
        }
      }

      setShowTop(y > TOP_BUTTON_THRESHOLD)
    }

    const schedule = () => {
      if (frame) return
      frame = requestAnimationFrame(update)
    }

    syncHeaderHeight()
    const headerObserver = header ? new ResizeObserver(syncHeaderHeight) : null
    if (header && headerObserver) headerObserver.observe(header)
    // `focus` does not bubble; capture catches every descendant control.
    header?.addEventListener('focus', onFocusIn, true)

    update()
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      if (frame) cancelAnimationFrame(frame)
      headerObserver?.disconnect()
      header?.removeEventListener('focus', onFocusIn, true)
      window.removeEventListener('scroll', schedule)
      setHeaderHidden(false)
      root.style.removeProperty('--header-height')
    }
  }, [])

  const goTop = () => {
    document.getElementById('main-content')?.focus({ preventScroll: true })
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
  }

  return (
    <button
      type="button"
      className="back-to-top"
      data-visible={showTop}
      tabIndex={showTop ? 0 : -1}
      aria-hidden={!showTop}
      aria-label="回到顶部"
      onClick={goTop}
    >
      <span className="back-to-top-icon" aria-hidden="true" />
    </button>
  )
}
