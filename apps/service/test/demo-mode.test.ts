import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import {
  DEMO_BACKUP_DOWNLOAD_DENIAL,
  DEMO_COMMENT_SUBMIT_DENIAL,
  DEMO_DRAFT_DENIAL,
  DEMO_DRAFT_QUOTA_DENIAL,
  DEMO_GENERIC_DENIAL,
  DEMO_OWNER_HEADER,
  demoModeRestriction,
  demoOwnerAuthorized,
} from '../src/demo-mode'
import { hashPassword } from '../src/password'

const ADMIN_PASSWORD = 'test-password-12345'
const adminHash = await hashPassword(ADMIN_PASSWORD)
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'
const PUBLIC_ORIGIN = 'http://localhost:3000'
const OWNER_KEY = 'demo-owner-key-0123456789abcdef'

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

test('demo restriction policy allows reads/logout/demo drafts and denies sensitive writes', () => {
  assert.equal(demoModeRestriction({ method: 'GET', route: '/api/v1/admin/posts' }), null)
  assert.equal(demoModeRestriction({ method: 'GET', route: '/api/v1/admin/drafts' }), null)
  assert.equal(demoModeRestriction({ method: 'GET', route: '/api/v1/admin/backups/:id/download' }), DEMO_BACKUP_DOWNLOAD_DENIAL)
  assert.equal(demoModeRestriction({ method: 'POST', route: '/api/v1/auth/logout' }), null)
  assert.equal(
    demoModeRestriction({ method: 'PUT', route: '/api/v1/admin/drafts/:slug', params: { slug: 'demo-sandbox' } }),
    null,
  )
  assert.equal(
    demoModeRestriction({ method: 'DELETE', route: '/api/v1/admin/drafts/:slug', params: { slug: 'demo-sandbox' } }),
    null,
  )
  assert.equal(
    demoModeRestriction({ method: 'PUT', route: '/api/v1/admin/drafts/:slug', params: { slug: 'scratch' } }),
    DEMO_DRAFT_DENIAL,
  )
  assert.equal(
    demoModeRestriction({ method: 'PUT', route: '/api/v1/admin/drafts/:slug', params: { slug: 'demo-../escape' } }),
    DEMO_DRAFT_DENIAL,
  )
  for (const [method, route] of [
    ['PUT', '/api/v1/admin/posts/:slug'],
    ['DELETE', '/api/v1/admin/posts/:slug'],
    ['POST', '/api/v1/admin/posts/:slug/unpublish'],
    ['POST', '/api/v1/admin/drafts/:slug/promote'],
    ['PUT', '/api/v1/admin/site-settings'],
    ['POST', '/api/v1/admin/media'],
    ['POST', '/api/v1/admin/publish/build'],
    ['POST', '/api/v1/admin/backups'],
    ['PUT', '/api/v1/admin/account'],
    ['PATCH', '/api/v1/admin/comments/:id'],
    ['POST', '/api/v1/admin/mcp/tokens'],
  ]) {
    assert.equal(demoModeRestriction({ method, route }), DEMO_GENERIC_DENIAL, `${method} ${route}`)
  }
})

test('demo owner bypass only accepts an exact configured key', () => {
  assert.equal(demoOwnerAuthorized(OWNER_KEY, OWNER_KEY), true)
  assert.equal(demoOwnerAuthorized('wrong-key', OWNER_KEY), false)
  assert.equal(demoOwnerAuthorized(undefined, OWNER_KEY), false)
  assert.equal(demoOwnerAuthorized(OWNER_KEY, null), false)
})

