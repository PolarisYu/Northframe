import { useCallback, useEffect, useState } from 'react'
import {
  createBackup,
  deleteBackup,
  fetchBackups,
  restoreBackup,
  verifyBackup,
  type BackupManifest,
  type BackupScheduleInfo,
} from './auth'
import { formatBytes } from './media-format'
import { useToast } from './toast'

const TRIGGER_LABELS: Record<NonNullable<BackupManifest['trigger']>, string> = {
  manual: '手动',
  scheduled: '自动',
  safety: '恢复前安全备份',
}

export function BackupPanel({ csrfToken }: { csrfToken: string }) {
  const toast = useToast()
  const [backups, setBackups] = useState<BackupManifest[]>([])
  const [schedule, setSchedule] = useState<BackupScheduleInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const overview = await fetchBackups()
      setBackups(overview.backups)
      setSchedule(overview.schedule)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法读取备份列表')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function create() {
    if (creating) return
    setCreating(true)
    setError('')
    try {
      const manifest = await createBackup(csrfToken)
      toast.success({ title: '备份已创建', message: `${manifest.id}（${formatBytes(manifest.bytes)}）` })
      await load()
    } catch (reason) {
      toast.error({
        title: '创建备份失败',
        message: reason instanceof Error ? reason.message : '创建备份失败',
      })
    } finally {
      setCreating(false)
    }
  }

  async function verify(id: string) {
    if (busyId) return
    setBusyId(id)
    setError('')
    try {
      const result = await verifyBackup(id, csrfToken)
      if (result.ok) toast.success({ title: '备份校验通过', message: id })
      else toast.error({ title: '备份校验失败', message: `${id}：校验和不匹配。` })
    } catch (reason) {
      toast.error({
        title: '校验备份失败',
        message: reason instanceof Error ? reason.message : '校验备份失败',
      })
    } finally {
      setBusyId('')
    }
  }

  async function restore(id: string) {
    if (confirmRestore !== id) {
      setConfirmRestore(id)
      return
    }
    if (busyId) return
    setBusyId(id)
    setConfirmRestore(null)
    setError('')
    try {
      const result = await restoreBackup(id, csrfToken)
      toast.success({
        title: '备份已恢复',
        message: `已恢复备份 ${id}，恢复前已自动创建安全备份 ${result.safetyBackup.id}。`
          + (result.restartRequired ? ' 数据库快照将在下次重启服务后生效。' : '')
          + (result.republishRequired ? ' 当前线上静态页面仍来自恢复前的发布版本，请重启后重新执行“发布站点”以同步内容。' : ''),
        duration: 10000,
      })
      await load()
    } catch (reason) {
      toast.error({
        title: '恢复备份失败',
        message: reason instanceof Error ? reason.message : '恢复备份失败',
      })
    } finally {
      setBusyId('')
    }
  }

  async function remove(id: string) {
    if (confirmDelete !== id) {
      setConfirmDelete(id)
      return
    }
    if (busyId) return
    setBusyId(id)
    setConfirmDelete(null)
    setError('')
    try {
      await deleteBackup(id, csrfToken)
      toast.success({ title: '备份已删除', message: id })
      await load()
    } catch (reason) {
      toast.error({
        title: '删除备份失败',
        message: reason instanceof Error ? reason.message : '删除备份失败',
      })
    } finally {
      setBusyId('')
    }
  }

  return (
    <section className="console-main backup-page">
      <header className="comments-head">
        <div>
          <p className="eyebrow">BACKUP / RECOVERY</p>
          <h1>备份与恢复</h1>
          <p>归档 content/、公开/私有媒体与 SQLite 快照（VACUUM INTO），附带 SHA-256 校验。</p>
        </div>
        <button type="button" className="is-primary" onClick={() => void create()} disabled={creating}>
          {creating ? '正在创建备份…' : '创建备份'}
        </button>
      </header>

      {error ? <p className="form-error" role="alert">{error}</p> : null}

      <div className="backup-note">
        <strong>恢复说明</strong>
        <p>
          恢复前会校验归档 SHA-256 并自动创建一份安全备份。content/ 与媒体目录会立即替换；
          SQLite 数据库快照写入待恢复文件，在下次重启服务前不会覆盖当前正在使用的数据库。
          静态发布目录不在备份归档内，恢复后请重新启动并执行一次“发布站点”。
        </p>
        {schedule ? (
          <p>
            自动备份：{schedule.enabled
              ? `每 ${schedule.intervalHours} 小时一次，保留最近 ${schedule.retention} 份归档`
              : '当前已关闭（设置 NORTHFRAME_BACKUP_SCHEDULE_HOURS 启用）'}
            {schedule.nextRunAt
              ? `；下次预计 ${new Date(schedule.nextRunAt).toLocaleString('zh-CN')}`
              : ''}
            。归档包含私有内容与数据库快照，请定期下载到独立存储并妥善保管。
          </p>
        ) : null}
      </div>

      {loading && backups.length === 0 ? <p className="panel-note">正在读取备份…</p> : null}
      {!loading && backups.length === 0 ? <p className="panel-note">还没有备份。</p> : null}

      <div className="backup-list">
        {backups.map((backup) => (
          <article key={backup.id} className="backup-card">
            <header>
              <div>
                <strong>{backup.id}</strong>
                <span>
                  {new Date(backup.createdAt).toLocaleString('zh-CN')}
                  {backup.trigger ? ` · ${TRIGGER_LABELS[backup.trigger] ?? backup.trigger}` : ''}
                </span>
              </div>
              <span className="backup-size">{formatBytes(backup.bytes)}</span>
            </header>
            <dl className="backup-facts">
              <div><dt>内容文件</dt><dd>{backup.contentFiles}</dd></div>
              <div><dt>媒体文件</dt><dd>{backup.mediaFiles}</dd></div>
              <div><dt>数据库</dt><dd>{formatBytes(backup.databaseBytes)}</dd></div>
              <div><dt>总计</dt><dd>{backup.files} 文件</dd></div>
            </dl>
            {backup.sha256 ? (
              <p className="backup-hash" title={backup.sha256}>SHA-256 {backup.sha256.slice(0, 24)}…</p>
            ) : null}
            <div className="backup-actions">
              <a href={`/api/v1/admin/backups/${encodeURIComponent(backup.id)}/download`} download>
                下载归档
              </a>
              <button type="button" onClick={() => void verify(backup.id)} disabled={busyId !== ''}>校验</button>
              {confirmRestore === backup.id ? (
                <>
                  <span className="backup-danger-text">确认恢复？将替换内容与媒体</span>
                  <button type="button" className="is-danger" onClick={() => void restore(backup.id)} disabled={busyId !== ''}>确认恢复</button>
                  <button type="button" onClick={() => setConfirmRestore(null)}>取消</button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirmRestore(backup.id)} disabled={busyId !== ''}>恢复</button>
              )}
              {confirmDelete === backup.id ? (
                <>
                  <span className="backup-danger-text">确认删除？</span>
                  <button type="button" className="is-danger" onClick={() => void remove(backup.id)} disabled={busyId !== ''}>确认删除</button>
                  <button type="button" onClick={() => setConfirmDelete(null)}>取消</button>
                </>
              ) : (
                <button type="button" className="is-danger" onClick={() => setConfirmDelete(backup.id)} disabled={busyId !== ''}>删除</button>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
