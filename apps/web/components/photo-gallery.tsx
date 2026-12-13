'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import type { GalleryItem } from '@northframe/ui/directives'
import { ImageLightbox, type LightboxImage } from './image-lightbox'
import { GALLERY_IMAGE_SIZES, galleryImageSrcSet } from './gallery-media'
import { fetchImageRatio } from './webp-size'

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

const FLIP_DURATION = 320
const FLIP_EASING = 'cubic-bezier(0.22, 0.75, 0.3, 1)'

/** Figure-level properties that differ between the polaroid and grid cards. */
const FRAME_PROPERTIES = [
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'backgroundColor',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
] as const

const IMAGE_MORPH_PROPERTIES = [
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
  'backgroundColor',
] as const

const CAPTION_MORPH_PROPERTIES = [
  'marginTop', 'marginRight', 'marginBottom', 'marginLeft',
  'minHeight', 'lineHeight', 'color',
] as const

function cssName(property: string) {
  return property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
}

function morphKeyframes(
  element: Element,
  target: Element,
  properties: readonly string[],
) {
  const from = getComputedStyle(element)
  const to = getComputedStyle(target)
  const start: Record<string, string> = {}
  const end: Record<string, string> = {}
  for (const property of properties) {
    const name = cssName(property)
    start[property] = from.getPropertyValue(name)
    end[property] = to.getPropertyValue(name)
  }
  return [start, end]
}

interface CardGeometry {
  left: number
  top: number
  width: number
  height: number
  transform: string
}

/**
 * Measure the border box around its transformed centre. Only rotation/scale
 * stays in `transform`; translation uses left/top plus the individual
 * `translate` property. This preserves tilt without scaling the inner layout.
 */
function measureCardGeometry(card: HTMLElement): CardGeometry {
  const rect = card.getBoundingClientRect()
  const style = getComputedStyle(card)
  const width = Number.parseFloat(style.width) || rect.width
  const height = Number.parseFloat(style.height) || rect.height
  let transform = 'none'
  if (style.transform !== 'none') {
    const matrix = new DOMMatrix(style.transform)
    if (matrix.a !== 1 || matrix.b !== 0 || matrix.c !== 0 || matrix.d !== 1) {
      transform = `matrix(${matrix.a}, ${matrix.b}, ${matrix.c}, ${matrix.d}, 0, 0)`
    }
  }
  return {
    left: rect.left + rect.width / 2 - width / 2,
    top: rect.top + rect.height / 2 - height / 2,
    width,
    height,
    transform,
  }
}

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

// A pulled card can cross the page edge; the root clip is applied by CSS so no
// instance needs to toggle document-level styles during a gesture.

interface FlipEntry {
  holder: HTMLDivElement
  clone: HTMLElement
  source: HTMLElement
  previousVisibility: string
  previousTransition: string
  previousOpacity: string
  started?: boolean
  animation?: Animation
  detailAnimations: Animation[]
  fade?: Animation
}

