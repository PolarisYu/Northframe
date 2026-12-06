'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import type { GalleryItem } from '@northframe/ui/directives'

interface PhotoGalleryProps {
  title: string
  items: GalleryItem[]
  fallback: string
}

type ViewMode = 'grid' | 'stack'

/** Cards beyond the top 3 sit deeper in the pile and stay hidden. */
const VISIBLE_PILE = 4

/** Latin words reveal as one unit; CJK characters reveal one by one. */
function revealTokens(text: string): string[] {
  const tokens: string[] = []
  let word = ''
  for (const char of Array.from(text)) {
    const isCjk = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(char)
    if (isCjk || /\s/.test(char)) {
      if (word) { tokens.push(word); word = '' }
      tokens.push(char)
    } else {
      word += char
    }
  }
  if (word) tokens.push(word)
  return tokens
}

function CaptionReveal({ text }: { text: string }) {
  return (
    <>
      {revealTokens(text).map((token, i) => (
        <span
          key={i}
          className="caption-char"
          style={{ '--caption-delay': `${Math.min(i * 18, 540)}ms` } as CSSProperties}
        >
          {token === ' ' ? '\u00a0' : token}
        </span>
      ))}
    </>
  )
}

export function PhotoJournalGallery({ title, items, fallback: _fallback }: PhotoGalleryProps) {
  const [mode, setMode] = useState<ViewMode>('stack')
  const [index, setIndex] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  const [exiting, setExiting] = useState<{ index: number; direction: 1 | -1; phase: 'pull' | 'settle' } | null>(null)
  const [entering, setEntering] = useState<{ index: number; phase: 'draw' | 'settle' } | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const pileRef = useRef<HTMLDivElement>(null)
  const scrollYRef = useRef(0)
  const clipTimerRef = useRef<number | undefined>(undefined)
  const timers = useRef<number[]>([])
  const [pileHeight, setPileHeight] = useState<number | null>(null)
  const [ratios, setRatios] = useState<Record<number, number>>({})
  // Stable random tilt per photo so the pile keeps its character.
  const tilts = useRef<number[]>([])

  if (tilts.current.length !== items.length) {
    tilts.current = items.map(() => Number((Math.random() * 5 - 2.5).toFixed(2)))
  }

  const total = items.length
  const current = items[Math.min(index, Math.max(total - 1, 0))]!

  function step(delta: number) {
    if (total === 0 || exiting || entering) return
    // The pulled card travels past the page edge; clip horizontal overflow for
    // the duration of the animation so desktop browsers do not flash a
    // horizontal scrollbar, without clipping the visible travel.
    const root = document.documentElement
    root.classList.add('is-photo-switching')
    window.clearTimeout(clipTimerRef.current)
    clipTimerRef.current = window.setTimeout(() => root.classList.remove('is-photo-switching'), 900)
    if (delta < 0) {
      // Previous mirrors Next: the bottom card is drawn fully out to the left
      // (opposite direction), then slides back onto the top of the pile.
      const incoming = (index - 1 + total) % total
      setEntering({ index: incoming, phase: 'draw' })
      timers.current.push(window.setTimeout(() => {
        setIndex(incoming)
        setEntering((previous) => (previous ? { ...previous, phase: 'settle' } : previous))
      }, 260))
      timers.current.push(window.setTimeout(() => setEntering(null), 260 + 560))
      return
    }
    const from = index
    setExiting({ index: from, direction: 1, phase: 'pull' })
    timers.current.push(window.setTimeout(() => {
      setIndex((value) => (value + 1) % total)
      setExiting((previous) => (previous ? { ...previous, phase: 'settle' } : previous))
    }, 260))
    timers.current.push(window.setTimeout(() => setExiting(null), 260 + 560))
  }

  function openZoom() {
    setZoomed(true)
  }

  function switchMode(next: ViewMode) {
    const doc = document as Document & {
      startViewTransition?: (callback: () => void) => unknown
    }
    if (mode === next) return
    if (doc.startViewTransition) {
      doc.startViewTransition(() => {
        flushSync(() => setMode(next))
      })
    } else {
      setMode(next)
    }
  }

  useEffect(() => () => {
    for (const timer of timers.current) window.clearTimeout(timer)
    timers.current = []
    window.clearTimeout(clipTimerRef.current)
    document.documentElement.classList.remove('is-photo-switching')
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (zoomed) {
      scrollYRef.current = window.scrollY
      document.body.style.overflow = 'hidden'
      if (!dialog.open) dialog.showModal()
    } else {
      if (dialog.open) dialog.close()
      document.body.style.overflow = ''
      window.scrollTo({ top: scrollYRef.current })
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [zoomed])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (mode !== 'stack' && !zoomed) return
      if (event.key === 'ArrowRight') { event.preventDefault(); step(1) }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1) }
      else if (event.key === 'Escape') setZoomed(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode, zoomed, total])

  // Keep the pile at the height of the tallest photo so the copy below never
  // shifts while switching photos.
  useEffect(() => {
    const pile = pileRef.current
    if (!pile || mode !== 'stack') return

    function measure() {
      if (!pile) return
      const card = pile.querySelector<HTMLElement>('.photo-card')
      const image = card?.querySelector('img')
      if (!card || !image) return
      const inner = image.clientWidth
      if (inner === 0 || image.offsetHeight === 0) return
      // Extra height is the polaroid frame (padding + border) around the photo.
      const chrome = card.offsetHeight - image.offsetHeight
      let tallest = 0
      for (const ratio of Object.values(ratios)) tallest = Math.max(tallest, inner * ratio)
      if (tallest > 0) setPileHeight(Math.ceil(tallest + chrome))
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(pile)
    return () => observer.disconnect()
  }, [mode, ratios])

  if (total === 0) {
    return (
      <div className="nf-gallery nf-gallery--empty">
        {title ? <p className="nf-gallery-title">{title}</p> : null}
        <p>{_fallback}</p>
      </div>
    )
  }

  return (
    <div className="photo-gallery" data-mode={mode}>
      {/* Keep View Transition snapshots in pile order: the top card must stay
          above the others for the whole cross-layout animation. */}
      <style>{items.map((_, i) => {
        const offset = (i - index + total) % total
        return `::view-transition-group(photo-card-${i}){z-index:${total - offset};}`
      }).join('')}</style>
      <div className="photo-gallery-head">
        {title ? <p className="nf-gallery-title">{title}</p> : null}
        <div className="photo-gallery-switch" role="group" aria-label="照片查看方式">
          <button type="button" aria-pressed={mode === 'stack'} onClick={() => switchMode('stack')}>翻阅</button>
          <button type="button" aria-pressed={mode === 'grid'} onClick={() => switchMode('grid')}>平铺</button>
        </div>
      </div>

      <div className="polaroid-stage">
        {mode === 'stack' ? (
          <button type="button" className="polaroid-nav polaroid-nav--prev" onClick={() => step(-1)} aria-label="上一张" disabled={Boolean(exiting || entering)}>&lt;</button>
        ) : null}
        <div
          className="photo-pile"
          ref={pileRef}
          style={mode === 'stack' && pileHeight ? { height: `${pileHeight}px` } : undefined}
        >
        {(() => {
          return items.map((item, i) => {
            const offset = (i - index + total) % total
            const tilt = tilts.current[i] ?? 0
            const visible = mode === 'grid' || offset < VISIBLE_PILE
            const pulled = Boolean(exiting && exiting.index === i && exiting.phase === 'pull')
            const lifted = Boolean(entering && entering.index === i && entering.phase === 'draw')
            const pullTransform = pulled && exiting
              ? `translateX(${exiting.direction * 120}%) rotate(${exiting.direction * 9}deg) scale(1.02)`
              : null
            const liftTransform = lifted ? 'translateX(-120%) rotate(-9deg) scale(1.02)' : null
            const style = {
              // Stack geometry is computed per offset; switching modes hands the
              // same element to the grid layout, which the View Transition API
              // animates into place.
              '--tilt': `${tilt}deg`,
              ...(mode === 'stack'
                ? {
                    transform: pullTransform ?? liftTransform ?? (offset === 0
                      ? 'rotate(0deg) translateY(0) scale(1)'
                      : `rotate(${tilt}deg) translateY(${-Math.min(offset, 3) * 7}px) scale(${1 - Math.min(offset, 3) * 0.01})`),
                    // During "previous draw" the card stays under the pile and
                    // slides out from beneath it; it is raised only after it
                    // has left the stack, then slides back onto the top.
                    zIndex: pulled ? '40' : String(Math.max(VISIBLE_PILE - offset, 0) + 1),
                    opacity: visible || pulled || lifted ? '1' : '0',
                    pointerEvents: offset === 0 && !exiting && !entering ? 'auto' : 'none',
                  }
                : {
                    transform: 'none',
                    zIndex: 'auto',
                    opacity: '1',
                    pointerEvents: 'auto',
                  }),
              viewTransitionName: `photo-card-${i}`,
            } as unknown as CSSProperties
            return (
              <figure
                key={`${item.src}-${i}`}
                className={`photo-card${offset === 0 && mode === 'stack' && !entering ? ' is-top' : ''}`}
                data-offset={offset}
                style={style}
                aria-hidden={!visible}
              >
                <button
                  type="button"
                  className="photo-zoom-trigger"
                  onClick={() => { setIndex(i); openZoom() }}
                  aria-label={`放大查看：${item.caption || item.alt}`}
                  tabIndex={visible ? 0 : -1}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.src}
                    alt={item.alt}
                    loading="lazy"
                    decoding="async"
                    ref={(node) => {
                      // Cached images may finish loading before hydration, so
                      // onLoad never fires; record their ratio here instead.
                      if (node?.complete && node.naturalWidth > 0) {
                        const ratio = node.naturalHeight / node.naturalWidth
                        setRatios((previous) => (previous[i] === ratio ? previous : { ...previous, [i]: ratio }))
                      }
                    }}
                    onLoad={(event) => {
                      const image = event.currentTarget
                      if (image.naturalWidth > 0) {
                        const ratio = image.naturalHeight / image.naturalWidth
                        setRatios((previous) => (previous[i] === ratio ? previous : { ...previous, [i]: ratio }))
                      }
                    }}
                  />
                </button>
                <figcaption>
                  {mode === 'stack'
                    ? <CaptionReveal text={item.caption || item.alt} />
                    : item.caption || item.alt}
                </figcaption>
              </figure>
            )
          })
        })()}
        {mode === 'stack' && total > VISIBLE_PILE ? (
          <span className="polaroid-more" aria-label={`后面还有 ${total - VISIBLE_PILE} 张`}>
            +{total - VISIBLE_PILE}
          </span>
        ) : null}
        </div>
        {mode === 'stack' ? (
          <button type="button" className="polaroid-nav polaroid-nav--next" onClick={() => step(1)} aria-label="下一张" disabled={Boolean(exiting || entering)}>&gt;</button>
        ) : null}
        {mode === 'stack' ? (
          <p className="polaroid-index">
            {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </p>
        ) : null}
      </div>

      <dialog ref={dialogRef} className="photo-lightbox" onCancel={() => setZoomed(false)} onClose={() => setZoomed(false)}>
        <button type="button" className="photo-lightbox-close" onClick={() => setZoomed(false)} aria-label="关闭放大图">×</button>
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={current.src} alt={current.alt} />
          <figcaption>
            <span>{current.caption || current.alt}</span>
            <span>{String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</span>
          </figcaption>
        </figure>
        <div className="photo-lightbox-controls">
          <button type="button" onClick={() => step(-1)} aria-label="上一张">&lt; 上一张</button>
          <button type="button" onClick={() => step(1)} aria-label="下一张">下一张 &gt;</button>
        </div>
      </dialog>
    </div>
  )
}
