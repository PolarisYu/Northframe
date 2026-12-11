'use client'

import React, { useEffect, useId, useRef, useState } from 'react'

function parseColor(value: string): [number, number, number] | null {
  const match = /^rgba?\(([^)]+)\)$/.exec(value)
  if (!match) return null
  const [r, g, b] = (match[1] ?? '').split(',').map((part) => Number.parseFloat(part))
  if (r === undefined || g === undefined || b === undefined) return null
  if (![r, g, b].every(Number.isFinite)) return null
  return [r, g, b]
}

function relativeLuminance([r, g, b]: [number, number, number]) {
  const channel = (value: number) => {
    const scaled = value / 255
    return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrast(first: number, second: number) {
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

/** Pick near-black or near-white for the node fill. */
function labelColorFor(background: [number, number, number]) {
  const luminance = relativeLuminance(background)
  const dark = relativeLuminance([20, 22, 26])
  const light = relativeLuminance([243, 243, 240])
  return contrast(luminance, dark) >= contrast(luminance, light) ? '#14161a' : '#f3f3f0'
}

export function MermaidDiagram({ source }: { source: string }) {
  const reactId = useId()
  const renderId = `nf-mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const [svg, setSvg] = useState('')
  const [failed, setFailed] = useState(false)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const mounted = useRef(true)
  const svgRef = useRef<HTMLDivElement>(null)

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

  useEffect(() => {
    const root = svgRef.current
    if (!root) return
    const figure = root.closest('.nf-mermaid')
    const surface = figure ? getComputedStyle(figure).backgroundColor : ''
    for (const node of root.querySelectorAll<SVGGElement>('g.node')) {
      const shape = node.querySelector<SVGElement>('path, rect, circle, ellipse, polygon')
      const background = parseColor(shape ? getComputedStyle(shape).fill : '') ?? parseColor(surface)
      if (!background) continue
      const color = labelColorFor(background)
      for (const label of node.querySelectorAll<HTMLElement>('.nodeLabel')) label.style.color = color
      for (const text of node.querySelectorAll<SVGTextElement>('text, tspan')) text.style.fill = color
    }
  }, [svg, theme])

  return (
    <figure className={`nf-mermaid${failed ? ' is-error' : ''}`} data-mermaid-state={svg ? 'ready' : 'loading'}>
      {svg ? (
        <div className="nf-mermaid-svg" ref={svgRef} dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <pre className="nf-mermaid-source"><code>{source}</code></pre>
      )}
      {failed ? <figcaption className="nf-mermaid-error">图表渲染失败，已保留源码。</figcaption> : null}
    </figure>
  )
}
