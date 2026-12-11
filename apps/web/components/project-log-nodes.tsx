'use client'

import { useEffect } from 'react'

/**
 * Turns each Project Log h2 timeline node into a native disclosure. The
 * server-rendered article stays complete without JavaScript; this only
 * regroups the existing DOM after hydration and keeps every heading id.
 */
export function ProjectLogNodes() {
  useEffect(() => {
    const prose = document.querySelector<HTMLElement>('.template-log .prose')
    if (!prose) return

    // After the first pass the headings live inside summaries, so a
    // setup/cleanup/setup cycle under Strict Mode is naturally idempotent.
    const headings = [...prose.querySelectorAll<HTMLElement>(':scope > h2')]
    for (const heading of headings) {
      const details = document.createElement('details')
      details.className = 'log-node'
      const summary = document.createElement('summary')
      summary.className = 'log-node-summary'
      const body = document.createElement('div')
      body.className = 'log-node-body'

      heading.before(details)
      summary.append(heading)
      details.append(summary, body)

      let sibling = details.nextSibling
      while (sibling && !(sibling instanceof HTMLElement && sibling.tagName === 'H2')) {
        const next = sibling.nextSibling
        body.append(sibling)
        sibling = next
      }
    }

    function openAncestors(target: Element) {
      let opened = false
      let node = target.closest('details')
      while (node) {
        if (!node.open) {
          // A TOC jump should land exactly; skip the height animation while
          // opening so the target's final position is already laid out.
          node.classList.add('log-node--instant')
          node.open = true
          opened = true
        }
        node = node.parentElement?.closest('details') ?? null
      }
      return opened
    }

    function scrollToTarget(target: Element, opened: boolean) {
      // Instant avoids the site-wide smooth scroll being cancelled by layout.
      const run = () => target.scrollIntoView({ block: 'start', behavior: 'instant' })
      if (!opened) {
        requestAnimationFrame(run)
        return
      }
      requestAnimationFrame(() => {
        run()
        for (const node of document.querySelectorAll('.log-node--instant')) {
          node.classList.remove('log-node--instant')
        }
      })
    }

    function reveal(hash: string, scroll: boolean) {
      const id = decodeURIComponent(hash.replace(/^#/, ''))
      if (!id) return
      const target = document.getElementById(id)
      if (!target) return
      const opened = openAncestors(target)
      if (scroll) scrollToTarget(target, opened)
    }

    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.('.article-toc a[href^="#"]')
      if (!(anchor instanceof HTMLAnchorElement)) return
      const target = document.getElementById(decodeURIComponent(anchor.hash.slice(1)))
      if (!target) return
      event.preventDefault()
      const opened = openAncestors(target)
      history.pushState(null, '', anchor.hash)
      scrollToTarget(target, opened)
    }

    const onHashChange = () => reveal(location.hash, true)
    document.addEventListener('click', onClick)
    window.addEventListener('hashchange', onHashChange)
    if (location.hash) reveal(location.hash, true)

    return () => {
      document.removeEventListener('click', onClick)
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [])

  return null
}
