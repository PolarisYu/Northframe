import { lazy, Suspense, useEffect, useState } from 'react'
import {
  ApiError,
  fetchOverview,
  fetchSession,
  logout,
  type AdminOverview,
  type AdminUser,
  type SessionInfo,
  type SessionState,
} from './auth'
import { notifyAuthenticationChanged, onAuthenticationChanged } from './auth-events'
import { LoginForm } from './login-form'
import { AccountMenu } from './account-menu'
import { ConsoleThemeToggle } from './console-theme-toggle'
import { OverviewPanel } from './overview-panel'

const AccountPanel = lazy(() => import('./account-panel').then((module) => ({ default: module.AccountPanel })))
const PostsPanel = lazy(() => import('./posts-panel').then((module) => ({ default: module.PostsPanel })))
const ArticleEditor = lazy(() => import('./article-editor').then((module) => ({ default: module.ArticleEditor })))
const MediaPanel = lazy(() => import('./media-panel').then((module) => ({ default: module.MediaPanel })))
const CommentsPanel = lazy(() => import('./comments-panel').then((module) => ({ default: module.CommentsPanel })))
const AuditPanel = lazy(() => import('./audit-panel').then((module) => ({ default: module.AuditPanel })))
const BackupPanel = lazy(() => import('./backup-panel').then((module) => ({ default: module.BackupPanel })))
const SettingsPanel = lazy(() => import('./settings-panel').then((module) => ({ default: module.SettingsPanel })))
const PublishPanel = lazy(() => import('./publish-panel').then((module) => ({ default: module.PublishPanel })))
const StatsPanel = lazy(() => import('./stats-panel').then((module) => ({ default: module.StatsPanel })))
const EditorLab = lazy(() => import('./editor').then((module) => ({ default: module.EditorLab })))

const VIEWS = [
  { id: 'overview', label: '概览' },
  { id: 'posts', label: '文章' },
  { id: 'media', label: '媒体' },
  { id: 'comments', label: '评论' },
  { id: 'settings', label: '设置' },
  { id: 'editor', label: 'Editor Lab' },
  { id: 'publish', label: '发布' },
  { id: 'backups', label: '备份' },
  { id: 'audit', label: '审计' },
  { id: 'stats', label: '统计' },
] as const

type View = (typeof VIEWS)[number]['id'] | 'account'

