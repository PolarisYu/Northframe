import { useState, type FormEvent } from 'react'
import { login, type AdminUser } from './auth'

interface LoginFormProps {
  onSuccess: (user: AdminUser, csrfToken: string) => void
}

export function LoginForm({ onSuccess }: LoginFormProps) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      const result = await login(username, password)
      setPassword('')
      onSuccess(result.user, result.csrfToken)
    } catch (reason) {
      setPassword('')
      setError(reason instanceof Error ? reason.message : 'Login failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="login-form" onSubmit={submit}>
      <div>
        <label htmlFor="admin-username">用户名</label>
        <input
          id="admin-username"
          name="username"
          autoComplete="username"
          required
          maxLength={64}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          disabled={submitting}
        />
      </div>
      <div>
        <label htmlFor="admin-password">密码</label>
        <input
          id="admin-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={256}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={submitting}
        />
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <button className="button-primary" type="submit" disabled={submitting}>
        {submitting ? '正在验证…' : '登录本地控制台'}
      </button>
      <p className="form-note">凭证仅用于当前同源请求，不写入 localStorage。</p>
    </form>
  )
}
