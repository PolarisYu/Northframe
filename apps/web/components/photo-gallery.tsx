'use client'

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react'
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

/** Deterministic across SSR and hydration, and stable when a photo moves. */
function photoTilt(item: GalleryItem, index: number) {
  let hash = 2166136261
  for (const char of `${index}:${item.src}`) {
    hash ^= char.codePointAt(0) ?? 0
    hash = Math.imul(hash, 16777619)
  }
  return Number((((hash >>> 0) % 501) / 100 - 2.5).toFixed(2))
}

// A pulled card can cross the page edge. Multiple gallery instances share the
// root clip, so reference-count it instead of letting one instance clear another.
let photoClipLocks = 0

export function PhotoJournalGallery({ title, items, fallback: _fallback }: PhotoGalleryProps) {
  const [mode, setMode] = useState<ViewMode>('stack')
  const [index, setIndex] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  const [exiting, setExiting] = useState<{ index: number; direction: 1 | -1; phase: 'pull' | 'settle' } | null>(null)
  const [entering, setEntering] = useState<{ index: number; phase: 'draw' | 'settle' } | null>(null)
  const galleryRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const pileRef = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])
  const clipTimerRef = useRef<number | undefined>(undefined)
  const clipHeldRef = useRef(false)
  const busyRef = useRef(false)
  const focusPendingRef = useRef(false)
  const indexRef = useRef(0)
  const [pileHeight, setPileHeight] = useState<number | null>(null)
  const [ratios, setRatios] = useState<Record<number, number>>({})
  const [cardHeights, setCardHeights] = useState<Record<number, number>>({})
  const instanceId = useId()
  const transitionPrefix = `photo${instanceId.replace(/[^a-zA-Z0-9_-]/g, '')}`

  const total = items.length
  const current = items[Math.min(index, Math.max(total - 1, 0))]!
  const currentCardHeight = cardHeights[index]
  const busy = Boolean(exiting || entering)

  function releasePhotoClip() {
    window.clearTimeout(clipTimerRef.current)
    clipTimerRef.current = undefined
    if (!clipHeldRef.current) return
    clipHeldRef.current = false
    photoClipLocks = Math.max(0, photoClipLocks - 1)
    if (photoClipLocks === 0) document.documentElement.classList.remove('is-photo-switching')
  }

  function acquirePhotoClip() {
    if (clipHeldRef.current) return
    clipHeldRef.current = true
    photoClipLocks += 1
    document.documentElement.classList.add('is-photo-switching')
  }

  function focusCurrentCard() {
    const button = galleryRef.current?.querySelector<HTMLButtonElement>(
      `.photo-card[data-index="${indexRef.current}"] .photo-zoom-trigger`,
    )
    button?.focus({ preventScroll: true })
  }

  function finishAnimation() {
    busyRef.current = false
    const active = document.activeElement as HTMLElement | null
    const activeCard = active?.closest<HTMLElement>('.photo-card')
    const movedFromOldCard = Boolean(
      active && galleryRef.current?.contains(active) &&
      activeCard && activeCard.dataset.index !== String(indexRef.current),
    )
    if (!focusPendingRef.current && !movedFromOldCard) return
    focusPendingRef.current = false
    focusCurrentCard()
  }

  function step(delta: number) {
    if (total === 0 || busyRef.current) return
    busyRef.current = true
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const drawDuration = reducedMotion ? 0 : 260
    const settleDuration = reducedMotion ? 0 : 560
    if (!reducedMotion && mode === 'stack') {
      // Clip only for the visible travel, without allowing a scrollbar flash.
      acquirePhotoClip()
      clipTimerRef.current = window.setTimeout(releasePhotoClip, drawDuration + settleDuration + 80)
    }
    if (delta < 0) {
      // Previous mirrors Next: the bottom card is drawn fully out to the left
      // (opposite direction), then slides back onto the top of the pile.
      const incoming = (indexRef.current - 1 + total) % total
      setEntering({ index: incoming, phase: 'draw' })
      timers.current.push(window.setTimeout(() => {
        indexRef.current = incoming
        setIndex(incoming)
        setEntering((previous) => (previous ? { ...previous, phase: 'settle' } : previous))
      }, drawDuration))
      timers.current.push(window.setTimeout(() => {
        setEntering(null)
        finishAnimation()
      }, drawDuration + settleDuration))
      return
    }
    const from = indexRef.current
    setExiting({ index: from, direction: 1, phase: 'pull' })
    timers.current.push(window.setTimeout(() => {
      const next = (indexRef.current + 1) % total
      indexRef.current = next
      setIndex(next)
      setExiting((previous) => (previous ? { ...previous, phase: 'settle' } : previous))
    }, drawDuration))
    timers.current.push(window.setTimeout(() => {
      setExiting(null)
      finishAnimation()
    }, drawDuration + settleDuration))
  }

  function openZoom(itemIndex: number) {
    indexRef.current = itemIndex
    setIndex(itemIndex)
    setZoomed(true)
  }

  function switchMode(next: ViewMode) {
    const doc = document as Document & {
      startViewTransition?: (callback: () => void) => unknown
    }
    if (mode === next || busyRef.current) return
    if (doc.startViewTransition) {
      doc.startViewTransition(() => {
        flushSync(() => setMode(next))
      })
    } else {
      setMode(next)
    }
  }

  function onGalleryKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    if (mode !== 'stack' && !zoomed) return
    event.preventDefault()
    step(event.key === 'ArrowRight' ? 1 : -1)
  }

  useEffect(() => () => {
    for (const timer of timers.current) window.clearTimeout(timer)
    timers.current = []
    busyRef.current = false
    releasePhotoClip()
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !zoomed) return
    const previousOverflow = document.body.style.overflow
    const previousScrollY = window.scrollY
    document.body.style.overflow = 'hidden'
    if (!dialog.open) dialog.showModal()
    return () => {
      // This cleanup belongs only to an actually opened dialog. In particular,
      // initial mount must never cancel fragment navigation or scroll restore.
      if (dialog.open) dialog.close()
      document.body.style.overflow = previousOverflow
      window.scrollTo({ top: previousScrollY })
      if (busyRef.current) focusPendingRef.current = true
      else focusCurrentCard()
    }
  }, [zoomed])

  // Keep the pile at the height of the tallest complete polaroid, including
  // wrapped captions, so the copy below never shifts while switching photos.
  useEffect(() => {
    const pile = pileRef.current
    if (!pile || mode !== 'stack') return
    const cards = Array.from(pile.querySelectorAll<HTMLElement>('.photo-card'))

    function measure() {
      let tallest = 0
      const nextHeights: Record<number, number> = {}
      for (const card of cards) {
        const image = card.querySelector('img')
        const caption = card.querySelector('figcaption')
        const cardIndex = Number(card.getAttribute('data-index'))
        const ratio = ratios[cardIndex]
        const inner = image?.clientWidth ?? 0
        if (!image || inner === 0 || !ratio) continue
        const cardStyle = getComputedStyle(card)
        const captionStyle = caption ? getComputedStyle(caption) : null
        const chrome = [
          cardStyle.paddingTop,
          cardStyle.paddingBottom,
          cardStyle.borderTopWidth,
          cardStyle.borderBottomWidth,
          captionStyle?.marginTop,
          captionStyle?.marginBottom,
        ].reduce((sum, value) => sum + (Number.parseFloat(value ?? '0') || 0), 0)
        const captionHeight = caption?.offsetHeight ?? 0
        const height = inner * ratio + chrome + captionHeight
        nextHeights[cardIndex] = height
        tallest = Math.max(tallest, height)
      }
      if (tallest > 0) setPileHeight(Math.ceil(tallest))
      setCardHeights((previous) => {
        const keys = Object.keys(nextHeights)
        const unchanged = keys.length === Object.keys(previous).length && keys.every((key) => {
          const index = Number(key)
          return Math.abs((previous[index] ?? 0) - (nextHeights[index] ?? 0)) < 0.5
        })
        return unchanged ? previous : nextHeights
      })
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(pile)
    for (const card of cards) observer.observe(card)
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
    <div className="photo-gallery" data-mode={mode} ref={galleryRef} onKeyDown={onGalleryKeyDown}>
      {/* Instance-scoped names keep simultaneous galleries out of each other's
          document-level View Transition snapshots and stacking rules. */}
      <style>{items.map((_, i) => {
        const offset = (i - index + total) % total
        return `::view-transition-group(${transitionPrefix}-card-${i}){z-index:${total - offset};}`
      }).join('')}</style>
      <div className="photo-gallery-head">
        {title ? <p className="nf-gallery-title">{title}</p> : null}
        <div className="photo-gallery-switch" role="group" aria-label="照片查看方式">
          <button type="button" aria-pressed={mode === 'stack'} onClick={() => switchMode('stack')} aria-disabled={busy}>翻阅</button>
          <button type="button" aria-pressed={mode === 'grid'} onClick={() => switchMode('grid')} aria-disabled={busy}>平铺</button>
        </div>
      </div>

      {/* The pile's top margin collapses with the stage; do not add it again
          when centering the side bars against the current card. */}
      <div
        className="polaroid-stage"
        style={currentCardHeight ? {
          '--current-card-center': `${currentCardHeight / 2}px`,
        } as CSSProperties : undefined}
      >
        {mode === 'stack' ? (
          <button type="button" className="polaroid-nav polaroid-nav--prev" onClick={() => step(-1)} aria-label="上一张" aria-disabled={busy}>&lt;</button>
        ) : null}
        <div
          className="photo-pile"
          ref={pileRef}
          style={mode === 'stack' && pileHeight ? { height: `${pileHeight}px` } : undefined}
        >
        {items.map((item, i) => {
          const offset = (i - index + total) % total
          const tilt = photoTilt(item, i)
          const visible = mode === 'grid' || offset < VISIBLE_PILE
          const isExiting = exiting?.index === i
          const isEntering = entering?.index === i
          const pulled = Boolean(isExiting && exiting?.phase === 'pull')
          const lifted = Boolean(isEntering && entering?.phase === 'draw')
          const focusable = mode === 'grid' || (offset === 0 && !busy)
          const pullTransform = pulled && exiting
            ? `translateX(${exiting.direction * 120}%) rotate(${exiting.direction * 9}deg) scale(1.02)`
            : null
          const liftTransform = lifted ? 'translateX(-120%) rotate(-9deg) scale(1.02)' : null
          // A taller background photo is scaled towards the current card's
          // height, preserving its ratio without revealing a large image above
          // the top card. The active, pulled and drawn cards always stay full-size.
          const currentHeight = currentCardHeight
          const ownHeight = cardHeights[i]
          const fitScale = offset > 0 && currentHeight && ownHeight
            ? Math.min(1, currentHeight / ownHeight)
            : 1
          const style = {
            // Stack geometry is computed per offset; switching modes hands the
            // same element to the grid layout, which the View Transition API
            // animates into place.
            '--tilt': `${tilt}deg`,
            ...(mode === 'stack'
              ? {
                  transform: pullTransform ?? liftTransform ?? (offset === 0
                    ? 'rotate(0deg) translateY(0) scale(1)'
                    : `rotate(${tilt}deg) translateY(${Math.min(offset, 3) * 7}px) scale(${(1 - Math.min(offset, 3) * 0.01) * fitScale})`),
                  // During "previous draw" the card stays under the pile and
                  // slides out from beneath it; it is raised only after it
                  // has left the stack, then slides back onto the top.
                  zIndex: isExiting ? '40' : String(Math.max(VISIBLE_PILE - offset, 0) + 1),
                  opacity: visible || isExiting || isEntering ? '1' : '0',
                  pointerEvents: offset === 0 && !busy ? 'auto' : 'none',
                }
              : {
                  transform: 'none',
                  zIndex: 'auto',
                  opacity: '1',
                  pointerEvents: 'auto',
                }),
            viewTransitionName: `${transitionPrefix}-card-${i}`,
          } as unknown as CSSProperties
          return (
            <figure
              key={`${item.src}-${i}`}
              className={`photo-card${offset === 0 && mode === 'stack' && !entering ? ' is-top' : ''}`}
              data-offset={offset}
              data-index={i}
              style={style}
              aria-hidden={mode === 'stack' && offset !== 0}
            >
              <button
                type="button"
                className="photo-zoom-trigger"
                onClick={() => openZoom(i)}
                aria-label={`放大查看：${item.caption || item.alt || `第 ${i + 1} 张照片`}`}
                tabIndex={focusable ? 0 : -1}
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
        })}
        {mode === 'stack' && total > VISIBLE_PILE ? (
          <span className="polaroid-more" aria-label={`后面还有 ${total - VISIBLE_PILE} 张`}>
            +{total - VISIBLE_PILE}
          </span>
        ) : null}
        </div>
        {mode === 'stack' ? (
          <button type="button" className="polaroid-nav polaroid-nav--next" onClick={() => step(1)} aria-label="下一张" aria-disabled={busy}>&gt;</button>
        ) : null}
        {mode === 'stack' ? (
          <p className="polaroid-index">
            {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </p>
        ) : null}
      </div>

      <dialog
        ref={dialogRef}
        className="photo-lightbox"
        aria-label={title ? `${title}：照片查看器` : '照片查看器'}
        onCancel={() => setZoomed(false)}
        onClose={() => setZoomed(false)}
      >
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
          <button type="button" onClick={() => step(-1)} aria-label="上一张" aria-disabled={busy}>&lt; 上一张</button>
          <button type="button" onClick={() => step(1)} aria-label="下一张" aria-disabled={busy}>下一张 &gt;</button>
        </div>
      </dialog>
    </div>
  )
}