async function service(t: test.TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-demo-mode-'))
  const publicRoot = path.join(root, 'content', 'public')
  const draftsRoot = path.join(root, 'content', 'drafts')
  const postsRoot = path.join(publicRoot, 'posts')
  await mkdir(postsRoot, { recursive: true })
  await mkdir(draftsRoot, { recursive: true })
  await writeFile(path.join(postsRoot, 'demo-post.md'), [
    '---',
    'title: Demo Post',
    'slug: demo-post',
    'summary: A complete synthetic demo article summary.',
    'publishedAt: 2026-01-01T00:00:00+08:00',
    'category: Demo',
    'tags: []',
    'top: 0',
    'visibility: public',
    'template: metro-technical',
    '---',
    '',
    'Synthetic demo body.',
    '',
  ].join('\n'))
  const app = await buildApp({
    NODE_ENV: 'test',
    NORTHFRAME_DEMO_MODE: 'true',
    NORTHFRAME_DEMO_OWNER_KEY: OWNER_KEY,
    NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
    NORTHFRAME_PUBLIC_CONTENT_ROOT: publicRoot,
    NORTHFRAME_SITE_SETTINGS_PATH: path.join(root, 'content', 'site.yaml'),
    NORTHFRAME_DRAFTS_ROOT: draftsRoot,
    NORTHFRAME_PRIVATE_CONTENT_ROOT: path.join(root, 'content', 'private'),
    NORTHFRAME_WEB_OUTPUT_ROOT: path.join(root, 'web'),
    NORTHFRAME_PUBLIC_ORIGIN: PUBLIC_ORIGIN,
    NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
    NORTHFRAME_ADMIN_USERNAME: 'admin',
    NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
  })
  t.after(async () => {
    await app.close().catch(() => undefined)
    await rm(root, { recursive: true, force: true })
  })
  return { app, root, draftsRoot, postsRoot }
}

async function login(app: FastifyInstance) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: originHeaders(ADMIN_ORIGIN),
    payload: { username: 'admin', password: ADMIN_PASSWORD },
  })
  assert.equal(response.statusCode, 200, response.body)
  const raw = response.headers['set-cookie']
  const cookies = (Array.isArray(raw) ? raw : raw ? [raw] : []).map((value) => value.split(';', 1)[0] ?? '')
  return { cookie: cookies.join('; '), csrfToken: response.json().csrfToken as string }
}

function adminHeaders(auth: { cookie: string; csrfToken: string }, extra: Record<string, string> = {}) {
  return {
    ...originHeaders(ADMIN_ORIGIN),
    cookie: auth.cookie,
    'x-csrf-token': auth.csrfToken,
    'content-type': 'application/json',
    ...extra,
  }
}

