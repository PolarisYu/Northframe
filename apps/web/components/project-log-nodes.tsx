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

    function reveal(hash: string, scroll: boolean) {
      const id = decodeURIComponent(hash.replace(/^#/, ''))
      if (!id) return
      const target = document.getElementById(id)
      if (!target) return
      let node = target.closest('details')
      while (node) {
        node.open = true
        node = node.parentElement?.closest('details') ?? null
      }
      if (!scroll) return
      // Let the disclosure finish its layout before measuring the target.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }))
      })
    }

    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.('.article-toc a[href^="#"]')
      if (!(anchor instanceof HTMLAnchorElement)) return
      if (!document.getElementById(decodeURIComponent(anchor.hash.slice(1)))) return
      event.preventDefault()
      reveal(anchor.hash, false)
      requestAnimationFrame(() => {
        history.pushState(null, '', anchor.hash)
        reveal(anchor.hash, true)
      })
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
