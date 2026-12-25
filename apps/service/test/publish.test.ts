import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { hashPassword } from '../src/password'
import { publicBuildEnvironment } from '../src/publish'

const ADMIN_PASSWORD = 'test-password-12345'
const adminHash = await hashPassword(ADMIN_PASSWORD)
const ADMIN_ORIGIN = 'http://127.0.0.1:5173'

function originHeaders(origin: string) {
  return { origin, host: new URL(origin).host }
}

test('public builds receive only the fixed content, settings and origin inputs', () => {
  const env = publicBuildEnvironment({
    publicContentRoot: '/srv/content/public',
    siteSettingsPath: '/srv/content/site.yaml',
    publicOrigin: 'https://blog.example.com',
  })
  assert.equal(env.NORTHFRAME_PUBLIC_CONTENT_ROOT, '/srv/content/public')
  assert.equal(env.NORTHFRAME_SITE_SETTINGS_PATH, '/srv/content/site.yaml')
  assert.equal(env.NORTHFRAME_SITE_URL, 'https://blog.example.com')
  assert.equal(env.NODE_ENV, 'production')
  const publicRoot = path.resolve('/srv/content/public')
  const fallback = publicBuildEnvironment({
    publicContentRoot: publicRoot,
    publicOrigin: 'https://blog.example.com',
  })
  assert.equal(fallback.NORTHFRAME_SITE_SETTINGS_PATH, path.join(path.dirname(publicRoot), 'site.yaml'))
})

type PublishStatus = {
  state: string
  current: { id: string; files: number } | null
  previous: { id: string } | null
  history: Array<{ id: string }>
  lastError: string | null
}

async function service(
  t: test.TestContext,
  buildRunner: (stagingDir: string, log: (line: string) => void) => Promise<void>,
) {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-publish-'))
  const webOutputRoot = path.join(root, 'releases', 'current')
  const app = await buildApp(
    {
      NODE_ENV: 'test',
      NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
      NORTHFRAME_DRAFTS_ROOT: path.join(root, 'drafts'),
      NORTHFRAME_WEB_OUTPUT_ROOT: webOutputRoot,
      NORTHFRAME_PUBLIC_ORIGIN: 'http://localhost:3000',
      NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
      NORTHFRAME_ADMIN_USERNAME: 'admin',
      NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
    },
    { publishBuildRunner: buildRunner },
  )
  t.after(async () => {
    await app.close()
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
  })
  return { app, root, webOutputRoot }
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

function writeHeaders(auth: { cookie: string; csrfToken: string }) {
  return { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie, 'x-csrf-token': auth.csrfToken }
}

async function status(app: FastifyInstance, auth: { cookie: string }): Promise<PublishStatus> {
  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/publish/status',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(response.statusCode, 200)
  return response.json() as PublishStatus
}

async function waitSettled(app: FastifyInstance, auth: { cookie: string }) {
  const started = Date.now()
  while (Date.now() - started < 15_000) {
    const current = await status(app, auth)
    if (current.state === 'idle' || current.state === 'failed') return current
    await new Promise((resolve) => setTimeout(resolve, 60))
  }
  throw new Error('Timed out waiting for the publish build')
}

function validBuild(marker: string) {
  return async (stagingDir: string, log: (line: string) => void) => {
    await mkdir(path.join(stagingDir, '_next', 'static'), { recursive: true })
    await writeFile(path.join(stagingDir, 'index.html'), `<!doctype html><title>${marker}</title>`)
    await writeFile(path.join(stagingDir, '_next', 'static', 'chunk.js'), 'console.log(1)')
    log(`fake build ${marker}`)
  }
}

test('a clean build is scanned, measured and promoted atomically', async (t) => {
  const { app, webOutputRoot, root } = await service(t, validBuild('v1'))
  const auth = await login(app)

  const started = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/publish/build',
    headers: writeHeaders(auth),
  })
  assert.equal(started.statusCode, 202, started.body)

  const settled = await waitSettled(app, auth)
  assert.equal(settled.state, 'idle', settled.lastError ?? undefined)
  assert.equal(settled.lastError, null)
  assert.ok(settled.current)
  assert.equal(settled.previous, null)
  assert.equal(await readFile(path.join(webOutputRoot, 'index.html'), 'utf8'), '<!doctype html><title>v1</title>')

  const manifest = JSON.parse(await readFile(path.join(root, 'releases', 'release.json'), 'utf8'))
  assert.equal(manifest.current.id, settled.current!.id)
  assert.ok(manifest.current.files > 0)
})

