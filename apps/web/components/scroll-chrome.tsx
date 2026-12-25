'use client'

import { useEffect, useRef, useState } from 'react'
import { headerHasKeyboardFocus, nextHeaderState, type HeaderScrollState } from './scroll-state'

const TOP_BUTTON_THRESHOLD = 480

/** Auto-hides the sticky header on downward scroll and offers a back-to-top button. */
export function ScrollChrome() {
  const [showTop, setShowTop] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const header = document.querySelector<HTMLElement>('.site-header')
    const root = document.documentElement
    let state: HeaderScrollState = { hidden: false, anchorY: window.scrollY }
    let frame = 0

    const syncHeaderHeight = () => {
      if (!header) return
      root.style.setProperty('--header-height', `${Math.round(header.getBoundingClientRect().height)}px`)
    }

    const applyHeader = () => header?.toggleAttribute('data-hidden', state.hidden)

    const onFocusIn = () => {
      state = { hidden: false, anchorY: window.scrollY }
      applyHeader()
    }

    // Keep the fixed button clear of the photo-pile controls it would cover
    // on narrow screens.
    const overlapsGalleryControls = () => {
      const button = buttonRef.current
      if (!button) return false
      const box = button.getBoundingClientRect()
      const controls = document.querySelectorAll<HTMLElement>(
        ".photo-gallery[data-mode='stack'] .polaroid-nav--next, .photo-gallery[data-mode='stack'] .polaroid-more",
      )
      for (const control of controls) {
        const rect = control.getBoundingClientRect()
        if (rect.right > box.left && rect.left < box.right && rect.bottom > box.top && rect.top < box.bottom) return true
      }
      return false
    }

    const update = () => {
      frame = 0
      const y = window.scrollY
      state = nextHeaderState(state, y, headerHasKeyboardFocus(header, document.activeElement))
      applyHeader()
      setShowTop(y > TOP_BUTTON_THRESHOLD && !overlapsGalleryControls())
    }

    const schedule = () => {
      if (frame) return
      frame = requestAnimationFrame(update)
    }

    syncHeaderHeight()
    const headerObserver = header ? new ResizeObserver(syncHeaderHeight) : null
    if (header && headerObserver) headerObserver.observe(header)
    const layoutObserver = new ResizeObserver(schedule)
    layoutObserver.observe(document.body)
    // `focus` does not bubble; capture catches every descendant control.
    header?.addEventListener('focus', onFocusIn, true)

    update()
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      if (frame) cancelAnimationFrame(frame)
      headerObserver?.disconnect()
      layoutObserver.disconnect()
      header?.removeEventListener('focus', onFocusIn, true)
      window.removeEventListener('scroll', schedule)
      applyHeader()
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
      ref={buttonRef}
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
