import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { lstat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readPrivatePost, type PrivatePost } from '@northframe/content'
import { Markdown } from '@northframe/ui/markdown-full'
import { randomToken, tokenDigest, verifyArticlePassword } from './password'

export const GRANT_TTL_MS = 24 * 60 * 60 * 1000

export function grantCookieName(slug: string) {
  return `nf_grant_${slug}`
}

/** sha256 of the stored passwordHash string: rotating the password revokes grants. */
export function passwordVersionDigest(passwordHash: string) {
  return createHash('sha256').update(passwordHash, 'utf8').digest('hex')
}

export async function loadPrivateArticle(privateContentRoot: string, slug: string): Promise<PrivatePost | null> {
  const filePath = path.join(privateContentRoot, 'posts', `${slug}.md`)
  const info = await lstat(filePath).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  })
  if (!info) return null
  return readPrivatePost(filePath)
}

interface DatabaseLike {
  createGrant(input: { slug: string; tokenHash: string; passwordDigest: string; createdAt: string; expiresAt: string }): void
  findGrant(tokenHash: string, now: string): { slug: string; password_digest: string } | undefined
  pruneGrants(slug: string): void
}

export function hasValidGrant(
  database: DatabaseLike,
  cookies: Record<string, string | undefined>,
  slug: string,
  passwordHash: string,
  now: Date,
) {
  const token = cookies[grantCookieName(slug)]
  if (!token) return false
  const grant = database.findGrant(tokenDigest(token), now.toISOString())
  if (!grant || grant.slug !== slug) return false
  // Password rotation invalidates previously issued grants immediately.
  return grant.password_digest === passwordVersionDigest(passwordHash)
}

export function issueGrant(
  database: DatabaseLike,
  slug: string,
  passwordHash: string,
  now: Date,
) {
  const token = randomToken()
  database.createGrant({
    slug,
    tokenHash: tokenDigest(token),
    passwordDigest: passwordVersionDigest(passwordHash),
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + GRANT_TTL_MS).toISOString(),
  })
  database.pruneGrants(slug)
  return token
}

export async function checkArticlePassword(post: PrivatePost, candidate: string) {
  return verifyArticlePassword(candidate, post.metadata.passwordHash)
}

const PRIVATE_MEDIA_PREFIX = '/private-media/'

/** Does the article source reference this private-media file? */
export function articleReferencesPrivateMedia(content: string, digest: string) {
  return content.includes(`${PRIVATE_MEDIA_PREFIX}`) && content.includes(`${digest}.webp`)
}

/**
 * Rewrite `/private-media/<ab>/<cd>/<digest>.webp` into an article-scoped URL
 * so the same file is only reachable for the article that references it.
 */
export function rewritePrivateMediaUrls(html: string, slug: string) {
  return html.split(`${PRIVATE_MEDIA_PREFIX}`).join(`/private/${encodeURIComponent(slug)}/media/`)
}

const serviceRequire = createRequire(import.meta.url)
// KaTeX HTML needs its stylesheet; fonts are same-origin files under
// /fonts/katex so the private shell stays offline-safe and self-contained.
const KATEX_CSS = readFileSync(serviceRequire.resolve('katex/dist/katex.min.css'), 'utf8')
  .replaceAll('url(fonts/', 'url(/fonts/katex/')