test('concurrent builds are rejected and a failing build keeps the previous release', async (t) => {
  let fail = false
  const runner = async (stagingDir: string, log: (line: string) => void) => {
    if (fail) throw new Error('synthetic build failure')
    await validBuild('good')(stagingDir, log)
    // Keep the build alive long enough to test the single-flight guard.
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  const { app, webOutputRoot } = await service(t, runner)
  const auth = await login(app)

  const first = await app.inject({ method: 'POST', url: '/api/v1/admin/publish/build', headers: writeHeaders(auth) })
  assert.equal(first.statusCode, 202)
  const second = await app.inject({ method: 'POST', url: '/api/v1/admin/publish/build', headers: writeHeaders(auth) })
  assert.equal(second.statusCode, 409)
  const good = await waitSettled(app, auth)
  assert.equal(good.state, 'idle')

  fail = true
  const failing = await app.inject({ method: 'POST', url: '/api/v1/admin/publish/build', headers: writeHeaders(auth) })
  assert.equal(failing.statusCode, 202)
  const failed = await waitSettled(app, auth)
  assert.equal(failed.state, 'failed')
  assert.match(failed.lastError ?? '', /synthetic build failure/)
  assert.equal(failed.current?.id, good.current?.id)
  assert.equal(await readFile(path.join(webOutputRoot, 'index.html'), 'utf8'), '<!doctype html><title>good</title>')
})

test('private canaries and design previews in the output block promotion', async (t) => {
  const runner = async (stagingDir: string) => {
    await mkdir(path.join(stagingDir, 'design'), { recursive: true })
    await writeFile(path.join(stagingDir, 'index.html'), '<!doctype html><title>bad</title>')
    await writeFile(path.join(stagingDir, 'design', 'index.html'), '<!doctype html><title>lab</title>')
    await writeFile(path.join(stagingDir, 'leaked.txt'), 'DRAFT_CANARY_BODY_6b93ef')
  }
  const { app, webOutputRoot } = await service(t, runner)
  const auth = await login(app)

  await app.inject({ method: 'POST', url: '/api/v1/admin/publish/build', headers: writeHeaders(auth) })
  const failed = await waitSettled(app, auth)
  assert.equal(failed.state, 'failed')
  assert.equal(failed.current, null)
  // Nothing was promoted to the live directory.
  await assert.rejects(() => readFile(path.join(webOutputRoot, 'index.html'), 'utf8'))
})

test('real draft titles and body lines in the configured drafts root are canaries', async (t) => {
  const marker = 'UNPUBLISHED_DRAFT_FINGERPRINT_9a8b7c'
  const runner = async (stagingDir: string) => {
    await mkdir(path.join(stagingDir, '_next', 'static'), { recursive: true })
    await writeFile(path.join(stagingDir, 'index.html'), `<!doctype html><title>${marker}</title>`)
    await writeFile(path.join(stagingDir, '_next', 'static', 'chunk.js'), 'console.log(1)')
  }
  const { app, root, webOutputRoot } = await service(t, runner)
  await mkdir(path.join(root, 'drafts'), { recursive: true })
  await writeFile(path.join(root, 'drafts', 'secret-future-post.md'), [
    '---',
    `title: ${marker}`,
    'slug: secret-future-post',
    '---',
    '',
    `Body line that should stay private: ${marker}`,
    '',
  ].join('\n'))
  const auth = await login(app)

  await app.inject({ method: 'POST', url: '/api/v1/admin/publish/build', headers: writeHeaders(auth) })
  const failed = await waitSettled(app, auth)
  assert.equal(failed.state, 'failed')
  await assert.rejects(() => readFile(path.join(webOutputRoot, 'index.html'), 'utf8'))
})

test('rollback swaps the live and previous releases', async (t) => {
  let version = 'v1'
  const runner = async (stagingDir: string, log: (line: string) => void) => validBuild(version)(stagingDir, log)
  const { app, webOutputRoot } = await service(t, runner)
  const auth = await login(app)

  await app.inject({ method: 'POST', url: '/api/v1/admin/publish/build', headers: writeHeaders(auth) })
  const first = await waitSettled(app, auth)
  version = 'v2'
  await app.inject({ method: 'POST', url: '/api/v1/admin/publish/build', headers: writeHeaders(auth) })
  const second = await waitSettled(app, auth)
  assert.equal(second.state, 'idle')
  assert.equal(second.previous?.id, first.current!.id)
  assert.equal(await readFile(path.join(webOutputRoot, 'index.html'), 'utf8'), '<!doctype html><title>v2</title>')

  const rolledBack = await app.inject({ method: 'POST', url: '/api/v1/admin/publish/rollback', headers: writeHeaders(auth) })
  assert.equal(rolledBack.statusCode, 200, rolledBack.body)
  assert.equal(rolledBack.json().current.id, first.current!.id)
  assert.equal(rolledBack.json().previous.id, second.current!.id)
  assert.equal(await readFile(path.join(webOutputRoot, 'index.html'), 'utf8'), '<!doctype html><title>v1</title>')
})

test('older releases stay in history and can be restored directly', async (t) => {
  let version = 'v1'
  const runner = async (stagingDir: string, log: (line: string) => void) => validBuild(version)(stagingDir, log)
  const { app, webOutputRoot } = await service(t, runner)
  const auth = await login(app)

  const build = async (next: string) => {
    version = next
    await app.inject({ method: 'POST', url: '/api/v1/admin/publish/build', headers: writeHeaders(auth) })
    const settled = await waitSettled(app, auth)
    assert.equal(settled.state, 'idle', settled.lastError ?? undefined)
    return settled
  }

  const first = await build('v1')
  await build('v2')
  const third = await build('v3')
  assert.ok(third.previous)
  assert.equal(third.history.length, 1)
  assert.equal(third.history[0]?.id, first.current!.id)

  const restored = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/publish/rollback',
    headers: { ...writeHeaders(auth), 'content-type': 'application/json' },
    payload: { releaseId: first.current!.id },
  })
  assert.equal(restored.statusCode, 200, restored.body)
  assert.equal(restored.json().current.id, first.current!.id)
  assert.equal(restored.json().previous.id, third.current!.id)
  assert.equal(restored.json().history.length, 1)
  assert.equal(restored.json().history[0].id, third.previous!.id)
  assert.equal(await readFile(path.join(webOutputRoot, 'index.html'), 'utf8'), '<!doctype html><title>v1</title>')

  const back = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/publish/rollback',
    headers: { ...writeHeaders(auth), 'content-type': 'application/json' },
    payload: {},
  })
  assert.equal(back.statusCode, 200, back.body)
  assert.equal(back.json().current.id, third.current!.id)
  assert.equal(await readFile(path.join(webOutputRoot, 'index.html'), 'utf8'), '<!doctype html><title>v3</title>')

  const missing = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/publish/rollback',
    headers: { ...writeHeaders(auth), 'content-type': 'application/json' },
    payload: { releaseId: 'ffffffffffff' },
  })
  assert.equal(missing.statusCode, 404)
})

