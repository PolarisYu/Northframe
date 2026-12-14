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
  const [limit, setLimit] = useState(60)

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