const PAGE_CSS = `
${KATEX_CSS}
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--page, #f7f7f4); color: var(--ink, #1d1f21);
  font-family: 'Segoe UI Variable','Segoe UI','Noto Sans SC',system-ui,sans-serif; }
main { max-width: 760px; margin: 0 auto; padding: 48px 24px 80px; }
header.private-header { border-bottom: 1px solid var(--line, #d8d8d2); }
.private-inner { max-width: 760px; margin: 0 auto; padding: 20px 24px;
  display: flex; justify-content: space-between; align-items: baseline; gap: 16px;
  font-family: 'Cascadia Code',ui-monospace,monospace; font-size: 12px; }
.private-inner .brand { font-weight: 600; letter-spacing: 0.04em; }
.private-inner .scope { color: var(--muted, #5c6066); text-transform: uppercase; }
h1 { font-size: 34px; line-height: 1.25; margin: 24px 0 12px; font-weight: 650; }
.meta { color: var(--muted, #5c6066); font-size: 12px; font-family: 'Cascadia Code',ui-monospace,monospace;
  margin-bottom: 32px; display: flex; gap: 16px; flex-wrap: wrap; }
.prose { font-size: 17px; line-height: 1.95; }
.prose h1, .prose h2, .prose h3 { line-height: 1.35; margin: 2em 0 0.6em; font-weight: 600; }
.prose h2 { font-size: 24px; } .prose h3 { font-size: 20px; }
.prose p { margin: 1em 0; }
.prose a { color: var(--accent, #1f66d1); text-decoration: none; border-bottom: 1px solid currentColor; }
.prose code { font-family: 'Cascadia Code',ui-monospace,monospace; font-size: 0.88em;
  background: var(--surface-subtle, #ecece7); padding: 2px 5px; }
.prose pre { background: #14171c; color: #e8edf4; padding: 16px; overflow-x: auto; line-height: 1.7; }
.prose pre code { background: transparent; padding: 0; }
.prose blockquote { margin: 1.5em 0; padding: 4px 0 4px 16px; border-left: 3px solid var(--accent, #1f66d1);
  color: var(--muted, #5c6066); }
.prose img { max-width: 100%; height: auto; }
.table-scroll { max-width: 100%; overflow-x: auto; }
.prose table { border-collapse: collapse; width: 100%; font-size: 14px; }
.prose th, .prose td { border: 1px solid var(--line, #d8d8d2); padding: 8px 12px; text-align: left; }
.prose ul, .prose ol { padding-left: 1.4em; }
.nf-callout { margin: 24px 0; padding: 16px 20px; border: 1px solid var(--line, #d8d8d2);
  border-left: 3px solid var(--line-strong, #a7a79f); background: var(--surface-subtle, #ecece7); }
.nf-callout--info { border-left-color: var(--accent, #1f66d1); }
.nf-callout--tip, .nf-callout--success { border-left-color: #107c10; }
.nf-callout--warning { border-left-color: #9a6200; }
.nf-callout--danger { border-left-color: #c42b1c; }
.nf-callout-head { display: flex; gap: 8px; margin-bottom: 8px; color: var(--muted, #5c6066);
  font-family: 'Cascadia Code',ui-monospace,monospace; font-size: 11px; letter-spacing: 0.08em; }
.nf-callout-kind { letter-spacing: 0.1em; }
.nf-callout-title { color: var(--ink, #1d1f21); letter-spacing: 0; font-size: 12px; }
.nf-details { margin: 24px 0; padding: 12px 16px; border: 1px solid var(--line, #d8d8d2);
  background: var(--surface-subtle, #ecece7); }
.nf-details summary { cursor: pointer; font-family: 'Cascadia Code',ui-monospace,monospace; font-size: 12px; }
.nf-gallery { margin: 32px 0; padding-block: 24px; border-block: 1px solid var(--line, #d8d8d2); }
.nf-gallery-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 16px; }
.nf-gallery-grid figure { margin: 0; }
.nf-gallery-grid img { width: 100%; height: auto; border: 1px solid var(--line, #d8d8d2); display: block; }
.nf-gallery-grid figcaption { margin-top: 8px; color: var(--muted, #5c6066);
  font-family: 'Cascadia Code',ui-monospace,monospace; font-size: 11px; }
.nf-gallery-title { margin-bottom: 16px; color: var(--muted, #5c6066);
  font-family: 'Cascadia Code',ui-monospace,monospace; font-size: 11px; letter-spacing: 0.1em; }
.unlock-form { margin-top: 32px; display: grid; gap: 12px; max-width: 420px; }
.unlock-form label { font-size: 13px; color: var(--muted, #5c6066); }
.unlock-form input { padding: 10px 12px; border: 1px solid var(--line, #d8d8d2); border-radius: 0;
  background: var(--surface, #fff); color: inherit; font-size: 15px; }
.unlock-form button { padding: 10px 16px; border: 1px solid var(--ink, #1d1f21); border-radius: 0;
  background: var(--ink, #1d1f21); color: var(--page, #f7f7f4); font-size: 14px; cursor: pointer; }
.unlock-error { color: #b3261e; font-size: 13px; }
@media (prefers-color-scheme: dark) {
  :root { --page: #14161a; --ink: #e8eaee; --line: #33373d; --muted: #9aa1ab;
    --surface: #1b1e23; --surface-subtle: #23272e; --accent: #7aa8ff; }
}
`

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function shell(title: string, body: string) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<meta name="robots" content="noindex,nofollow,noarchive"/>
<title>${escapeHtml(title)} | Polari_S_tation</title>
<style>${PAGE_CSS}</style></head><body>
<header class="private-header"><div class="private-inner">
<span class="brand">Polari_S_tation</span><span class="scope">Private / 授权阅读</span>
</div></header><main>${body}</main></body></html>`
}

export function unlockPage(slug: string, errorMessage?: string) {
  const action = `/private/${encodeURIComponent(slug)}/`
  return shell('受保护的文章', `
<h1>这是一篇受保护的文章。</h1>
<p class="meta"><span>需要文章密码</span></p>
<p>请输入作者提供的密码以阅读本文。授权仅对这篇文章有效，密码轮换后需要重新验证。</p>
<form class="unlock-form" method="post" action="${action}">
  <label for="private-password">文章密码</label>
  <input id="private-password" name="password" type="password" required autocomplete="off" maxlength="256"/>
  ${errorMessage ? `<p class="unlock-error" role="alert">${escapeHtml(errorMessage)}</p>` : ''}
  <button type="submit">解锁阅读</button>
</form>`)
}

export function renderPrivateArticle(post: PrivatePost, slug: string) {
  // Same renderer and sanitization pipeline as the public static site.
  const body = rewritePrivateMediaUrls(
    renderToStaticMarkup(createElement(Markdown, null, post.content)),
    slug,
  )
  const metadata = post.metadata
  return shell(metadata.title, `
<h1>${escapeHtml(metadata.title)}</h1>
<div class="meta">
  <span>${escapeHtml(metadata.category)}</span>
  <time>${escapeHtml(metadata.publishedAt)}</time>
  <span>私密文章 · 禁止缓存</span>
</div>
${body}`)
}
