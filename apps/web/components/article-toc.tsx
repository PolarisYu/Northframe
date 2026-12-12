'use client'

import { useEffect, useRef, useState } from 'react'
import type { TocEntry } from '../lib/toc'

/** True when a heading is clipped inside a closed disclosure body. A heading
 *  in the disclosure's own summary is still visible. */
function insideClosedDisclosure(element: Element) {
  let details = element.closest('details')
  while (details) {
    if (!details.open) {
      const summary = details.querySelector(':scope > summary')
      if (!summary || !summary.contains(element)) return true
    }
    details = details.parentElement?.closest('details') ?? null
  }
  return false
}

/** Sticky in-page chapter navigation with scroll-spy highlighting. */
export function ArticleToc({ entries }: { entries: TocEntry[] }) {
  const [active, setActive] = useState(entries[0]?.id ?? '')
  const navRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const headings = entries
      .map((entry) => document.getElementById(entry.id))
      .filter((heading): heading is HTMLElement => Boolean(heading))
    if (headings.length === 0) return

    let frame = 0
    let activeOffset = 140
    function measureOffset() {
      const value = Number.parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue('--header-height'),
      )
      // Keep the historical 140px line on short headers; clear taller ones.
      activeOffset = Math.max(140, (Number.isFinite(value) ? value : 73) + 32)
    }
    function update() {
      frame = 0
      const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4
      let current = headings[0]?.id ?? ''
      if (atBottom) {
        current = headings[headings.length - 1]?.id ?? current
      } else {
        for (const heading of headings) {
          // A closed disclosure still lays its children out (clipped), so a
          // zero-size check is not enough: skip by disclosure state instead.
          if (insideClosedDisclosure(heading)) continue
          const rect = heading.getBoundingClientRect()
          if (rect.width === 0 && rect.height === 0) continue
          if (rect.top <= activeOffset) current = heading.id
          else break
        }
      }
      setActive((previous) => (previous === current ? previous : current))
    }
    function schedule() {
      if (frame) return
      frame = window.requestAnimationFrame(update)
    }

    measureOffset()
    update()
    const resizeObserver = new ResizeObserver(schedule)
    resizeObserver.observe(document.body)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', measureOffset)
    window.addEventListener('resize', schedule)
    window.addEventListener('hashchange', schedule)
    return () => {
      window.cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', measureOffset)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('hashchange', schedule)
    }
  }, [entries])

  useEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const link = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a'))
      .find((anchor) => anchor.getAttribute('href') === `#${active}`)
    if (!link) return
    const navRect = nav.getBoundingClientRect()
    const linkRect = link.getBoundingClientRect()
    if (linkRect.top < navRect.top || linkRect.bottom > navRect.bottom) {
      nav.scrollTop += linkRect.top - navRect.top - nav.clientHeight / 2 + linkRect.height / 2
    }
  }, [active])

  if (entries.length === 0) return null
  return (
    <nav className="article-toc" aria-label="章节目录" ref={navRef}>
      <span className="article-toc-label">CONTENTS</span>
      <ol>
        {entries.map((entry) => (
          <li key={entry.id} data-level={entry.level}>
            <a
              href={`#${entry.id}`}
              aria-current={active === entry.id ? 'location' : undefined}
              className={active === entry.id ? 'is-active' : undefined}
            >
              {entry.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** Collapsible chapter navigation; Swiss keeps it available on desktop too. */
export function CollapsibleToc({ entries, always = false }: { entries: TocEntry[]; always?: boolean }) {
  if (entries.length === 0) return null
  return (
    <details className={`article-toc-mobile${always ? ' article-toc-mobile--always' : ''}`}>
      <summary>章节目录</summary>
      <ArticleToc entries={entries} />
    </details>
  )
}
