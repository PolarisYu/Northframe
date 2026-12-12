'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import type { GalleryItem } from '@northframe/ui/directives'
import { ImageLightbox, type LightboxImage } from './image-lightbox'

interface PhotoGalleryProps {
  title: string
  items: GalleryItem[]
  fallback: string
}

type ViewMode = 'grid' | 'stack'

/** Cards beyond the top 3 sit deeper in the pile and stay hidden. */
const VISIBLE_PILE = 4

/** View Transitions snapshot every card's full-resolution image; only use
 *  them for tiny galleries where that cost is negligible. */
const MAX_VIEW_TRANSITION_ITEMS = 2

/**
 * Uniformly shrink overly tall portraits; never crop. Wide photos keep the
 * full pile width because shrinking them would reduce their visible area.
 */
const MAX_PHOTO_ASPECT = 1.2

export function framedPhotoScale(naturalRatio: number) {
  if (!Number.isFinite(naturalRatio) || naturalRatio <= 0) return 1
  return naturalRatio > MAX_PHOTO_ASPECT ? MAX_PHOTO_ASPECT / naturalRatio : 1
}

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

/** Slightly stronger visible tilt, still deterministic across SSR/hydration. */
const MAX_PHOTO_TILT = 3.4

function photoTilt(item: GalleryItem, index: number) {
  let hash = 2166136261
  for (const char of `${index}:${item.src}`) {
    hash ^= char.codePointAt(0) ?? 0
    hash = Math.imul(hash, 16777619)
  }
  const span = MAX_PHOTO_TILT * 200 + 1
  return Number((((hash >>> 0) % span) / 100 - MAX_PHOTO_TILT).toFixed(2))
}

// A pulled card can cross the page edge. Multiple gallery instances share the
// root clip, so reference-count it instead of letting one instance clear another.
let photoClipLocks = 0

