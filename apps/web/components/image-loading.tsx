'use client'

import { useEffect } from 'react'

/** Adds a shimmer state to images until they finish loading (progressive enhancement). */
export function ImageLoading() {
  useEffect(() => {
    document.body.classList.add('has-image-loading')
    const seen = new WeakSet<HTMLImageElement>()
    let frame = 0

    const track = (image: HTMLImageElement) => {
      if (seen.has(image)) return
      seen.add(image)
      if (image.complete) {
        image.classList.add('is-loaded')
        return
      }
      image.classList.add('is-loading')
      const done = () => {
        image.classList.remove('is-loading')
        image.classList.add('is-loaded')
      }
      image.addEventListener('load', done, { once: true })
      image.addEventListener('error', done, { once: true })
    }

    const scan = () => {
      frame = 0
      for (const image of document.querySelectorAll<HTMLImageElement>('main img')) track(image)
    }

    const schedule = () => {
      if (frame) return
      frame = requestAnimationFrame(scan)
    }

    scan()
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      if (frame) cancelAnimationFrame(frame)
      observer.disconnect()
      document.body.classList.remove('has-image-loading')
    }
  }, [])

  return null
}
