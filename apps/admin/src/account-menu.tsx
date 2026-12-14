import { useEffect, useRef, useState } from 'react'

export function AccountMenu({
  username,
  logoutError,
  onOpenAccount,
  onOpenSettings,
  onLogout,
}: {
  username: string
  logoutError: string
  onOpenAccount: () => void
  onOpenSettings: () => void
  onLogout: () => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setOpen(false)
      triggerRef.current?.focus()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  function choose(action: () => void) {
    setOpen(false)
    action()
  }

  return (
    <div className="account-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="account-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="user-tile" aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <circle cx="12" cy="7.5" r="4.2" fill="currentColor" />
            <path d="M3.5 23c0-4.8 3.8-8.7 8.5-8.7s8.5 3.9 8.5 8.7" fill="currentColor" />
          </svg>
        </span>
        <span className="account-name">{username}</span>
        <svg className="account-chevron" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
          <path d="m2.5 4.5 3.5 3.5 3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>

      {open ? (
        <div className="account-dropdown" role="menu" aria-label="账户菜单">
          <div className="account-dropdown-head">
            <strong>{username}</strong>
            <span>本地管理员</span>
          </div>
          <button type="button" role="menuitem" onClick={() => choose(onOpenAccount)}>
            <span>用户设置</span>
            <small>用户名、密码与 MCP</small>
          </button>
          <button type="button" role="menuitem" onClick={() => choose(onOpenSettings)}>
            <span>站点设置</span>
            <small>导航、页脚与 SEO</small>
          </button>
          <div className="account-separator" />
          <button
            type="button"
            role="menuitem"
            className="is-danger"
            onClick={onLogout}
          >
            <span>注销</span>
            <small>结束当前会话</small>
          </button>
          {logoutError ? <p className="account-error" role="alert">{logoutError}</p> : null}
        </div>
      ) : null}
    </div>
  )
}