test('rollback and build share one single-flight guard', async (t) => {
  let version = 'v1'
  const runner = async (stagingDir: string, log: (line: string) => void) => {
    await validBuild(version)(stagingDir, log)
    if (version === 'v3') await new Promise((resolve) => setTimeout(resolve, 200))
  }
  const { app, webOutputRoot } = await service(t, runner)
  const auth = await login(app)

  await app.inject({ method: 'POST', url: '/api/v1/admin/publish/build', headers: writeHeaders(auth) })
  const first = await waitSettled(app, auth)
  version = 'v2'
  await app.inject({ method: 'POST', url: '/api/v1/admin/publish/build', headers: writeHeaders(auth) })
  const second = await waitSettled(app, auth)
  assert.equal(second.state, 'idle')

  const [rollbackOne, rollbackTwo] = await Promise.all([
    app.inject({ method: 'POST', url: '/api/v1/admin/publish/rollback', headers: writeHeaders(auth) }),
    app.inject({ method: 'POST', url: '/api/v1/admin/publish/rollback', headers: writeHeaders(auth) }),
  ])
  assert.deepEqual([rollbackOne.statusCode, rollbackTwo.statusCode].sort(), [200, 409])

  // After the rollbacks settle, a build immediately followed by a rollback in
  // the same tick must still be serialized.
  version = 'v3'
  const startBuild = app.inject({
    method: 'POST', url: '/api/v1/admin/publish/build', headers: writeHeaders(auth),
  })
  const [buildResponse, rollbackWhileBuilding] = await Promise.all([
    startBuild,
    app.inject({
      method: 'POST',
      url: '/api/v1/admin/publish/rollback',
      headers: { ...writeHeaders(auth), 'content-type': 'application/json' },
      payload: { releaseId: first.current!.id },
    }),
  ])
  assert.equal(buildResponse.statusCode, 202)
  assert.equal(rollbackWhileBuilding.statusCode, 409)
  const settled = await waitSettled(app, auth)
  assert.equal(settled.state, 'idle', settled.lastError ?? undefined)
  await readFile(path.join(webOutputRoot, 'index.html'), 'utf8')
})