export function PhotoJournalGallery({ title, items, fallback: _fallback }: PhotoGalleryProps) {
  const [mode, setMode] = useState<ViewMode>('stack')
  const [index, setIndex] = useState(0)
  const [zoomImage, setZoomImage] = useState<LightboxImage | null>(null)
  const [exiting, setExiting] = useState<{ index: number; direction: 1 | -1; phase: 'pull' | 'settle' } | null>(null)
  const [entering, setEntering] = useState<{ index: number; phase: 'draw' | 'settle' } | null>(null)
  const galleryRef = useRef<HTMLDivElement>(null)
  const pileRef = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])
  const busyRef = useRef(false)
  const indexRef = useRef(0)
  const [pileHeight, setPileHeight] = useState<number | null>(null)
  const [ratios, setRatios] = useState<Record<number, number>>({})
  const ratiosRef = useRef<Record<number, number>>({})
  const pileWidthRef = useRef(0)
  const [loadedImages, setLoadedImages] = useState<Record<number, boolean>>({})
  const [variantErrors, setVariantErrors] = useState<Record<number, boolean>>({})
  const [enhanced, setEnhanced] = useState(false)
  const [modeSwitching, setModeSwitching] = useState(false)
  const modeTimerRef = useRef<number | undefined>(undefined)
  // Clones that fly between the pile and grid rectangles, avoiding a View
  // Transition snapshot of the full-resolution images.
  const flipRef = useRef<FlipEntry[]>([])
  const flipListenerControllerRef = useRef<AbortController | null>(null)
  const instanceId = useId()
  const transitionPrefix = `photo${instanceId.replace(/[^a-zA-Z0-9_-]/g, '')}`

  const total = items.length
  const busy = Boolean(exiting || entering)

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

  function finishFlip(entry: FlipEntry) {
    // The real card is already in its final state underneath the fading clone.
    // Restore its inline values with transitions still frozen, then cancel the
    // WAAPI fills so no second CSS opacity transition can start at handoff.
    entry.source.style.transition = 'none'
    entry.source.style.visibility = entry.previousVisibility
    entry.source.style.opacity = entry.previousOpacity
    entry.animation?.cancel()
    entry.fade?.cancel()
    for (const animation of entry.detailAnimations) animation.cancel()
    entry.clone.remove()
    const at = flipRef.current.indexOf(entry)
    if (at >= 0) flipRef.current.splice(at, 1)
    if (!flipRef.current.some((other) => other.holder === entry.holder)) entry.holder.remove()
    if (flipRef.current.length === 0) {
      flipListenerControllerRef.current?.abort()
      flipListenerControllerRef.current = null
    }
    // Commit the final visible/opacity state before re-enabling CSS motion.
    void entry.source.offsetWidth
    entry.source.style.transition = entry.previousTransition
  }

  function cleanupFlip() {
    flipListenerControllerRef.current?.abort()
    flipListenerControllerRef.current = null
    for (const entry of flipRef.current) {
      entry.source.style.transition = 'none'
      entry.source.style.visibility = entry.previousVisibility
      entry.source.style.opacity = entry.previousOpacity
      entry.animation?.cancel()
      entry.fade?.cancel()
      for (const animation of entry.detailAnimations) animation.cancel()
      entry.holder.remove()
      void entry.source.offsetWidth
      entry.source.style.transition = entry.previousTransition
    }
    flipRef.current = []
  }

  function prepareFlip() {
    cleanupFlip()
    const gallery = galleryRef.current
    if (!gallery) return
    const participants = [...gallery.querySelectorAll<HTMLElement>('.photo-card')]
      .filter((card) => (Number(card.dataset.index) - indexRef.current + total) % total < VISIBLE_PILE)
    // While a photo's intrinsic ratio is unknown the card is a placeholder and
    // will resize mid-flight; fall back to the plain container fade.
    for (const card of participants) {
      const image = card.querySelector('img')
      const cardIndex = Number(card.dataset.index)
      if (!ratios[cardIndex] || !image || !image.complete || image.naturalWidth === 0) return
    }
    const holder = document.createElement('div')
    holder.className = 'photo-gallery photo-flip-layer'
    holder.dataset.mode = mode
    holder.style.cssText = 'position:fixed;inset:0;width:auto;height:auto;margin:0;padding:0;pointer-events:none;z-index:60;'
    document.body.append(holder)

    for (const card of gallery.querySelectorAll<HTMLElement>('.photo-card')) {
      const cardIndex = Number(card.dataset.index)
      const offset = (cardIndex - indexRef.current + total) % total
      if (offset >= VISIBLE_PILE) continue
      const geometry = measureCardGeometry(card)
      if (geometry.width === 0 || geometry.height === 0) continue
      const clone = card.cloneNode(true) as HTMLElement
      clone.setAttribute('aria-hidden', 'true')
      for (const focusable of clone.querySelectorAll('button, [tabindex]')) focusable.setAttribute('tabindex', '-1')
      Object.assign(clone.style, {
        position: 'fixed',
        left: `${geometry.left}px`,
        top: `${geometry.top}px`,
        right: 'auto',
        bottom: 'auto',
        width: `${geometry.width}px`,
        height: `${geometry.height}px`,
        margin: '0',
        boxSizing: 'border-box',
        // Grid cards have no border style; solid lets the width morph paint.
        borderStyle: 'solid',
        transform: geometry.transform,
        transformOrigin: '50% 50%',
        transition: 'none',
        viewTransitionName: 'none',
        // Keep the pile's stacking order: the top card paints last.
        zIndex: String(VISIBLE_PILE - offset + 1),
        pointerEvents: 'none',
      })
      const cloneImage = clone.querySelector('img')
      if (cloneImage) cloneImage.style.borderStyle = 'solid'
      holder.append(clone)
      const previousVisibility = card.style.visibility
      const previousTransition = card.style.transition
      const previousOpacity = card.style.opacity
      // Freeze the card's own 520ms stack transform transition so the target
      // rectangle is its final position, not an intermediate frame.
      card.style.visibility = 'hidden'
      card.style.transition = 'none'
      flipRef.current.push({ holder, clone, source: card, previousVisibility, previousTransition, previousOpacity, detailAnimations: [] })
    }
    if (flipRef.current.length === 0) {
      holder.remove()
      return
    }
    // Fixed clones cannot follow a moving viewport. Restore the real layout
    // immediately instead of leaving a detached clone at stale coordinates.
    const controller = new AbortController()
    flipListenerControllerRef.current = controller
    window.addEventListener('scroll', cleanupFlip, { capture: true, passive: true, signal: controller.signal })
    window.addEventListener('resize', cleanupFlip, { passive: true, signal: controller.signal })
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
      if (!reducedMotion) prepareFlip()
      setMode(next)
      // Cheap crossfade for large galleries: one container animation instead
      // of a View Transition snapshot of every full-resolution image.
      setModeSwitching(true)
      window.clearTimeout(modeTimerRef.current)
      modeTimerRef.current = window.setTimeout(() => setModeSwitching(false), 220)
    }
  }

  useLayoutEffect(() => {
    for (const entry of [...flipRef.current]) {
      if (entry.started) continue
      entry.started = true
      const target = measureCardGeometry(entry.source)
      const from = measureCardGeometry(entry.clone)
      if (target.width === 0 || target.height === 0 || from.width === 0 || from.height === 0) {
        finishFlip(entry)
        continue
      }
      const [startFrame, endFrame] = morphKeyframes(entry.clone, entry.source, FRAME_PROPERTIES)
      entry.animation = entry.clone.animate(
        [
          {
            ...startFrame,
            translate: '0px 0px',
            width: `${from.width}px`,
            height: `${from.height}px`,
            transform: from.transform,
          },
          {
            ...endFrame,
            // Equivalent to left/top interpolation, but composited independently
            // of the local rotate/scale matrix and the layout-based size morph.
            translate: `${target.left - from.left}px ${target.top - from.top}px`,
            width: `${target.width}px`,
            height: `${target.height}px`,
            transform: target.transform,
          },
        ],
        {
          duration: FLIP_DURATION,
          easing: FLIP_EASING,
          // Stay at the destination while the clone fades over the real card.
          fill: 'forwards',
        },
      )

      const cloneImage = entry.clone.querySelector('img')
      const targetImage = entry.source.querySelector('img')
      if (cloneImage && targetImage) {
        entry.detailAnimations.push(cloneImage.animate(
          morphKeyframes(cloneImage, targetImage, IMAGE_MORPH_PROPERTIES),
          { duration: FLIP_DURATION, easing: FLIP_EASING, fill: 'forwards' },
        ))
      }
      const cloneCaption = entry.clone.querySelector('figcaption')
      const targetCaption = entry.source.querySelector('figcaption')
      if (cloneCaption && targetCaption) {
        entry.detailAnimations.push(cloneCaption.animate(
          morphKeyframes(cloneCaption, targetCaption, CAPTION_MORPH_PROPERTIES),
          { duration: FLIP_DURATION, easing: FLIP_EASING, fill: 'forwards' },
        ))
      }

      entry.animation.finished.then(() => {
        // Reveal the exact target underneath with its transitions still frozen.
        // Only the clone layer needs to fade; fading the source as well caused
        // a second opacity transition and a visible flash at cleanup.
        entry.source.style.visibility = entry.previousVisibility
        entry.source.style.opacity = entry.previousOpacity
        // Fade the whole clone layer as one composite. Fading each clone
        // independently makes the top photo transparent to the other moving
        // clones first, so a lower photo briefly ghosts through the top one.
        entry.fade = flipRef.current.find((other) => other.holder === entry.holder && other.fade)?.fade
          ?? entry.holder.animate(
            [{ opacity: '1' }, { opacity: '0' }],
            { duration: 140, easing: 'ease-out', fill: 'forwards' },
          )
        return entry.fade.finished
      }).then(() => finishFlip(entry)).catch(() => {})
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

  useEffect(() => {
    ratiosRef.current = ratios
  }, [ratios])

  useEffect(() => () => {
    for (const timer of timers.current) window.clearTimeout(timer)
    timers.current = []
    window.clearTimeout(modeTimerRef.current)
    cleanupFlip()
    busyRef.current = false
  }, [])

  // Learn every photo's ratio from the container header, not from decoded
  // pixels, so the pile height is known before the first flip.
  useEffect(() => {
    if (items.length === 0 || typeof fetch !== 'function') return
    const controller = new AbortController()
    const ratioHolder = ratiosRef.current
    const queue = items
      .map((item, i) => ({ i, item }))
      .filter(({ i }) => !ratioHolder[i])
    let cursor = 0
    const worker = async () => {
      while (cursor < queue.length) {
        const entry = queue[cursor++]
        if (!entry) continue
        const url = galleryImageSrcSet(entry.item.src)?.split(' ')[0] ?? entry.item.src
        const ratio = await fetchImageRatio(url, controller.signal)
        if (controller.signal.aborted) return
        if (!ratio || !Number.isFinite(ratio) || ratio <= 0) continue
        setRatios((previous) => (
          previous[entry.i] === ratio ? previous : { ...previous, [entry.i]: ratio }
        ))
      }
    }
    void Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker))
    return () => controller.abort()
    // Ratios are only prefetched once per gallery; later updates are internal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items])

  // Reserve one fixed height for the pile: the tallest photo the gallery can
  // show, including its frame and caption. Deriving it from every known ratio
  // (not only the mounted cards) stops the area from shrinking mid-browse,
  // which moved the page under the reader on mobile.
  useEffect(() => {
    const pile = pileRef.current
    if (!pile || mode !== 'stack') return

    function measure() {
      const currentPile = pileRef.current
      if (!currentPile) return
      const cards = Array.from(currentPile.querySelectorAll<HTMLElement>('.photo-card'))
      if (cards.length === 0) return
      const pileWidth = currentPile.clientWidth
      if (pileWidth === 0) return
      const known = Object.entries(ratiosRef.current)
        .filter(([index]) => Number(index) < total)
        .map(([, value]) => value)
        .filter((value) => value > 0)
      const fallback = known.length > 0 ? Math.max(...known) : 0.75
      let tallest = 0
      for (const card of cards) {
        const ratio = ratiosRef.current[Number(card.dataset.index)] ?? fallback
        const style = getComputedStyle(card)
        const border = (Number.parseFloat(style.borderTopWidth) || 0) * 2
        const padding = (Number.parseFloat(style.paddingTop) || 0) * 2
        const cardWidth = pileWidth * framedPhotoScale(ratio)
        const imageHeight = Math.max(0, cardWidth - border - padding) * ratio
        const caption = card.querySelector('figcaption')
        const captionStyle = caption ? getComputedStyle(caption) : null
        const captionHeight = caption
          ? caption.offsetHeight + (Number.parseFloat(captionStyle?.marginTop ?? '0') || 0)
          : 0
        tallest = Math.max(tallest, imageHeight + border + padding + captionHeight)
      }
      if (tallest <= 0) return
      const next = Math.ceil(tallest)
      const widthChanged = pileWidthRef.current !== pileWidth
      pileWidthRef.current = pileWidth
      // Grow only. An unknown ratio is estimated conservatively, and shrinking
      // later would shift everything below the gallery.
      setPileHeight((previous) => (previous === null || widthChanged ? next : Math.max(previous, next)))
    }

    measure()
    if (typeof ResizeObserver !== 'function') return
    const observer = new ResizeObserver(() => {
      const width = pileRef.current?.clientWidth ?? 0
      if (width !== pileWidthRef.current) measure()
    })
    observer.observe(pile)
    return () => observer.disconnect()
  }, [mode, ratios, total])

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
      {total <= MAX_VIEW_TRANSITION_ITEMS ? <style>{items.map((_, i) => {
        const offset = (i - index + total) % total
        return `::view-transition-group(${transitionPrefix}-card-${i}){z-index:${total - offset};}`
      }).join('')}</style> : null}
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
          // window hold gallery images. Grid mode still lazy-loads.
          const shouldLoadImage = mode === 'grid' || offset < VISIBLE_PILE + 2 || isExiting || isEntering
          const srcSet = variantErrors[i] ? undefined : galleryImageSrcSet(item.src)
          const ratio = ratios[i]
          const photoScale = framedPhotoScale(ratio ?? 1)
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
                  // Fade the finished photo out while it slides back to the
                  // bottom of the pile instead of hiding it in one frame.
                  opacity: visible || pulled || isEntering ? '1' : '0',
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
                    srcSet={srcSet}
                    sizes={srcSet ? GALLERY_IMAGE_SIZES : undefined}
                    alt={item.alt}
                    loading="lazy"
                    decoding="async"
                    className={loadedImages[i] ? 'is-loaded' : undefined}
                    style={{
                      // Keep the known intrinsic ratio across mode remounts;
                      // only unknown images use the generic 4:3 placeholder.
                      aspectRatio: ratio ? `${1 / ratio}` : undefined,
                      ...(mode === 'stack'
                        ? { '--photo-load-delay': `${Math.min(offset, VISIBLE_PILE - 1) * 45}ms` } as CSSProperties
                        : {}),
                    }}
                    ref={(node) => {
                      // A derivative can fail before hydration attaches onError.
                      if (node?.complete && node.naturalWidth === 0 && node.srcset && node.currentSrc !== item.src) {
                        setVariantErrors((previous) => (
                          previous[i] ? previous : { ...previous, [i]: true }
                        ))
                      }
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
                    onError={(event) => {
                      const image = event.currentTarget
                      // A missing derivative must never hide the original photo.
                      if (image.srcset && image.currentSrc !== item.src) {
                        setVariantErrors((previous) => (
                          previous[i] ? previous : { ...previous, [i]: true }
                        ))
                      }
                      markImageLoaded(i)
                    }}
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
