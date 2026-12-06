'use client'

import { useEffect, useRef, useState } from 'react'
import type { GalleryItem } from '@northframe/ui/directives'

interface PhotoGalleryProps {
  title: string
  items: GalleryItem[]
  fallback: string
}

type ViewMode = 'grid' | 'stack'

export function PhotoJournalGallery({ title, items, fallback: _fallback }: PhotoGalleryProps) {
  const [mode, setMode] = useState<ViewMode>('grid')
  const [index, setIndex] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const scrollYRef = useRef(0)

  const current = items[Math.min(index, Math.max(items.length - 1, 0))]!

  function step(delta: number) {
    setIndex((value) => (value + delta + items.length) % items.length)
  }

  function openZoom(i: number) {
    setIndex(i)
    setZoomed(true)
  }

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
  }, [mode, zoomed, items.length])

  if (items.length === 0) {
    return (
      <div className="nf-gallery nf-gallery--empty">
        {title ? <p className="nf-gallery-title">{title}</p> : null}
        <p>{_fallback}</p>
      </div>
    )
  }

  return (
    <div className="photo-gallery" data-mode={mode}>
      <div className="photo-gallery-head">
        {title ? <p className="nf-gallery-title">{title}</p> : null}
        <div className="photo-gallery-switch" role="group" aria-label="照片查看方式">
          <button type="button" aria-pressed={mode === 'grid'} onClick={() => setMode('grid')}>平铺</button>
          <button type="button" aria-pressed={mode === 'stack'} onClick={() => setMode('stack')}>翻阅</button>
        </div>
      </div>

      {mode === 'grid' ? (
        <div className="nf-gallery-grid">
          {items.map((item, i) => (
            <figure key={`${item.src}-${i}`}>
              <button type="button" className="photo-zoom-trigger" onClick={() => openZoom(i)} aria-label={`放大查看：${item.caption || item.alt}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.src} alt={item.alt} loading="lazy" decoding="async" />
              </button>
              {item.caption || item.alt ? <figcaption>{item.caption || item.alt}</figcaption> : null}
            </figure>
          ))}
        </div>
      ) : (
        <div className="polaroid-stage">
          <div className="polaroid-stack" aria-live="polite">
            {items.slice(index + 1, index + 3).map((item, i) => (
              <div key={`${item.src}-back`} className={`polaroid-card polaroid-card--back-${i + 1}`} aria-hidden="true">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.src} alt="" />
              </div>
            ))}
            <figure className="polaroid-card polaroid-card--front">
              <button type="button" className="photo-zoom-trigger" onClick={() => openZoom(index)} aria-label="放大查看当前照片">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={current.src} alt={current.alt} />
              </button>
              <figcaption>{current.caption || current.alt}</figcaption>
            </figure>
          </div>
          <div className="polaroid-controls">
            <button type="button" onClick={() => step(-1)} aria-label="上一张">←</button>
            <span>{String(index + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}</span>
            <button type="button" onClick={() => step(1)} aria-label="下一张">→</button>
          </div>
        </div>
      )}

      <dialog ref={dialogRef} className="photo-lightbox" onCancel={() => setZoomed(false)} onClose={() => setZoomed(false)}>
        <button type="button" className="photo-lightbox-close" onClick={() => setZoomed(false)} aria-label="关闭放大图">×</button>
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={current.src} alt={current.alt} />
          <figcaption>
            <span>{current.caption || current.alt}</span>
            <span>{String(index + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}</span>
          </figcaption>
        </figure>
        <div className="photo-lightbox-controls">
          <button type="button" onClick={() => step(-1)} aria-label="上一张">← 上一张</button>
          <button type="button" onClick={() => step(1)} aria-label="下一张">下一张 →</button>
        </div>
      </dialog>
    </div>
  )
}
