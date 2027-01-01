import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  deleteMediaLibrary,
  fetchMediaLibrary,
  fetchMediaLibraryInfo,
  fetchMediaLibraryUsage,
  saveMediaLibraryMetadata,
  uploadMedia,
  uploadPrivateMedia,
  type MediaLibraryDetail,
  type MediaLibraryItem,
  type MediaLibraryListing,
  type MediaLibraryStore,
  type MediaLibraryUsage,
} from './auth'
import {
  filterMediaItems,
  formatBytes,
  mediaFileName,
  mediaHtml,
  mediaMarkdown,
  sortMediaItems,
  type MediaSort,
} from './media-format'
import { useToast } from './toast'

const SORTS: Array<{ id: MediaSort; label: string }> = [
  { id: 'recent', label: '最近修改' },
  { id: 'size', label: '文件大小' },
  { id: 'name', label: '文件名' },
]

export function MediaPanel({ csrfToken }: { csrfToken: string }) {
  const toast = useToast()
  const [store, setStore] = useState<MediaLibraryStore>('public')
  const [listing, setListing] = useState<MediaLibraryListing | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<MediaSort>('recent')
  const [limit, setLimit] = useState(60)
  const [selected, setSelected] = useState<MediaLibraryItem | null>(null)
  const [detail, setDetail] = useState<MediaLibraryDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [alt, setAlt] = useState('')
  const [caption, setCaption] = useState('')
  const [metadataBusy, setMetadataBusy] = useState(false)
  const [usage, setUsage] = useState<MediaLibraryUsage | null>(null)
  const [scanning, setScanning] = useState(false)
  const [orphanOnly, setOrphanOnly] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState('')
  const [dragging, setDragging] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmCleanup, setConfirmCleanup] = useState(false)
  const fileInput = useRef<HTMLInputElement | null>(null)
  const loadSeq = useRef(0)

  const load = useCallback(async (target: MediaLibraryStore = store) => {
    const seq = ++loadSeq.current
    setError('')
    try {
      const next = await fetchMediaLibrary(target)
      if (seq !== loadSeq.current) return
      setListing(next)
      setSelected((current) => {
        if (!current) return null
        return next.items.find((item) => item.url === current.url) ?? null
      })
    } catch (reason) {
      if (seq !== loadSeq.current) return
      setError(reason instanceof Error ? reason.message : '无法读取媒体库')
    }
  }, [store])

  useEffect(() => {
    void load(store)
  }, [load, store])

  useEffect(() => {
    setLimit(60)
  }, [query, sort, orphanOnly, store])

  const orphanSet = useMemo(() => new Set(usage?.orphans ?? []), [usage])
  const filtered = useMemo(
    () => sortMediaItems(filterMediaItems(listing?.items ?? [], query, orphanOnly, orphanSet), sort),
    [listing, query, orphanOnly, orphanSet, sort],
  )
  const visible = filtered.slice(0, limit)
  const remaining = filtered.length - visible.length

  function switchStore(next: MediaLibraryStore) {
    if (next === store) return
    setStore(next)
    setSelected(null)
    setDetail(null)
    setUsage(null)
    setOrphanOnly(false)
    setQuery('')
    setError('')
  }

  async function selectItem(item: MediaLibraryItem) {
    setSelected(item)
    setDetail(null)
    setAlt(item.alt)
    setCaption(item.caption)
    setConfirmDelete(false)
    setDetailLoading(true)
    setError('')
    try {
      const next = await fetchMediaLibraryInfo(store, item.url)
      setDetail(next)
      setAlt(next.alt)
      setCaption(next.caption)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法读取媒体详情')
    } finally {
      setDetailLoading(false)
    }
  }

  async function uploadFiles(files: File[]) {
    const images = files.filter((file) => file.type.startsWith('image/'))
    if (images.length === 0) {
      toast.error({ title: '无法上传', message: '请选择图片文件。' })
      return
    }
    if (images.length > 20) {
      toast.error({ title: '无法上传', message: '一次最多上传 20 张图片。' })
      return
    }
    setUploading(true)
    setError('')
    const failures: string[] = []
    let uploaded = 0
    try {
      for (const [index, file] of images.entries()) {
        setUploadProgress(`${index + 1} / ${images.length} · ${file.name}`)
        try {
          if (store === 'private') await uploadPrivateMedia(file, csrfToken)
          else await uploadMedia(file, csrfToken)
          uploaded += 1
        } catch (reason) {
          failures.push(`${file.name}: ${reason instanceof Error ? reason.message : '上传失败'}`)
        }
      }
    } finally {
      setUploading(false)
      setUploadProgress('')
      setUsage(null)
      await load(store)
    }
    if (failures.length > 0 && uploaded === 0) {
      toast.error({
        title: '图片上传失败',
        message: `${failures.length} 张上传失败：${failures.slice(0, 3).join('；')}`,
      })
    } else if (failures.length > 0) {
      toast.warning({
        title: '部分图片上传失败',
        message: `已上传 ${uploaded} 张；${failures.length} 张失败：${failures.slice(0, 3).join('；')}`,
        duration: 8000,
      })
    } else {
      toast.success({ title: '图片已上传', message: `已上传 ${uploaded} 张图片。` })
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast.success({ title: '已复制', message: `已复制${label}。` })
    } catch {
      toast.error({ title: '复制失败', message: '浏览器拒绝写入剪贴板，请手动复制。' })
    }
  }

  async function saveMetadata() {
    if (!selected || metadataBusy) return
    setMetadataBusy(true)
    setError('')
    try {
      const saved = await saveMediaLibraryMetadata(store, selected.url, alt, caption, csrfToken)
      toast.success({ title: '说明已保存', message: mediaFileName(selected.url) })
      setDetail((current) => (current ? { ...current, ...saved } : current))
      setListing((current) => (current ? {
        ...current,
        items: current.items.map((item) => (item.url === selected.url ? { ...item, ...saved } : item)),
      } : current))
      setSelected((current) => (current ? { ...current, ...saved } : current))
    } catch (reason) {
      toast.error({
        title: '保存说明失败',
        message: reason instanceof Error ? reason.message : '保存说明失败',
      })
    } finally {
      setMetadataBusy(false)
    }
  }

  async function scanUsage() {
    if (scanning) return
    setScanning(true)
    setError('')
    try {
      const next = await fetchMediaLibraryUsage(store)
      setUsage(next)
      setOrphanOnly(false)
      toast.info({
        title: '引用扫描完成',
        message: `已扫描 ${next.total} 项，其中 ${next.orphanCount} 项没有内容引用。`,
      })
    } catch (reason) {
      toast.error({
        title: '引用扫描失败',
        message: reason instanceof Error ? reason.message : '引用扫描失败',
      })
    } finally {
      setScanning(false)
    }
  }

  async function removeSelected() {
    if (!selected || deleting) return
    setDeleting(true)
    setError('')
    try {
      const result = await deleteMediaLibrary(store, [selected.url], csrfToken)
      if (result.deleted.length > 0) {
        const name = mediaFileName(selected.url)
        toast.success({ title: '文件已删除', message: name })
        setSelected(null)
        setDetail(null)
        setUsage(null)
        await load(store)
      } else {
        const skip = result.skipped[0]
        if (skip?.reason === 'referenced') {
          const places = (skip.references ?? []).map((reference) => `${reference.store}/${reference.file}`)
          toast.error({
            title: '文件仍被引用',
            message: `不能删除：${places.slice(0, 5).join('、')}`,
          })
        } else {
          toast.error({
            title: '删除未完成',
            message: `原因：${skip?.reason ?? '未知原因'}`,
          })
        }
      }
    } catch (reason) {
      toast.error({
        title: '删除失败',
        message: reason instanceof Error ? reason.message : '删除失败',
      })
    } finally {
      setDeleting(false)
      setConfirmDelete(false)
    }
  }

  async function cleanupOrphans() {
    if (!usage || usage.orphanCount === 0 || deleting) return
    setConfirmCleanup(false)
    setDeleting(true)
    setError('')
    const deleted: string[] = []
    const blocked: string[] = []
    try {
      for (let index = 0; index < usage.orphans.length; index += 100) {
        const chunk = usage.orphans.slice(index, index + 100)
        const result = await deleteMediaLibrary(store, chunk, csrfToken)
        deleted.push(...result.deleted)
        blocked.push(...result.skipped.map((skip) => `${skip.url}（${skip.reason}）`))
      }
      setUsage(null)
      if (deleted.length > 0) {
        toast.success({ title: '未引用文件已清理', message: `已清理 ${deleted.length} 个文件。` })
      }
      if (blocked.length > 0) {
        toast.error({
          title: '部分文件未删除',
          message: `有 ${blocked.length} 个文件未删除：${blocked.slice(0, 3).join('；')}`,
        })
      }
      setSelected(null)
      setDetail(null)
      await load(store)
    } catch (reason) {
      toast.error({
        title: '清理失败',
        message: reason instanceof Error ? reason.message : '清理失败',
      })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="console-main media-page">
      <header className="media-page-head">
        <div>
          <p className="eyebrow">MEDIA / LIBRARY</p>
          <h1>{store === 'private' ? '私有媒体' : '媒体库'}</h1>
        </div>
        <div className="media-page-stats">
          <span><strong>{listing?.items.length ?? '—'}</strong> 项</span>
          <span><strong>{listing ? formatBytes(listing.totalBytes) : '—'}</strong> 存储</span>
        </div>
      </header>

      <div className="media-store-tabs" role="tablist" aria-label="媒体存储">
        <button
          type="button"
          role="tab"
          aria-selected={store === 'public'}
          onClick={() => switchStore('public')}
        >
          公开图床
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={store === 'private'}
          onClick={() => switchStore('private')}
        >
          私有媒体
        </button>
      </div>

      {store === 'private' ? (
        <p className="media-store-note">
          私有媒体只在带密码的文章内按授权访问；这里管理源文件，复制出的 URL 供文章 Markdown 使用。
        </p>
      ) : null}

      {error ? <p className="form-error" role="alert">{error}</p> : null}

      <div
        className="media-upload"
        data-dragging={dragging}
        onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          void uploadFiles(Array.from(event.dataTransfer.files ?? []))
        }}
      >
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
          multiple
          hidden
          onChange={(event) => {
            const files = Array.from(event.target.files ?? [])
            event.target.value = ''
            void uploadFiles(files)
          }}
        />
        <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading}>
          选择图片
        </button>
        <div>
          <strong>{uploading ? '正在上传…' : '拖拽图片到这里上传'}</strong>
          <span>{uploading ? uploadProgress : '一次最多 20 张，单张不超过 12 MiB，统一转为 WebP'}</span>
        </div>
      </div>

      <div className="media-toolbar">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="按文件名、alt 或说明筛选…"
          aria-label="筛选媒体"
        />
        <select value={sort} onChange={(event) => setSort(event.target.value as MediaSort)} aria-label="排序">
          {SORTS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
        <button type="button" onClick={() => void scanUsage()} disabled={scanning}>
          {scanning ? '扫描中…' : '扫描引用'}
        </button>
        {usage ? (
          <label className="media-orphan-toggle">
            <input
              type="checkbox"
              checked={orphanOnly}
              onChange={(event) => setOrphanOnly(event.target.checked)}
            />
            只看未引用（{usage.orphanCount}）
          </label>
        ) : null}
        {usage && usage.orphanCount > 0 ? (
          confirmCleanup ? (
            <span className="media-cleanup-confirm">
              <span>确认删除 {usage.orphanCount} 个未引用文件？</span>
              <button type="button" className="is-danger" onClick={() => void cleanupOrphans()} disabled={deleting}>
                确认清理
              </button>
              <button type="button" onClick={() => setConfirmCleanup(false)}>取消</button>
            </span>
          ) : (
            <button type="button" className="is-danger" onClick={() => setConfirmCleanup(true)} disabled={deleting}>
              清理未引用
            </button>
          )
        ) : null}
      </div>

      <div className="media-page-layout">
        <div>
          {!listing && !error ? <p className="panel-note">正在读取媒体…</p> : null}
          {listing && filtered.length === 0 ? (
            <p className="panel-note">{query ? '没有匹配的媒体。' : orphanOnly ? '没有未引用文件。' : '媒体库还是空的。'}</p>
          ) : null}
          <div className="media-grid">
            {visible.map((item) => (
              <button
                key={item.url}
                type="button"
                className={selected?.url === item.url ? 'media-card is-selected' : 'media-card'}
                aria-pressed={selected?.url === item.url}
                onClick={() => void selectItem(item)}
                title={item.url}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.preview} alt="" loading="lazy" decoding="async" />
                <span className="media-card-name">{mediaFileName(item.url)}</span>
                <span className="media-card-meta">
                  {formatBytes(item.bytes)}
                  {orphanSet.has(item.url) ? ' · 未引用' : ''}
                </span>
              </button>
            ))}
          </div>
          {remaining > 0 ? (
            <div className="media-more">
              <button type="button" onClick={() => setLimit((current) => current + 60)}>
                加载更多（还有 {remaining} 张）
              </button>
            </div>
          ) : null}
        </div>

        <aside className="media-detail" aria-label="媒体详情">
          {!selected ? (
            <div className="media-detail-empty">
              <p className="eyebrow">DETAIL</p>
              <p>选择一张图片查看尺寸、引用位置，并编辑 alt 与说明。</p>
            </div>
          ) : (
            <>
              <header className="media-detail-head">
                <strong>{mediaFileName(selected.url)}</strong>
                <button type="button" onClick={() => { setSelected(null); setDetail(null); setConfirmDelete(false) }}>关闭</button>
              </header>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="media-detail-image" src={selected.preview} alt={alt} />

              <dl className="media-detail-facts">
                <div><dt>大小</dt><dd>{formatBytes(selected.bytes)}</dd></div>
                <div><dt>尺寸</dt><dd>{detail?.width && detail.height ? `${detail.width} × ${detail.height}` : detailLoading ? '读取中…' : '—'}</dd></div>
                <div><dt>修改</dt><dd>{new Date(selected.modifiedAt).toLocaleString('zh-CN')}</dd></div>
              </dl>

              <label className="media-detail-field">
                <span>URL</span>
                <div className="media-detail-copy">
                  <input value={selected.url} readOnly onFocus={(event) => event.target.select()} />
                  <button type="button" onClick={() => void copy(selected.url, ' URL')}>复制</button>
                </div>
              </label>

              <div className="media-copy-actions">
                <button type="button" onClick={() => void copy(mediaMarkdown(selected, detail), ' Markdown')}>复制 Markdown</button>
                <button type="button" onClick={() => void copy(mediaHtml(selected, detail), ' HTML')}>复制 HTML</button>
              </div>

              <label className="media-detail-field">
                <span>Alt 文本 · {alt.length} / 300</span>
                <input
                  value={alt}
                  maxLength={300}
                  placeholder={mediaFileName(selected.url)}
                  onChange={(event) => setAlt(event.target.value)}
                />
              </label>
              <label className="media-detail-field">
                <span>说明 caption · {caption.length} / 1000</span>
                <textarea
                  rows={3}
                  value={caption}
                  maxLength={1000}
                  placeholder="给这张图一句说明，复制 Markdown 时会用作 alt 的后备文本。"
                  onChange={(event) => setCaption(event.target.value)}
                />
              </label>
              <button type="button" className="media-save-meta" onClick={() => void saveMetadata()} disabled={metadataBusy}>
                {metadataBusy ? '保存中…' : '保存说明'}
              </button>

              <section className="media-references">
                <h2>引用位置</h2>
                {detailLoading ? <p className="panel-note">正在扫描引用…</p> : null}
                {!detailLoading && detail && detail.references.length === 0 ? (
                  <p className="panel-note">没有被任何文章或草稿引用。</p>
                ) : null}
                {!detailLoading && detail && detail.references.length > 0 ? (
                  <ul>
                    {detail.references.map((reference) => (
                      <li key={`${reference.store}/${reference.file}`}>
                        <span>{reference.store}</span>
                        <code>{reference.file}</code>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>

              <section className="media-detail-danger">
                {confirmDelete ? (
                  <div className="media-detail-confirm">
                    <span>确认删除这个文件？</span>
                    <button type="button" onClick={() => void removeSelected()} disabled={deleting}>
                      {deleting ? '删除中…' : '确认删除'}
                    </button>
                    <button type="button" onClick={() => setConfirmDelete(false)}>取消</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setConfirmDelete(true)}>删除这个文件</button>
                )}
                <p>仍被文章或草稿引用的文件会被服务器拒绝删除。</p>
              </section>
            </>
          )}
        </aside>
      </div>
    </section>
  )
}