test('demo mode blocks published/system mutations and only allows demo- draft writes', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  const readHeaders = { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie }
  const headers = adminHeaders(auth)

  const listed = await app.inject({ method: 'GET', url: '/api/v1/admin/posts', headers: readHeaders })
  assert.equal(listed.statusCode, 200, listed.body)

  const blocked = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/posts/demo-post',
    headers,
    payload: { content: 'replacement' },
  })
  assert.equal(blocked.statusCode, 403, blocked.body)
  assert.equal(blocked.json().error, DEMO_GENERIC_DENIAL)

  for (const request of [
    { method: 'DELETE' as const, url: '/api/v1/admin/posts/demo-post', payload: {} },
    { method: 'POST' as const, url: '/api/v1/admin/posts/demo-post/unpublish', payload: {} },
    { method: 'PUT' as const, url: '/api/v1/admin/site-settings', payload: { settings: {} } },
    { method: 'POST' as const, url: '/api/v1/admin/publish/build', payload: {} },
    { method: 'POST' as const, url: '/api/v1/admin/backups', payload: {} },
    { method: 'POST' as const, url: '/api/v1/admin/account/passkeys/options', payload: {} },
    { method: 'POST' as const, url: '/api/v1/admin/media', payload: {} },
    { method: 'PATCH' as const, url: '/api/v1/admin/comments/1', payload: { status: 'approved' } },
  ]) {
    const response = await app.inject({ ...request, headers })
    assert.equal(response.statusCode, 403, `${request.method} ${request.url}: ${response.body}`)
    assert.equal(response.json().error, DEMO_GENERIC_DENIAL)
  }

  const backupDownload = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/backups/sample-id/download',
    headers: readHeaders,
  })
  assert.equal(backupDownload.statusCode, 403, backupDownload.body)
  assert.equal(backupDownload.json().error, DEMO_BACKUP_DOWNLOAD_DENIAL)

  const comment = await app.inject({
    method: 'POST',
    url: '/api/v1/comments',
    headers: originHeaders(PUBLIC_ORIGIN),
    payload: {
      page: 'guestbook',
      author: 'Alice',
      body: 'demo comment',
      startedAt: Date.now() - 5_000,
    },
  })
  assert.equal(comment.statusCode, 403, comment.body)
  assert.equal(comment.json().error, DEMO_COMMENT_SUBMIT_DENIAL)

  const deniedDraft = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/scratch',
    headers,
    payload: { content: '---\ntitle: Scratch\n---\nbody' },
  })
  assert.equal(deniedDraft.statusCode, 403, deniedDraft.body)
  assert.equal(deniedDraft.json().error, DEMO_DRAFT_DENIAL)

  const draftContent = '---\ntitle: Demo sandbox\n---\n\n# Hola\n'
  const created = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/demo-sandbox',
    headers,
    payload: { content: draftContent },
  })
  assert.equal(created.statusCode, 200, created.body)
  const digest = created.json().digest as string

  const updated = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/demo-sandbox',
    headers: adminHeaders(auth, { 'if-match': `"${digest}"` }),
    payload: { content: `${draftContent}\nupdated\n` },
  })
  assert.equal(updated.statusCode, 200, updated.body)
  const updatedDigest = updated.json().digest as string

  const promote = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/drafts/demo-sandbox/promote',
    headers,
    payload: {},
  })
  assert.equal(promote.statusCode, 403, promote.body)
  assert.equal(promote.json().error, DEMO_GENERIC_DENIAL)

  const removed = await app.inject({
    method: 'DELETE',
    url: '/api/v1/admin/drafts/demo-sandbox',
    headers: {
      ...originHeaders(ADMIN_ORIGIN),
      cookie: auth.cookie,
      'x-csrf-token': auth.csrfToken,
      'if-match': `"${updatedDigest}"`,
    },
  })
  assert.equal(removed.statusCode, 204, removed.body)
})

test('demo mode caps demo- drafts and supports owner-key bypass for local operations', async (t) => {
  const { app } = await service(t)
  const auth = await login(app)
  const headers = adminHeaders(auth)

  for (let index = 0; index < 10; index += 1) {
    const response = await app.inject({
      method: 'PUT',
      url: `/api/v1/admin/drafts/demo-${index}`,
      headers,
      payload: { content: `---\ntitle: Demo ${index}\n---\nbody ${index}` },
    })
    assert.equal(response.statusCode, 200, response.body)
  }
  const overQuota = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/demo-over',
    headers,
    payload: { content: '---\ntitle: Over\n---\nbody' },
  })
  assert.equal(overQuota.statusCode, 403, overQuota.body)
  assert.equal(overQuota.json().error, DEMO_DRAFT_QUOTA_DENIAL)

  const wrongKey = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/owner-scratch',
    headers: adminHeaders(auth, { [DEMO_OWNER_HEADER]: 'not-the-owner-key' }),
    payload: { content: '---\ntitle: Owner\n---\nbody' },
  })
  assert.equal(wrongKey.statusCode, 403, wrongKey.body)

  const ownerBypass = await app.inject({
    method: 'PUT',
    url: '/api/v1/admin/drafts/owner-scratch',
    headers: adminHeaders(auth, { [DEMO_OWNER_HEADER]: OWNER_KEY }),
    payload: { content: '---\ntitle: Owner\n---\nbody' },
  })
  assert.equal(ownerBypass.statusCode, 200, ownerBypass.body)
})
