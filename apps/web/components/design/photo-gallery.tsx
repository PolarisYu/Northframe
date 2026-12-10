'use client'

import { useEffect, useRef, useState } from 'react'
import type { DemoPhoto } from './fixtures'

export function PhotoGallery({ photos }: { photos: DemoPhoto[] }) {
  const [selected, setSelected] = useState<number | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (selected === null) {
      if (dialog.open) dialog.close()
      return
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (!dialog.open) dialog.showModal()
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [selected])

  const active = selected === null ? null : photos[selected]

  return (
    <>
      <div className="photo-grid">
        {photos.map((photo, index) => (
          <figure className={`photo-tile photo-${photo.orientation}`} key={photo.src}>
            <button type="button" onClick={() => setSelected(index)} aria-label={`全屏查看：${photo.title}`}>
              <img src={photo.src} alt={photo.alt} loading={index === 0 ? 'eager' : 'lazy'} />
              <span className="photo-expand" aria-hidden="true">［］</span>
            </button>
            <figcaption>
              <span>{String(index + 1).padStart(2, '0')} / {photo.title}</span>
              <p>{photo.caption}</p>
            </figcaption>
          </figure>
        ))}
      </div>

      <dialog
        className="photo-dialog"
        ref={dialogRef}
        aria-label={active ? `照片浏览：${active.title}` : '照片浏览'}
        onClose={() => setSelected(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setSelected(null)
        }}
        onKeyDown={(event) => {
          if (selected === null) return
          if (event.key === 'ArrowLeft') {
            event.preventDefault()
            setSelected((selected - 1 + photos.length) % photos.length)
          }
          if (event.key === 'ArrowRight') {
            event.preventDefault()
            setSelected((selected + 1) % photos.length)
          }
        }}
      >
        {active ? (
          <div className="photo-dialog-inner">
            <div className="photo-dialog-toolbar">
              <span>{String((selected ?? 0) + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')}</span>
              <button type="button" onClick={() => setSelected(null)}>关闭 ×</button>
            </div>
            <div className="photo-dialog-stage">
              <button type="button" onClick={() => setSelected(((selected ?? 0) - 1 + photos.length) % photos.length)} aria-label="上一张">&lt;</button>
              <img src={active.src} alt={active.alt} />
              <button type="button" onClick={() => setSelected(((selected ?? 0) + 1) % photos.length)} aria-label="下一张">&gt;</button>
            </div>
            <p>{active.caption}</p>
          </div>
        ) : null}
      </dialog>
    </>
  )
}
