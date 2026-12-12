'use client'

import { useEffect, useState } from 'react'

const TOP_BUTTON_THRESHOLD = 480

/** Auto-hides the sticky header on downward scroll and offers a back-to-top button. */
export function ScrollChrome() {
  const [showTop, setShowTop] = useState(false)

  useEffect(() => {
    const header = document.querySelector<HTMLElement>('.site-header')
    let lastY = window.scrollY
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
      const delta = y - lastY
      if (y < 80) setHeaderHidden(false)
      else if (delta > 4) setHeaderHidden(true)
      else if (delta < -4) setHeaderHidden(false)
      if (Math.abs(delta) > 4) lastY = y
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
