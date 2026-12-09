'use client'

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

export interface LightboxImage {
  src: string
  alt: string
}

const MIN_SCALE = 1
const MAX_SCALE = 8

interface View {
  scale: number
  x: number
  y: number
}

const INITIAL_VIEW: View = { scale: 1, x: 0, y: 0 }

function clampPan(value: number, scale: number, size: number) {
  const limit = Math.max(0, (size * (scale - 1)) / 2)
  return Math.min(limit, Math.max(-limit, value))
}

/** Full-viewport photo viewer: blurred backdrop, contained photo, wheel zoom, drag pan, Esc to exit. */
export function ImageLightbox({ image, onClose, label = '图片查看器' }: {
  image: LightboxImage | null
  onClose: () => void
  label?: string
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null)
  const [view, setView] = useState<View>(INITIAL_VIEW)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!image) {
      if (dialog.open) dialog.close()
      return
    }
    dragRef.current = null
    setDragging(false)
    setView(INITIAL_VIEW)
    if (!dialog.open) dialog.showModal()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [image])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !image) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const factor = Math.exp(-event.deltaY * 0.0015)
      setView((current) => {
        const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, current.scale * factor))
        return {
          scale,
          x: clampPan(current.x, scale, window.innerWidth),
          y: clampPan(current.y, scale, window.innerHeight),
        }
      })
    }
    dialog.addEventListener('wheel', onWheel, { passive: false })
    return () => dialog.removeEventListener('wheel', onWheel)
  }, [image])

  function onPointerDown(event: ReactPointerEvent<HTMLImageElement>) {
    if (event.button !== 0 || view.scale <= MIN_SCALE) return
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Synthetic or already-released pointers cannot be captured; dragging still works.
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: view.x,
      originY: view.y,
    }
    setDragging(true)
  }

  function onPointerMove(event: ReactPointerEvent<HTMLImageElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    setView((current) => ({
      ...current,
      x: clampPan(drag.originX + event.clientX - drag.startX, current.scale, window.innerWidth),
      y: clampPan(drag.originY + event.clientY - drag.startY, current.scale, window.innerHeight),
    }))
  }

  function onPointerEnd(event: ReactPointerEvent<HTMLImageElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    dragRef.current = null
    setDragging(false)
  }

  return (
    <dialog
      ref={dialogRef}
      className="image-lightbox"
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="image-lightbox-backdrop" onClick={onClose} aria-hidden="true" />
      <button type="button" className="image-lightbox-close" onClick={onClose} aria-label="关闭放大图">×</button>
      {image ? (
        <img
          className={`image-lightbox-photo${view.scale > MIN_SCALE ? ' is-zoomed' : ''}${dragging ? ' is-dragging' : ''}`}
          src={image.src}
          alt={image.alt}
          draggable={false}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        />
      ) : null}
    </dialog>
  )
}

/** Delegated click-to-zoom for every article image outside the Photo Journal gallery. */
export function ImageZoom() {
  const [image, setImage] = useState<LightboxImage | null>(null)

  useEffect(() => {
    document.body.classList.add('has-image-zoom')
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const target = event.target
      if (!(target instanceof Element)) return
      const imageElement = target.closest('img')
      if (!imageElement) return
      if (!imageElement.closest('.prose, .photo-cover')) return
      if (imageElement.closest('.photo-gallery, a')) return
      event.preventDefault()
      setImage({ src: imageElement.currentSrc || imageElement.src, alt: imageElement.alt })
    }
    document.addEventListener('click', onClick)
    return () => {
      document.body.classList.remove('has-image-zoom')
      document.removeEventListener('click', onClick)
    }
  }, [])

  return <ImageLightbox image={image} onClose={() => setImage(null)} />
}