function readView(): View {
  if (typeof window === 'undefined') return 'overview'
  const hash = window.location.hash.replace(/^#\/?/, '')
  if (hash.startsWith('posts/')) return 'posts'
  if (hash === 'account') return 'account'
  return VIEWS.some((item) => item.id === hash) ? (hash as View) : 'overview'
}

function readArticleSlug(): string | null {
  if (typeof window === 'undefined') return null
  const hash = window.location.hash.replace(/^#\/?/, '')
  const match = /^posts\/([a-z0-9][a-z0-9-]{0,79})$/.exec(hash)
  return match?.[1] ?? null
}

type Authentication =
  | { status: 'loading' }
  | { status: 'unconfigured' }
  | { status: 'anonymous'; message?: string }
  | { status: 'authenticated'; user: AdminUser; csrfToken: string; session?: SessionInfo }

function readAuthErrorFromLocation(): string | undefined {
  if (typeof window === 'undefined') return undefined
  const code = new URLSearchParams(window.location.search).get('auth_error')
  if (!code) return undefined
  const message = code === 'oidc_denied'
    ? 'SSO 登录已取消，或身份提供方拒绝了本次访问。'
    : 'SSO 登录失败，请检查身份提供方配置或允许名单后重试。'
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`)
  return message
}

export function App() {
  const [authentication, setAuthentication] = useState<Authentication>({ status: 'loading' })
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [overviewError, setOverviewError] = useState('')
  const [logoutError, setLogoutError] = useState('')
  const [view, setView] = useState<View>(() => readView())
  const [articleSlug, setArticleSlug] = useState<string | null>(() => readArticleSlug())

  function go(next: View) {
    setView(next)
    setArticleSlug(null)
    if (typeof window !== 'undefined') window.location.hash = `/${next}`
  }

  function openArticle(slug: string) {
    setView('posts')
    setArticleSlug(slug)
    if (typeof window !== 'undefined') window.location.hash = `/posts/${slug}`
  }

  useEffect(() => {
    const onHashChange = () => {
      setView(readView())
      setArticleSlug(readArticleSlug())
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  function applySession(session: SessionState) {
    if (!session.configured) setAuthentication({ status: 'unconfigured' })
    else if (session.authenticated && session.user && session.csrfToken) {
      setAuthentication({
        status: 'authenticated',
        user: session.user,
        csrfToken: session.csrfToken,
        ...(session.session ? { session: session.session } : {}),
      })
    } else {
      const oidcError = readAuthErrorFromLocation()
      setAuthentication({ status: 'anonymous', ...(oidcError ? { message: oidcError } : {}) })
    }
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
      setOverviewError('')
      return
    }
    let active = true
    setOverviewError('')
    fetchOverview().then((result) => {
      if (active) setOverview(result)
    }).catch((reason) => {
      if (!active) return
      if (reason instanceof ApiError && reason.status === 401) {
        setAuthentication({ status: 'anonymous' })
      } else {
        setOverview(null)
        setOverviewError(reason instanceof Error ? reason.message : '无法读取概览')
      }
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

  useEffect(() => {
    if (authentication.status !== 'authenticated' || !authentication.session) return
    const idleMs = Math.max(1, authentication.session.idleTimeoutMinutes) * 60_000
    let lastActivity = Date.now()
    let timer: number | undefined
    let active = true
    const schedule = () => {
      if (timer !== undefined) window.clearTimeout(timer)
      const remaining = Math.max(0, lastActivity + idleMs - Date.now())
      timer = window.setTimeout(() => {
        if (!active) return
        if (Date.now() - lastActivity < idleMs) {
          schedule()
          return
        }
        const csrf = authentication.csrfToken
        void logout(csrf)
          .catch(() => undefined)
          .finally(() => {
            if (!active) return
            setAuthentication({ status: 'anonymous', message: '长时间未操作，已自动登出。' })
            notifyAuthenticationChanged()
          })
      }, remaining)
    }
    const onActivity = () => {
      lastActivity = Date.now()
      schedule()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') onActivity()
    }
    const activityEvents: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'wheel', 'touchstart']
    for (const event of activityEvents) window.addEventListener(event, onActivity, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    schedule()
    return () => {
      active = false
      if (timer !== undefined) window.clearTimeout(timer)
      for (const event of activityEvents) window.removeEventListener(event, onActivity)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [authentication])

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
          <span>AUTHORING CONSOLE</span>
        </div>
        {authentication.status === 'authenticated' ? (
          <>
            <ConsoleThemeToggle />
            <AccountMenu
              username={authentication.user.username}
              logoutError={logoutError}
              onOpenAccount={() => go('account')}
              onOpenSettings={() => go('settings')}
              onLogout={() => { void performLogout() }}
            />
          </>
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
          <div className="login-card">
            <div className="login-card-head">
              <p className="eyebrow">AUTHENTICATED ACCESS</p>
              <h1>登录 Northframe。</h1>
              <p>认证通过后按账户权限管理文章、媒体、评论与发布；敏感操作需要当前会话与 CSRF 校验。</p>
              {authentication.message ? <p className="form-error" role="alert">{authentication.message}</p> : null}
            </div>
            <LoginForm onSuccess={(result) => {
              setAuthentication({
                status: 'authenticated',
                user: result.user,
                csrfToken: result.csrfToken,
                session: result.session,
              })
              notifyAuthenticationChanged()
            }} />
          </div>
        </section>
      ) : null}

      {authentication.status === 'authenticated' ? (
        <div className="console-body">
          <a className="skip-link" href="#console-view">跳到当前工作区</a>
          <nav className="console-nav" aria-label="控制台视图">
            {VIEWS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-current={view === item.id ? 'page' : undefined}
                onClick={() => go(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <div
            className={view === 'editor' ? 'console-view is-full-bleed' : 'console-view'}
            id="console-view"
            tabIndex={-1}
          >
            <Suspense fallback={<div className="editor-loading" role="status">正在按需加载工作区…</div>}>
            {view === 'posts' ? (
              articleSlug ? (
                <ArticleEditor
                  slug={articleSlug}
                  csrfToken={authentication.csrfToken}
                  onNavigate={(target) => go(target)}
                />
              ) : (
                <PostsPanel
                  csrfToken={authentication.csrfToken}
                  publicOrigin={overview?.site.publicOrigin ?? null}
                  onOpen={openArticle}
                />
              )
            ) : null}
            {view === 'media' ? (
              <MediaPanel csrfToken={authentication.csrfToken} />
            ) : null}
            {view === 'comments' ? (
              <CommentsPanel csrfToken={authentication.csrfToken} onOpenArticle={openArticle} />
            ) : null}
            {view === 'settings' ? (
              <SettingsPanel csrfToken={authentication.csrfToken} onNavigate={(target) => go(target)} />
            ) : null}
            {view === 'overview' ? (
              <OverviewPanel
                overview={overview}
                error={overviewError}
                onOpenArticle={openArticle}
                onNavigate={(target) => go(target)}
              />
            ) : null}
            {view === 'account' ? (
              <AccountPanel
                csrfToken={authentication.csrfToken}
                username={authentication.user.username}
                onCredentialsChanged={(message) => {
                  setAuthentication({ status: 'anonymous', message })
                  notifyAuthenticationChanged()
                }}
                onSessionPolicyChanged={(idleTimeoutMinutes) => {
                  setAuthentication((current) => current.status === 'authenticated'
                    ? {
                        ...current,
                        session: {
                          idleTimeoutMinutes,
                          absoluteExpiresAt: current.session?.absoluteExpiresAt ?? '',
                        },
                      }
                    : current)
                }}
              />
            ) : null}
            {view === 'publish' ? (
              <section className="console-main">
                <p className="eyebrow">RELEASE / PIPELINE</p>
                <h1>发布</h1>
                <PublishPanel csrfToken={authentication.csrfToken} />
              </section>
            ) : null}
            {view === 'backups' ? (
              <BackupPanel csrfToken={authentication.csrfToken} />
            ) : null}
            {view === 'audit' ? (
              <AuditPanel />
            ) : null}
            {view === 'stats' ? (
              <section className="console-main">
                <p className="eyebrow">READING / AGGREGATE</p>
                <h1>统计</h1>
                <StatsPanel />
              </section>
            ) : null}
            {view === 'editor' ? (
              <EditorLab csrfToken={authentication.csrfToken} />
            ) : null}
            </Suspense>
          </div>
        </div>
      ) : null}
    </main>
  )
}
