import { useEffect, useState } from 'react'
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

  useEffect(() => {
    let active = true
    listMediaLibrary()
      .then((media) => { if (active) setItems(media) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : '无法读取媒体库') })
    return () => { active = false }
  }, [])

  const visible = (items ?? []).filter((item) => !query || item.url.toLowerCase().includes(query.toLowerCase()))

  return (
    <div className="media-picker" role="dialog" aria-label="选择媒体">
      <header className="media-picker-head">
        <strong>媒体库</strong>
        <span>{visible.length} / {items?.length ?? 0}</span>
        <input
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
            <img src={item.url} alt="" loading="lazy" decoding="async" />
          </button>
        ))}
      </div>
      {items && visible.length === 0 ? <p className="panel-note">没有匹配的媒体。</p> : null}
    </div>
  )
}
