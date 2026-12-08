'use client'

import React, { useEffect, useId, useRef, useState } from 'react'

export function MermaidDiagram({ source }: { source: string }) {
  const reactId = useId()
  const renderId = `nf-mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const [svg, setSvg] = useState('')
  const [failed, setFailed] = useState(false)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    function readTheme() {
      const explicit = document.documentElement.dataset.theme
      if (explicit === 'dark' || explicit === 'light') return explicit
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    }
    const sync = () => setTheme(readTheme())
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', sync)
    return () => {
      mounted.current = false
      observer.disconnect()
      media.removeEventListener('change', sync)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    async function render() {
      try {
        const mermaid = (await import('mermaid')).default
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: theme === 'dark' ? 'dark' : 'default',
          fontFamily: 'var(--font-sans)',
        })
        const result = await mermaid.render(renderId, source)
        if (!cancelled && mounted.current) {
          setSvg(result.svg)
          setFailed(false)
        }
      } catch {
        if (!cancelled && mounted.current) {
          setSvg('')
          setFailed(true)
        }
      }
    }
    void render()
    return () => { cancelled = true }
  }, [renderId, source, theme])

  return (
    <figure className={`nf-mermaid${failed ? ' is-error' : ''}`} data-mermaid-state={svg ? 'ready' : 'loading'}>
      {svg ? (
        <div className="nf-mermaid-svg" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <pre className="nf-mermaid-source"><code>{source}</code></pre>
      )}
      {failed ? <figcaption className="nf-mermaid-error">图表渲染失败，已保留源码。</figcaption> : null}
    </figure>
  )
}
