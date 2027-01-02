import { timingSafeEqual } from 'node:crypto'

export const DEMO_DRAFT_PREFIX = 'demo-'
export const DEMO_MAX_DRAFTS = 10
export const DEMO_OWNER_HEADER = 'x-northframe-owner-key'

export const DEMO_GENERIC_DENIAL = '演示模式已禁用该操作。'
export const DEMO_DRAFT_DENIAL = '演示模式仅允许创建、编辑或删除 demo- 前缀的草稿；已发布内容、站点设置与其他系统操作均为只读或已禁用。'
export const DEMO_BACKUP_DOWNLOAD_DENIAL = '演示模式禁止下载备份文件。'
export const DEMO_COMMENT_SUBMIT_DENIAL = '演示模式暂不开放公开评论/留言提交。'
export const DEMO_DRAFT_QUOTA_DENIAL = `演示模式最多保留 ${DEMO_MAX_DRAFTS} 个 demo- 草稿，请先删除旧草稿。`

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const DEMO_DRAFT_SLUG = /^demo-[a-z0-9][a-z0-9-]*$/

export function isDemoDraftSlug(value: unknown): value is string {
  return typeof value === 'string' && DEMO_DRAFT_SLUG.test(value)
}

export function demoDraftFilename(value: unknown): string | null {
  if (!isDemoDraftSlug(value)) return null
  return `${value}.md`
}

export interface DemoRestrictionInput {
  method: string
  route: string
  params?: Record<string, unknown> | undefined
}

/**
 * Return the denial message for an authenticated admin request in demo mode,
 * or null when the request is safe. Reads are allowed except backup download;
 * logout is allowed; only `demo-` draft writes are allowed under admin routes.
 */
export function demoModeRestriction(input: DemoRestrictionInput): string | null {
  const method = input.method.toUpperCase()
  const route = input.route
  if (READ_METHODS.has(method)) {
    if (route === '/api/v1/admin/backups/:id/download') return DEMO_BACKUP_DOWNLOAD_DENIAL
    return null
  }
  if (method === 'POST' && route === '/api/v1/auth/logout') return null
  if ((method === 'PUT' || method === 'DELETE') && route === '/api/v1/admin/drafts/:slug') {
    const slug = input.params?.slug
    if (isDemoDraftSlug(slug)) return null
    return DEMO_DRAFT_DENIAL
  }
  return DEMO_GENERIC_DENIAL
}

export function demoOwnerAuthorized(provided: string | string[] | undefined, expected: string | null) {
  if (!expected || typeof provided !== 'string') return false
  const left = Buffer.from(provided)
  const right = Buffer.from(expected)
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}
