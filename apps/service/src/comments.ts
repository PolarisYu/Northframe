export const COMMENT_PAGE_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/
export const COMMENT_STATUSES = ['pending', 'approved', 'rejected'] as const
export type CommentStatus = (typeof COMMENT_STATUSES)[number]

export const COMMENT_GUESTBOOK_PAGE = 'guestbook'
export const COMMENT_MIN_SUBMIT_MS = 2_500
export const COMMENT_MAX_FORM_AGE_MS = 24 * 60 * 60 * 1000
// Bound the self-hosted comment store so a botnet cannot grow SQLite without
// limit. Pending items are also capped independently of rejected entries.
export const COMMENT_MAX_TOTAL = 10_000
export const COMMENT_MAX_PENDING = 1_000

export class CommentError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message)
    this.name = 'CommentError'
  }
}

export interface PublicComment {
  id: number
  parentId: number | null
  author: string
  website: string
  body: string
  createdAt: string
}

export interface AdminComment extends PublicComment {
  page: string
  status: CommentStatus
  reviewedAt: string | null
}

export function validateCommentPage(raw: unknown): string {
  if (typeof raw !== 'string' || !COMMENT_PAGE_PATTERN.test(raw)) {
    throw new CommentError('无效的评论页面。')
  }
  return raw
}

export function validateCommentStatus(raw: unknown): CommentStatus {
  if (typeof raw !== 'string' || !(COMMENT_STATUSES as readonly string[]).includes(raw)) {
    throw new CommentError('无效的评论状态。')
  }
  return raw as CommentStatus
}

/** Strict positive integer ID parsing: reject "1abc", "1.0", signs and overflow. */
export function parseCommentId(raw: unknown): number {
  if (typeof raw !== 'string' || !/^[1-9][0-9]{0,14}$/.test(raw)) {
    throw new CommentError('无效的评论 ID。')
  }
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < 1) throw new CommentError('无效的评论 ID。')
  return value
}

function cleanText(value: string) {
  return value.replace(/\u0000/g, '').replace(/\r\n?/g, '\n')
}

function validateWebsite(raw: unknown): string {
  if (raw === undefined || raw === null) return ''
  if (typeof raw !== 'string') throw new CommentError('网站地址格式无效。')
  const value = cleanText(raw).trim()
  if (!value) return ''
  if (value.length > 300) throw new CommentError('网站地址过长。')
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new CommentError('网站地址格式无效。')
  }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
    throw new CommentError('网站地址必须是 https:// 链接。')
  }
  return value
}

export function normalizeCommentInput(input: {
  author: unknown
  body: unknown
  website?: unknown
  parentId?: unknown
}) {
  if (typeof input.author !== 'string') throw new CommentError('请填写称呼。')
  const author = cleanText(input.author).trim()
  if (!author || author.length > 40) throw new CommentError('称呼需为 1–40 个字符。')
  if (typeof input.body !== 'string') throw new CommentError('请填写评论内容。')
  const body = cleanText(input.body).trim()
  if (!body || body.length > 2_000) throw new CommentError('评论内容需为 1–2000 个字符。')
  const website = validateWebsite(input.website)
  let parentId: number | null = null
  if (input.parentId !== undefined && input.parentId !== null) {
    if (!Number.isSafeInteger(input.parentId) || (input.parentId as number) < 1) {
      throw new CommentError('回复的评论不存在。')
    }
    parentId = input.parentId as number
  }
  return { author, body, website, parentId }
}

export function assertSubmitTiming(startedAt: unknown, now = Date.now()) {
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) {
    throw new CommentError('表单缺少提交时间。')
  }
  const elapsed = now - startedAt
  if (elapsed < COMMENT_MIN_SUBMIT_MS) throw new CommentError('提交过快，请稍候再试。')
  if (elapsed > COMMENT_MAX_FORM_AGE_MS) throw new CommentError('表单已过期，请刷新页面后重试。')
}

export function matchesBlocklist(terms: string[], author: string, body: string, website: string) {
  if (terms.length === 0) return false
  const haystack = `${author}\n${body}\n${website}`.toLowerCase()
  return terms.some((term) => term && haystack.includes(term.toLowerCase()))
}

export function publicComment(row: {
  id: number
  parent_id: number | null
  author: string
  website: string
  body: string
  created_at: string
}): PublicComment {
  return {
    id: row.id,
    parentId: row.parent_id,
    author: row.author,
    website: row.website,
    body: row.body,
    createdAt: row.created_at,
  }
}

export function adminComment(row: {
  id: number
  page: string
  parent_id: number | null
  author: string
  website: string
  body: string
  status: string
  created_at: string
  reviewed_at: string | null
}): AdminComment {
  return {
    ...publicComment(row),
    page: row.page,
    status: row.status as CommentStatus,
    reviewedAt: row.reviewed_at,
  }
}
