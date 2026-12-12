'use client'

import { useEffect, useState } from 'react'

const TOP_BUTTON_THRESHOLD = 480

/** Auto-hides the sticky header on downward scroll and offers a back-to-top button. */
export function ScrollChrome() {
  const [showTop, setShowTop] = useState(false)

  useEffect(() => {
    const header = document.querySelector<HTMLElement>('.site-header')
    let anchorY = window.scrollY
    let headerHidden = false
    let frame = 0

    const setHeaderHidden = (hidden: boolean) => {
      if (headerHidden === hidden) return
      headerHidden = hidden
      header?.toggleAttribute('data-hidden', hidden)
    }

    const update = () => {
      frame = 0
      const y = window.scrollY

      if (y < 80) {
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

    update()
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      setHeaderHidden(false)
    }
  }, [])

  return (
    <button
      type="button"
      className="back-to-top"
      data-visible={showTop}
      aria-label="回到顶部"
      onClick={() => window.scrollTo({
        top: 0,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      })}
    >
      <span className="back-to-top-icon" aria-hidden="true" />
    </button>
  )
}
