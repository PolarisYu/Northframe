import { lazy, Suspense, useEffect, useState } from 'react'
import {
  ApiError,
  fetchOverview,
  fetchSession,
  logout,
  type AdminOverview,
  type AdminUser,
  type SessionState,
} from './auth'
import { notifyAuthenticationChanged, onAuthenticationChanged } from './auth-events'
import { LoginForm } from './login-form'
import { PublishPanel } from './publish-panel'
import { StatsPanel } from './stats-panel'

const EditorLab = lazy(() => import('./editor').then((module) => ({ default: module.EditorLab })))

type Authentication =
  | { status: 'loading' }
  | { status: 'unconfigured' }
  | { status: 'anonymous'; message?: string }
  | { status: 'authenticated'; user: AdminUser; csrfToken: string }

export function App() {
  const [authentication, setAuthentication] = useState<Authentication>({ status: 'loading' })
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [logoutError, setLogoutError] = useState('')
  const [view, setView] = useState<'overview' | 'editor'>('overview')

  function applySession(session: SessionState) {
    if (!session.configured) setAuthentication({ status: 'unconfigured' })
    else if (session.authenticated && session.user && session.csrfToken) {
      setAuthentication({ status: 'authenticated', user: session.user, csrfToken: session.csrfToken })
    } else setAuthentication({ status: 'anonymous' })
  }

  useEffect(() => {
    let active = true
    fetchSession().then((session) => {
      if (active) applySession(session)
    }).catch(() => {
      if (active) setAuthentication({ status: 'anonymous', message: '无法连接本地服务，请确认 4100 端口已启动。' })
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (authentication.status !== 'authenticated') {
      setOverview(null)
      return
    }
    let active = true
    fetchOverview().then((result) => {
      if (active) setOverview(result)
    }).catch((reason) => {
      if (!active) return
      if (reason instanceof ApiError && reason.status === 401) {
        setAuthentication({ status: 'anonymous' })
      } else setOverview(null)
    })
    return () => { active = false }
  }, [authentication])

  useEffect(() => {
    let active = true
    const revalidate = () => {
      if (!active || document.visibilityState !== 'visible') return
      fetchSession().then((session) => {
        if (active) applySession(session)
      }).catch((reason) => {
        if (reason instanceof ApiError && reason.status === 401) {
          setAuthentication({ status: 'anonymous' })
        }
      })
    }
    window.addEventListener('focus', revalidate)
    document.addEventListener('visibilitychange', revalidate)
    const unsubscribe = onAuthenticationChanged(revalidate)
    return () => {
      active = false
      window.removeEventListener('focus', revalidate)
      document.removeEventListener('visibilitychange', revalidate)
      unsubscribe()
    }
  }, [])

  async function performLogout() {
    if (authentication.status !== 'authenticated') return
    setLogoutError('')
    try {
      await logout(authentication.csrfToken)
      setAuthentication({ status: 'anonymous' })
      notifyAuthenticationChanged()
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) {
        setAuthentication({ status: 'anonymous' })
        return
      }
      if (reason instanceof ApiError && reason.status === 403) {
        try {
          applySession(await fetchSession())
          setLogoutError('会话已在其他标签页更新，请使用新状态重试。')
        } catch {
          setAuthentication({ status: 'anonymous' })
        }
        return
      }
      setLogoutError(reason instanceof Error ? reason.message : 'Logout failed')
    }
  }

  return (
    <main className="console-shell">
      <header className="console-header">
        <span className="console-mark">N</span>
        <div>
          <strong>NORTHFRAME</strong>
          <span>LOCAL AUTHORING CONSOLE</span>
        </div>
        {authentication.status === 'authenticated' ? (
          <div className="console-account">
            <span>{authentication.user.username}</span>
            <button type="button" onClick={performLogout}>注销</button>
          </div>
        ) : null}
      </header>

      {authentication.status === 'loading' ? (
        <section className="console-main"><p className="eyebrow">CHECKING LOCAL SESSION</p><h1>正在检查会话…</h1></section>
      ) : null}

      {authentication.status === 'unconfigured' ? (
        <section className="console-main">
          <p className="eyebrow">LOCAL SETUP / REQUIRED</p>
          <h1>先初始化管理员。</h1>
          <p>当前没有配置管理员凭据，认证与所有写入能力均保持关闭。</p>
          <div className="console-instructions">
            <code>npm run hash-password --workspace @northframe/service</code>
            <p>将命令输出的哈希写入项目根目录 `.env`，并设置 `NORTHFRAME_ADMIN_USERNAME`，然后重启服务。</p>
          </div>
        </section>
      ) : null}

      {authentication.status === 'anonymous' ? (
        <section className="console-main console-login">
          <div>
            <p className="eyebrow">AUTHENTICATED LOCAL ACCESS</p>
            <h1>登录 Northframe。</h1>
            <p>认证通过后也只会显示当前权限状态。文章写入和发布仍然保持关闭。</p>
            {authentication.message ? <p className="form-error" role="alert">{authentication.message}</p> : null}
          </div>
          <LoginForm onSuccess={(user, csrfToken) => {
            setAuthentication({ status: 'authenticated', user, csrfToken })
            notifyAuthenticationChanged()
          }} />
        </section>
      ) : null}

      {authentication.status === 'authenticated' ? (
        <>
          <nav className="console-tabs" aria-label="控制台视图">
            <button type="button" aria-pressed={view === 'overview'} onClick={() => setView('overview')}>权限概览</button>
            <button type="button" aria-pressed={view === 'editor'} onClick={() => setView('editor')}>Editor Lab</button>
          </nav>
          {view === 'overview' ? (
            <section className="console-main">
              <p className="eyebrow">AUTHENTICATED / CONTROLLED ALPHA</p>
              <h1>安全边界已就绪。</h1>
              <p>当前会话有效。媒体上传与版本化草稿读写已开放；公开发布和 MCP 写入仍保持关闭。</p>
              <div className="capability-grid">
                <Capability label="公开文章" value={overview ? String(overview.publicArticleCount) : '—'} enabled />
                <Capability label="媒体上传" value={overview?.capabilities.mediaUpload ? 'ENABLED' : 'DISABLED'} enabled={overview?.capabilities.mediaUpload === true} />
                <Capability label="草稿写入" value={overview?.capabilities.editorWrite ? 'ENABLED' : 'DISABLED'} enabled={overview?.capabilities.editorWrite === true} />
                <Capability label="发布" value={overview?.capabilities.publish ? 'ENABLED' : 'DISABLED'} enabled={overview?.capabilities.publish === true} />
                <Capability label="MCP" value="DESIGN ONLY" />
              </div>
              {logoutError ? <p className="form-error" role="alert">{logoutError}</p> : null}
              {authentication.status === 'authenticated' ? <StatsPanel /> : null}
              {authentication.status === 'authenticated' ? <PublishPanel csrfToken={authentication.csrfToken} /> : null}
            </section>
          ) : (
            <Suspense fallback={<div className="editor-loading" role="status">正在按需加载编辑器…</div>}>
              <EditorLab csrfToken={authentication.csrfToken} />
            </Suspense>
          )}
        </>
      ) : null}
    </main>
  )
}

function Capability({ label, value, enabled = false }: { label: string; value: string; enabled?: boolean }) {
  return (
    <div className={enabled ? 'capability capability-enabled' : 'capability'}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}
