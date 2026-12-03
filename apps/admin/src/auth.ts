export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'ApiError'
  }
}

export interface AdminUser {
  username: string
}

export interface SessionState {
  configured: boolean
  authenticated: boolean
  user?: AdminUser
  csrfToken?: string
}

export interface AdminOverview {
  capabilities: {
    editorWrite: boolean
    publish: boolean
    mcp: boolean
  }
  publicArticleCount: number
}

async function json(response: Response) {
  const value: unknown = await response.json().catch(() => null)
  if (typeof value === 'object' && value !== null) return value as Record<string, unknown>
  return {}
}

async function errorMessage(response: Response, fallback: string) {
  const body = await json(response)
  return typeof body.error === 'string' ? body.error : fallback
}

export async function fetchSession(): Promise<SessionState> {
  const response = await fetch('/api/v1/auth/session', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to read the current session'), response.status)
  return response.json() as Promise<SessionState>
}

export async function login(username: string, password: string) {
  const response = await fetch('/api/v1/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Login failed'), response.status)
  const body = await json(response)
  const user = body.user as AdminUser | undefined
  if (!user?.username || typeof body.csrfToken !== 'string') {
    throw new Error('Invalid login response')
  }
  return { user, csrfToken: body.csrfToken }
}

export async function logout(csrfToken: string) {
  const response = await fetch('/api/v1/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      'x-csrf-token': csrfToken,
    },
    body: '{}',
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Logout failed'), response.status)
}

export async function fetchOverview(): Promise<AdminOverview> {
  const response = await fetch('/api/v1/admin/overview', {
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(await errorMessage(response, 'Unable to load the administration overview'), response.status)
  return response.json() as Promise<AdminOverview>
}
