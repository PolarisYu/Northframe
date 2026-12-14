import { useEffect, useRef, useState } from 'react'
import { listMediaLibrary, type MediaLibraryItem } from './auth'

/** Simple media library dialog used by the cover field. */
export function MediaPicker({
  onPick,
  onClose,
}: {
  onPick: (url: string) => void
  onClose: () => void
}) {
  const [items, setItems] = useState<MediaLibraryItem[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(60)
  const dialogRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    searchRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      ) ?? []).filter((element) => element.getClientRects().length > 0)
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (!first || !last) return
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [onClose])

  useEffect(() => {
    let active = true
    listMediaLibrary()
      .then((media) => { if (active) setItems(media) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : '无法读取媒体库') })
    return () => { active = false }
  }, [])

  const filtered = (items ?? []).filter((item) => !query || item.url.toLowerCase().includes(query.toLowerCase()))
  // Hundreds of migrated photos would otherwise mount at once and stall the page.
  const visible = filtered.slice(0, limit)
  const remaining = filtered.length - visible.length

  return (
    <div ref={dialogRef} className="media-picker" role="dialog" aria-modal="true" aria-label="选择媒体">
      <header className="media-picker-head">
        <strong>媒体库</strong>
        <span>{visible.length} / {items?.length ?? 0}</span>
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="按文件名筛选…"
          aria-label="筛选媒体"
        />
        <button type="button" onClick={onClose}>关闭</button>
      </header>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {!items && !error ? <p className="panel-note">正在读取媒体…</p> : null}
      <div className="media-picker-grid">
        {visible.map((item) => (
          <button
            key={item.url}
            type="button"
            className="media-picker-item"
            onClick={() => onPick(item.url)}
            title={item.url}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.preview} alt="" loading="lazy" decoding="async" />
          </button>
        ))}
      </div>
      {items && filtered.length === 0 ? <p className="panel-note">没有匹配的媒体。</p> : null}
      {remaining > 0 ? (
        <div className="media-picker-more">
          <button type="button" onClick={() => setLimit((current) => current + 120)}>
            加载更多（还有 {remaining} 张）
          </button>
        </div>
      ) : null}
    </div>
  )
}
