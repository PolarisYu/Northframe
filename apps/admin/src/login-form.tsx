import { useEffect, useState, type FormEvent } from 'react'
import {
  fetchAuthConfig,
  getMfaPasskeyOptions,
  getPasskeyLoginOptions,
  login,
  verifyMfa,
  verifyMfaPasskey,
  verifyPasskeyLogin,
  type AuthConfig,
  type CompletedLogin,
  type MfaChallenge,
  type MfaMethod,
} from './auth'
import { getPasskeyAssertion, isPasskeySupported } from './webauthn-client'

interface LoginFormProps {
  onSuccess: (result: CompletedLogin) => void
  initialUsername?: string
  initialPassword?: string
}

const MFA_LABELS: Record<MfaMethod, string> = {
  totp: '验证器验证码',
  recovery: '恢复码',
  passkey: '通行密钥',
}

export function LoginForm({ onSuccess, initialUsername = '', initialPassword = '' }: LoginFormProps) {
  const [username, setUsername] = useState(initialUsername)
  const [password, setPassword] = useState(initialPassword)
  const [code, setCode] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [config, setConfig] = useState<AuthConfig | null>(null)
  const [challenge, setChallenge] = useState<MfaChallenge | null>(null)
  const [method, setMethod] = useState<MfaMethod>('totp')
  const passkeySupported = isPasskeySupported()

  useEffect(() => {
    let active = true
    fetchAuthConfig().then((value) => {
      if (active) setConfig(value)
    }).catch(() => {
      if (active) setConfig({ configured: true, oidc: { enabled: false, label: 'SSO' }, passkeyLoginAvailable: false })
    })
    return () => { active = false }
  }, [])

  function complete(result: CompletedLogin) {
    setPassword('')
    setCode('')
    setChallenge(null)
    onSuccess(result)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      const result = await login(username, password)
      if ('mfaRequired' in result) {
        setPassword('')
        setChallenge(result)
        const nextMethod: MfaMethod = result.methods.includes('totp')
          ? 'totp'
          : result.methods.includes('recovery')
            ? 'recovery'
            : result.methods[0] ?? 'totp'
        setMethod(nextMethod)
        setCode('')
        return
      }
      complete(result)
    } catch (reason) {
      setPassword('')
      setError(reason instanceof Error ? reason.message : 'Login failed')
    } finally {
      setSubmitting(false)
    }
  }

  async function submitMfa(event: FormEvent) {
    event.preventDefault()
    if (submitting || !challenge) return
    setSubmitting(true)
    setError('')
    try {
      if (method === 'passkey') {
        const options = await getMfaPasskeyOptions(challenge.challengeToken)
        const credential = await getPasskeyAssertion(options.publicKey)
        const result = await verifyMfaPasskey(challenge.challengeToken, options.challengeId, credential)
        complete(result)
        return
      }
      const value = code.trim()
      if (!value) {
        setError(method === 'totp' ? '请输入验证器应用显示的 6 位验证码。' : '请输入恢复码。')
        return
      }
      const result = await verifyMfa(challenge.challengeToken, method, value)
      complete(result)
    } catch (reason) {
      setCode('')
      setError(reason instanceof Error ? reason.message : '二次验证失败')
    } finally {
      setSubmitting(false)
    }
  }

  async function passkeyLogin() {
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      const options = await getPasskeyLoginOptions()
      const credential = await getPasskeyAssertion(options.publicKey)
      const result = await verifyPasskeyLogin(options.challengeId, credential)
      complete(result)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '通行密钥登录失败')
    } finally {
      setSubmitting(false)
    }
  }

  if (challenge) {
    const usingPasskey = method === 'passkey'
    return (
      <form className="login-form" onSubmit={submitMfa}>
        <p className="login-step-note">密码验证通过。还需要完成第二步验证。</p>
        <div className="login-method-tabs" role="tablist" aria-label="二次验证方式">
          {challenge.methods.map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={method === option}
              className={method === option ? 'is-active' : ''}
              onClick={() => {
                setMethod(option)
                setCode('')
                setError('')
              }}
              disabled={submitting}
            >
              {MFA_LABELS[option]}
            </button>
          ))}
        </div>
        {usingPasskey ? (
          <p className="login-mfa-note">
            使用已在此控制台注册的通行密钥（Windows Hello、指纹、手机或密码管理器）完成验证。
          </p>
        ) : (
          <div>
            <label htmlFor="admin-mfa-code">{MFA_LABELS[method]}</label>
            <input
              id="admin-mfa-code"
              name="mfa-code"
              inputMode={method === 'totp' ? 'numeric' : 'text'}
              autoComplete="one-time-code"
              autoFocus
              required
              maxLength={method === 'totp' ? 6 : 32}
              placeholder={method === 'totp' ? '6 位验证码' : 'xxxxx-xxxxx'}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              disabled={submitting}
            />
            <p className="form-note">
              {method === 'totp'
                ? '验证码每 30 秒刷新；同一验证码不能重复使用。'
                : '每个恢复码只能使用一次；使用后请在账户页重新生成。'}
            </p>
          </div>
        )}
        {!usingPasskey && method === 'totp' && !passkeySupported ? (
          <p className="form-note">当前浏览器不支持通行密钥，请使用验证器验证码或恢复码。</p>
        ) : null}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <button className="button-primary" type="submit" disabled={submitting}>
          {submitting
            ? '正在验证…'
            : usingPasskey
              ? '使用通行密钥验证'
              : method === 'totp' ? '验证并登录' : '使用恢复码登录'}
        </button>
        <button
          type="button"
          className="login-link-button"
          disabled={submitting}
          onClick={() => {
            setChallenge(null)
            setCode('')
            setError('')
          }}
        >
          返回重新输入密码
        </button>
      </form>
    )
  }

  return (
    <div className="login-form-stack">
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
          {submitting ? '正在验证…' : '登录控制台'}
        </button>
        <p className="form-note">
          凭证仅用于当前同源请求，不写入 localStorage；空闲超时后会自动登出。
        </p>
      </form>
      {config?.oidc.enabled || (config?.passkeyLoginAvailable && passkeySupported) ? (
        <div className="login-alternatives">
          <span className="login-alternatives-divider">或</span>
          {config?.passkeyLoginAvailable && passkeySupported ? (
            <button
              type="button"
              className="login-alt-button"
              disabled={submitting}
              onClick={() => void passkeyLogin()}
            >
              使用本机通行密钥登录
            </button>
          ) : null}
          {config?.passkeyLoginAvailable && !passkeySupported ? (
            <p className="form-note">当前浏览器或连接不支持通行密钥，请使用密码登录。</p>
          ) : null}
          {config?.oidc.enabled ? (
            <a className="login-alt-button login-sso" href="/api/v1/auth/oidc/start">
              使用 {config.oidc.label} 单点登录
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