export function PhotoJournalGallery({ title, items, fallback: _fallback }: PhotoGalleryProps) {
  const [mode, setMode] = useState<ViewMode>('stack')
  const [index, setIndex] = useState(0)
  const [zoomImage, setZoomImage] = useState<LightboxImage | null>(null)
  const [exiting, setExiting] = useState<{ index: number; direction: 1 | -1; phase: 'pull' | 'settle' } | null>(null)
  const [entering, setEntering] = useState<{ index: number; phase: 'draw' | 'settle' } | null>(null)
  const galleryRef = useRef<HTMLDivElement>(null)
  const pileRef = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])
  const clipTimerRef = useRef<number | undefined>(undefined)
  const clipHeldRef = useRef(false)
  const busyRef = useRef(false)
  const indexRef = useRef(0)
  const [pileHeight, setPileHeight] = useState<number | null>(null)
  const [ratios, setRatios] = useState<Record<number, number>>({})
  const [loadedImages, setLoadedImages] = useState<Record<number, boolean>>({})
  const [enhanced, setEnhanced] = useState(false)
  const [modeSwitching, setModeSwitching] = useState(false)
  const modeTimerRef = useRef<number | undefined>(undefined)
  // Rectangles captured before switching the pile into the grid, used for a
  // compositor-only FLIP instead of a View Transition snapshot.
  const flipRef = useRef<Map<number, DOMRect> | null>(null)
  const instanceId = useId()
  const transitionPrefix = `photo${instanceId.replace(/[^a-zA-Z0-9_-]/g, '')}`

  const total = items.length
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
    if (!movedFromOldCard) return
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
    const item = items[itemIndex]
    if (!item) return
    setZoomImage({ src: item.src, alt: item.alt })
  }

  function markImageLoaded(imageIndex: number) {
    setLoadedImages((previous) => (
      previous[imageIndex] ? previous : { ...previous, [imageIndex]: true }
    ))
  }

  function switchMode(next: ViewMode) {
    const doc = document as Document & {
      startViewTransition?: (callback: () => void) => unknown
    }
    if (mode === next || busyRef.current) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (doc.startViewTransition && total <= MAX_VIEW_TRANSITION_ITEMS && !reducedMotion) {
      doc.startViewTransition(() => {
        flushSync(() => setMode(next))
      })
    } else {
      if (next === 'grid' && !reducedMotion) {
        const rects = new Map<number, DOMRect>()
        for (const card of galleryRef.current?.querySelectorAll<HTMLElement>('.photo-card') ?? []) {
          const cardIndex = Number(card.dataset.index)
          if ((cardIndex - indexRef.current + total) % total < VISIBLE_PILE) {
            rects.set(cardIndex, card.getBoundingClientRect())
          }
        }
        flipRef.current = rects.size > 0 ? rects : null
      }
      setMode(next)
      // Cheap crossfade for large galleries: one container animation instead
      // of a View Transition snapshot of every full-resolution image.
      setModeSwitching(true)
      window.clearTimeout(modeTimerRef.current)
      modeTimerRef.current = window.setTimeout(() => setModeSwitching(false), 220)
    }
  }

  useLayoutEffect(() => {
    const rects = flipRef.current
    flipRef.current = null
    const gallery = galleryRef.current
    if (!rects || mode !== 'grid' || !gallery) return
    for (const [cardIndex, before] of rects) {
      const card = gallery.querySelector<HTMLElement>(`.photo-card[data-index="${cardIndex}"]`)
      if (!card) continue
      const after = card.getBoundingClientRect()
      if (after.width === 0 || after.height === 0) continue
      const dx = before.left + before.width / 2 - (after.left + after.width / 2)
      const dy = before.top + before.height / 2 - (after.top + after.height / 2)
      card.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${before.width / after.width}, ${before.height / after.height})` },
          { transform: 'none' },
        ],
        { duration: 320, easing: 'cubic-bezier(0.22, 0.75, 0.3, 1)' },
      )
    }
  }, [mode])

  function onGalleryKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    if (zoomImage || mode !== 'stack') return
    event.preventDefault()
    step(event.key === 'ArrowRight' ? 1 : -1)
  }

  useEffect(() => {
    // Enable the fade only after a successful client mount. Images remain
    // visible if JavaScript or hydration is unavailable.
    setEnhanced(true)
  }, [])

  useEffect(() => () => {
    for (const timer of timers.current) window.clearTimeout(timer)
    timers.current = []
    window.clearTimeout(modeTimerRef.current)
    busyRef.current = false
    releasePhotoClip()
  }, [])

  // Keep the pile at the height of the tallest complete polaroid, including
  // wrapped captions, so the copy below never shifts while switching photos.
  useEffect(() => {
    const pile = pileRef.current
    if (!pile || mode !== 'stack') return
    const cards = Array.from(pile.querySelectorAll<HTMLElement>('.photo-card'))

    function measure() {
      let tallest = 0
      for (const card of cards) {
        const image = card.querySelector('img')
        const cardIndex = Number(card.getAttribute('data-index'))
        const ratio = ratios[cardIndex]
        const inner = image?.clientWidth ?? 0
        if (!image || inner === 0 || !ratio) continue
        tallest = Math.max(tallest, card.offsetHeight)
      }
      if (tallest > 0) setPileHeight(Math.ceil(tallest))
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
    <div className={`photo-gallery${enhanced ? ' is-enhanced' : ''}${modeSwitching ? ' is-mode-switching' : ''}`} data-mode={mode} ref={galleryRef} onKeyDown={onGalleryKeyDown}>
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

      <div
        className="polaroid-stage"
        style={pileHeight ? { '--pile-height': `${pileHeight}px` } as CSSProperties : undefined}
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
          // Keep the pile cheap: only the visible cards plus a small preload
          // window hold full-resolution images. Grid mode still lazy-loads.
          const shouldLoadImage = mode === 'grid' || offset < VISIBLE_PILE + 2 || isExiting || isEntering
          const photoScale = framedPhotoScale(ratios[i] ?? 1)
          const centered = 'translateX(-50%) translateY(-50%)'
          const pullTransform = pulled && exiting
            ? `${centered} translateX(${exiting.direction * 120}%) rotate(${exiting.direction * 9}deg) scale(1.02)`
            : null
          const liftTransform = lifted ? `${centered} translateX(-120%) rotate(-9deg) scale(1.02)` : null
          const style = {
            // Stack geometry is computed per offset; switching modes hands the
            // same element to the grid layout, which the View Transition API
            // animates into place. Extreme aspect ratios shrink the whole card
            // uniformly, so the photo is never cropped.
            '--tilt': `${tilt}deg`,
            width: mode === 'stack' ? `${(photoScale * 100).toFixed(3)}%` : 'auto',
            ...(mode === 'stack'
              ? {
                  transform: pullTransform ?? liftTransform ?? (offset === 0
                    ? `${centered} rotate(0deg) scale(1)`
                    : `${centered} rotate(${tilt}deg) scale(${1 - Math.min(offset, 3) * 0.01})`),
                  // Only the active pull rides above the pile. Once it starts
                  // returning, the card drops behind the stack so it visibly
                  // reinserts at the bottom instead of landing on top.
                  zIndex: pulled ? '40' : String(Math.max(VISIBLE_PILE - offset, 0) + 1),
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
                {shouldLoadImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.src}
                    alt={item.alt}
                    loading="lazy"
                    decoding="async"
                    className={loadedImages[i] ? 'is-loaded' : undefined}
                    style={mode === 'stack'
                      ? { '--photo-load-delay': `${Math.min(offset, VISIBLE_PILE - 1) * 45}ms` } as CSSProperties
                      : undefined}
                    ref={(node) => {
                      // Cached images may finish loading before hydration, so
                      // onLoad never fires; record their state here instead.
                      if (node?.complete && node.naturalWidth > 0) {
                        const ratio = node.naturalHeight / node.naturalWidth
                        setRatios((previous) => (previous[i] === ratio ? previous : { ...previous, [i]: ratio }))
                        markImageLoaded(i)
                      }
                    }}
                    onLoad={(event) => {
                      const image = event.currentTarget
                      if (image.naturalWidth > 0) {
                        const ratio = image.naturalHeight / image.naturalWidth
                        setRatios((previous) => (previous[i] === ratio ? previous : { ...previous, [i]: ratio }))
                      }
                      markImageLoaded(i)
                    }}
                    onError={() => markImageLoaded(i)}
                  />
                ) : null}
              </button>
              <figcaption>
                {mode === 'stack' && offset === 0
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

      <ImageLightbox
        image={zoomImage}
        onClose={() => setZoomImage(null)}
        label={title ? `${title}：照片查看器` : '照片查看器'}
      />
    </div>
  )
}
