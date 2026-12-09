'use client'

import { useEffect, useRef, useState } from 'react'

export interface LightboxImage {
  src: string
  alt: string
}

const MIN_SCALE = 1
const MAX_SCALE = 8

/** Full-viewport photo viewer: blurred backdrop, contained photo, wheel zoom, Esc to exit. */
export function ImageLightbox({ image, onClose, label = '图片查看器' }: {
  image: LightboxImage | null
  onClose: () => void
  label?: string
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!image) {
      if (dialog.open) dialog.close()
      return
    }
    setScale(1)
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
      setScale((value) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, value * factor)))
    }
    dialog.addEventListener('wheel', onWheel, { passive: false })
    return () => dialog.removeEventListener('wheel', onWheel)
  }, [image])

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
          className="image-lightbox-photo"
          src={image.src}
          alt={image.alt}
          draggable={false}
          style={{ transform: `scale(${scale})` }}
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