test('rollback endpoint is rate limited', async (t) => {
  const { app } = await service(t, validBuild('x'))
  const auth = await login(app)
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/publish/rollback',
      headers: writeHeaders(auth),
    })
    assert.equal(response.statusCode, 400)
  }
  const limited = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/publish/rollback',
    headers: writeHeaders(auth),
  })
  assert.equal(limited.statusCode, 429)
  assert.ok(Number(limited.headers['retry-after']) > 0)
})

test('publish endpoints enforce authentication, CSRF and the admin hostname', async (t) => {
  const { app } = await service(t, validBuild('x'))
  const auth = await login(app)

  const unauthenticated = await app.inject({ method: 'POST', url: '/api/v1/admin/publish/build', headers: originHeaders(ADMIN_ORIGIN) })
  assert.equal(unauthenticated.statusCode, 401)
  const noCsrf = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/publish/build',
    headers: { ...originHeaders(ADMIN_ORIGIN), cookie: auth.cookie },
  })
  assert.equal(noCsrf.statusCode, 403)
  const onPublicHost = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/publish/build',
    headers: { origin: 'http://localhost:3000', host: 'localhost:3000', cookie: auth.cookie, 'x-csrf-token': auth.csrfToken },
  })
  assert.equal(onPublicHost.statusCode, 404)
  const rollbackWithoutPrevious = await app.inject({ method: 'POST', url: '/api/v1/admin/publish/rollback', headers: writeHeaders(auth) })
  assert.equal(rollbackWithoutPrevious.statusCode, 400)
})

test('publishing into the Next.js source output directory is refused', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'northframe-publish-src-'))
  const app = await buildApp(
    {
      NODE_ENV: 'test',
      NORTHFRAME_STORAGE_ROOT: path.join(root, 'storage'),
      NORTHFRAME_DRAFTS_ROOT: path.join(root, 'drafts'),
      // Deliberately the default: apps/web/out.
      NORTHFRAME_PUBLIC_ORIGIN: 'http://localhost:3000',
      NORTHFRAME_ADMIN_ORIGIN: ADMIN_ORIGIN,
      NORTHFRAME_ADMIN_USERNAME: 'admin',
      NORTHFRAME_ADMIN_PASSWORD_HASH: adminHash,
    },
    { publishBuildRunner: validBuild('x') },
  )
  t.after(async () => {
    await app.close()
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
  })
  const auth = await login(app)
  const response = await app.inject({ method: 'POST', url: '/api/v1/admin/publish/build', headers: writeHeaders(auth) })
  assert.equal(response.statusCode, 400)
  assert.match(response.body, /dedicated release directory/)
})
