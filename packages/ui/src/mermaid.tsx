'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import { composite, labelColorFor, needsRecolor, parseColor } from './mermaid-colors'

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
    const surfaceColor = parseColor(surface)
    const surfaceRgb = surfaceColor ? composite(surfaceColor, [255, 255, 255]) : [255, 255, 255] as [number, number, number]
    for (const node of root.querySelectorAll<SVGGElement>('g.node')) {
      const shape = node.querySelector<SVGElement>('path, rect, circle, ellipse, polygon')
      const shapeColor = shape ? parseColor(getComputedStyle(shape).fill) : null
      // Flatten translucent fills (including transparent) over the figure so
      // the luminance matches what is actually painted.
      const background = shapeColor ? composite(shapeColor, surfaceRgb) : surfaceRgb
      const fallback = labelColorFor(background)
      // Respect author-defined colours that already read on the fill.
      for (const label of node.querySelectorAll<HTMLElement>('.nodeLabel')) {
        if (needsRecolor(background, getComputedStyle(label).color)) label.style.color = fallback
      }
      for (const text of node.querySelectorAll<SVGTextElement>('text, tspan')) {
        if (needsRecolor(background, getComputedStyle(text).fill)) text.style.fill = fallback
      }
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
