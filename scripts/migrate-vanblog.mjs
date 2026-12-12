#!/usr/bin/env node
/**
 * Read-only VanBlog snapshot importer.
 *
 * Inputs are public API JSON and an explicit id -> slug/path map. Nothing is
 * written back to VanBlog. Media files are NOT copied; the report contains the
 * exact source/target mapping for the owner to place under the media root.
 *
 * Usage:
 *   node scripts/migrate-vanblog.mjs \
 *     --api-json <public-article-json> \
 *     --slug-map <map.json> \
 *     --out-public content/public/posts \
 *     --out-private content/migration/private \
 *     --out-unpublished content/migration/unpublished \
 *     --media-csv content/migration/vanblog-media.csv \
 *     --report content/migration/vanblog-report.json
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import YAML from 'yaml'

const args = process.argv.slice(2)
function arg(name, fallback) {
  const index = args.indexOf(`--${name}`)
  return index === -1 ? fallback : args[index + 1]
}

const apiPath = arg('api-json')
const mapPath = arg('slug-map')
const outPublic = arg('out-public', 'content/public/posts')
const outPrivate = arg('out-private', 'content/migration/private')
const outUnpublished = arg('out-unpublished', 'content/migration/unpublished')
const mediaCsvPath = arg('media-csv', 'content/migration/vanblog-media.csv')
const reportPath = arg('report', 'content/migration/vanblog-report.json')
const sourceMarkdownDir = arg('source-markdown', '')
const mediaRoot = arg('media-root', 'storage/media')
const italicCaptions = args.includes('--italic-captions')

if (!apiPath || !mapPath) {
  console.error('Usage: node scripts/migrate-vanblog.mjs --api-json <json> --slug-map <json> [--source-markdown <dir>]')
  process.exit(2)
}

const api = JSON.parse(await fs.readFile(apiPath, 'utf8'))
const articles = api?.data?.articles
if (!Array.isArray(articles)) throw new Error('API JSON does not contain data.articles')
const slugMap = JSON.parse(await fs.readFile(mapPath, 'utf8'))

const media = new Map()
const warnings = []
const imported = []
const privateArticles = []
const unpublished = []

function decodePathname(value) {
  try { return decodeURIComponent(value) } catch { return value }
}

function safeBasename(source) {
  const basename = decodePathname(path.posix.basename(source))
  const extension = path.extname(basename)
  const stem = basename.slice(0, basename.length - extension.length)
  const safeStem = stem.normalize('NFKC').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
  return `${safeStem || 'asset'}${extension.toLowerCase()}`
}

function mediaTarget(source) {
  if (media.has(source)) return media.get(source).target
  let targetName = safeBasename(source)
  const collision = [...media.values()].some((item) => item.target === `/media/vanblog/${targetName}`)
  if (collision) {
    const suffix = createHash('sha256').update(source).digest('hex').slice(0, 8)
    const extension = path.extname(targetName)
    targetName = `${targetName.slice(0, targetName.length - extension.length)}-${suffix}${extension}`
  }
  const staticRelative = source.replace(/^https?:\/\/blog\.polaristation\.fun/, '').replace(/^\/static\//, '')
  const target = `/media/vanblog/${targetName}`
  media.set(source, {
    source,
    sourcePath: source.startsWith('/static/')
      ? `/opt/vanblog/data/static/${staticRelative}`
      : `/opt/vanblog/data/static/${source.replace(/^\//, '')}`,
    target,
    targetFile: `storage/media/vanblog/${targetName}`,
    articles: [],
  })
  return target
}

function collectMedia(body, title) {
  const sources = new Set()
  for (const match of body.matchAll(/(?:https?:\/\/blog\.polaristation\.fun)?(\/static\/(?:img|doc)\/[^\s)"<>]+)/g)) {
    sources.add(match[1])
  }
  for (const match of body.matchAll(/(?:src|href)=["'](\/favicon\.jpg)["']/g)) sources.add(match[1])
  for (const source of sources) {
    const target = mediaTarget(source)
    const record = media.get(source)
    if (!record.articles.includes(title)) record.articles.push(title)
    body = body.split(`https://blog.polaristation.fun${source}`).join(target)
    body = body.split(source).join(target)
  }
  return body
}

function rewriteIframes(body) {
  return body.replace(/<iframe\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/iframe>/gi, (_full, source) => {
    const target = source.includes('/static/') ? mediaTarget(source) : source
    const name = decodePathname(path.posix.basename(source))
    return `> 附件：[${name}](${target})`
  })
}

function convertCallouts(body) {
  return body.replace(/^:::(tip|note|info|warning|danger|success)\{title="([^"]*)"\}$/gm, ':::$1 $2')
}

const imageDimensions = new Map()

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

async function reserveImageSpace(body) {
  const lines = body.replace(/\r\n/g, '\n').split('\n')
  let fence = null
  const output = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null
      output.push(line)
      continue
    }
    if (marker) { fence = marker; output.push(line); continue }
    const image = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/.exec(line)
    if (!image) { output.push(line); continue }
    const [, alt = '', src = '', markdownTitle = ''] = image
    if (!src.startsWith('/media/')) { output.push(line); continue }
    let caption = markdownTitle.trim()
    if (!caption && italicCaptions) {
      let next = index + 1
      while (next < lines.length && !(lines[next] ?? '').trim()) next += 1
      const italic = /^\*([^*\n]+)\*$/.exec((lines[next] ?? '').trim())
      if (italic) {
        caption = italic[1].trim()
        index = next
      }
    }
    let dimensions = imageDimensions.get(src)
    if (dimensions === undefined) {
      const file = path.join(mediaRoot, src.replace(/^\/media\//, ''))
      try {
        const metadata = await sharp(file).metadata()
        dimensions = metadata.width && metadata.height ? { width: metadata.width, height: metadata.height } : null
      } catch {
        dimensions = null
      }
      imageDimensions.set(src, dimensions)
    }
    if (!dimensions) {
      output.push(line)
      continue
    }
    const img = `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="${dimensions.width}" height="${dimensions.height}">`
    output.push(
      caption
        ? `<figure>${img}<figcaption>${escapeHtml(caption.replace(/[*_`]/g, ''))}</figcaption></figure>`
        : img,
      '',
    )
  }
  return output.join('\n')
}

function normalizeMath(body) {
  const lines = body.replace(/\r\n/g, '\n').split('\n')
  let fence = null
  let blockMath = false
  return lines.map((line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null
      return line
    }
    if (marker) { fence = marker; return line }
    if (line.trim() === '$') {
      blockMath = !blockMath
      return '$$'
    }
    if (blockMath) return line
    return line
      .replace(/\\\(/g, '$')
      .replace(/\\\)/g, '$')
      .replace(/\\\[/g, '$$')
      .replace(/\\\]/g, '$$')
  }).join('\n')
}

function shiftHeadings(body, delta) {
  const lines = body.replace(/\r\n/g, '\n').split('\n')
  let fence = null
  return lines.map((line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null
      return line
    }
    if (marker) { fence = marker; return line }
    const heading = /^(#{1,6})(\s+.*)$/.exec(line)
    if (!heading) return line
    const level = Math.max(2, Math.min(6, heading[1].length + delta))
    return `${'#'.repeat(level)}${heading[2]}`
  }).join('\n')
}

function cleanInline(value) {
  return value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[(?:x| )\]/gi, ' ')
    .replace(/[*_~`|]/g, '')
    .replace(/^\s*(?:#{1,6}|>|[-+*]|\d+\.)\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const PHOTO_JOURNAL_IDS = new Set([10, 17])
const PROJECT_LOG_IDS = new Set([18])
const IMAGE_LINE = /^!\[[^\]]*\]\([^)]*\)\s*$/

function templateFor(id) {
  if (PHOTO_JOURNAL_IDS.has(id)) return 'photo-journal'
  if (PROJECT_LOG_IDS.has(id)) return 'project-log'
  return 'metro-technical'
}

function gallery(images) {
  return `:::gallery\n${images.join('\n')}\n:::`
}

function photoJournalBody(body) {
  const lines = body.split('\n')
  const preamble = []
  const sections = []
  let current = null
  for (const line of lines) {
    const heading = /^(#{2,6})\s+(.+?)\s*$/.exec(line)
    if (heading) {
      if (current) sections.push(current)
      current = { heading: line, title: heading[2], lines: [] }
    } else if (current) {
      current.lines.push(line)
    } else {
      preamble.push(line)
    }
  }
  if (current) sections.push(current)

  const output = [...preamble]
  let pendingTitles = []

  for (const section of sections) {
    const images = section.lines.filter((line) => IMAGE_LINE.test(line))
    const others = section.lines.filter((line) => !IMAGE_LINE.test(line))
    const meaningful = others.join('\n').replace(/<!--[\s\S]*?-->/g, '').trim()
    if (images.length === 0) {
      if (!meaningful) {
        pendingTitles.push(section.title)
      } else {
        output.push(...pendingTitles.map((title) => `## ${title}`))
        pendingTitles = []
        output.push(section.heading, ...others)
      }
      continue
    }
    const title = [...pendingTitles, section.title].filter(Boolean).join('、')
    output.push(`## ${title}`, '')
    if (meaningful) output.push(...others, '')
    output.push(gallery(images), '')
    pendingTitles = []
  }
  if (pendingTitles.length > 0) output.push(...pendingTitles.map((title) => `## ${title}`))
  return output.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

function projectLogHeadings(body) {
  const lines = body.replace(/\r\n/g, '\n').split('\n')
  let fence = null
  return lines.map((line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null
      return line
    }
    if (marker) { fence = marker; return line }
    const heading = /^(#{1,6})\s+(.+?)\s*$/.exec(line)
    if (!heading) return line
    const level = /^\[DevLog\s*#\d+\]/i.test(heading[2])
      ? 2
      : Math.max(3, heading[1].length)
    return `${'#'.repeat(level)} ${heading[2]}`
  }).join('\n')
}

function plainSummary(body) {
  const excerpt = body.split(/<!--\s*more\s*-->/i)[0]
    .replace(/```[\s\S]*?```/g, '\n\n')
    .replace(/^:::.+$/gm, '')
    .replace(/<!--[\s\S]*?-->/g, '')
  const blocks = excerpt.split(/\n\s*\n/).map(cleanInline).filter((block) => block.length >= 30)
  let summary = blocks[0] ?? cleanInline(excerpt)
  if (summary.length > 180) {
    const cut = summary.slice(0, 180)
    const boundary = Math.max(...['。', '！', '？', '.', '!', '?', '；', ';'].map((mark) => cut.lastIndexOf(mark)))
    summary = boundary >= 80 ? cut.slice(0, boundary + 1) : `${cut.trimEnd()}…`
  }
  return summary
}

function normalizeTags(tags) {
  const seen = new Set()
  const result = []
  for (const raw of Array.isArray(tags) ? tags : []) {
    const tag = String(raw).replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 40)
    if (!tag || seen.has(tag)) continue
    seen.add(tag)
    result.push(tag)
  }
  return result.slice(0, 16)
}

function frontmatter(metadata) {
  const lines = [
    '---',
    `title: ${JSON.stringify(metadata.title)}`,
    `slug: ${JSON.stringify(metadata.slug)}`,
    `summary: ${JSON.stringify(metadata.summary)}`,
    `publishedAt: ${JSON.stringify(metadata.publishedAt)}`,
  ]
  if (metadata.updatedAt) lines.push(`updatedAt: ${JSON.stringify(metadata.updatedAt)}`)
  lines.push(`category: ${JSON.stringify(metadata.category)}`)
  lines.push(`tags: [${metadata.tags.map((tag) => JSON.stringify(tag)).join(', ')}]`)
  lines.push(`top: ${metadata.top}`)
  lines.push(`template: ${metadata.template}`)
  lines.push('visibility: public')
  lines.push('---', '')
  return lines.join('\n')
}

function featureFlags(body) {
  return {
    images: (body.match(/!\[[^\]]*\]\(/g) ?? []).length,
    mermaid: /```mermaid\b/.test(body),
    math: /\$\$[\s\S]*?\$\$|\\\([\s\S]*?\\\)/.test(body),
    rawHtml: /<[a-z][^>]*>/i.test(body),
    iframe: /<iframe\b/i.test(body),
    directives: /^:::/m.test(body),
    moreMarker: /<!--\s*more\s*-->/i.test(body),
  }
}

function slugFor(article) {
  const entry = slugMap[String(article.id)]
  if (!entry) return null
  return typeof entry === 'string' ? entry : entry.slug
}

function oldPathFor(article) {
  const entry = slugMap[String(article.id)]
  return typeof entry === 'object' ? entry.oldPath : undefined
}

await fs.mkdir(outPublic, { recursive: true })
await fs.mkdir(outPrivate, { recursive: true })
await fs.mkdir(outUnpublished, { recursive: true })
await fs.mkdir(path.dirname(mediaCsvPath), { recursive: true })
await fs.mkdir(path.dirname(reportPath), { recursive: true })

for (const article of articles) {
  if (article.deleted || article.hidden) continue
  const slug = slugFor(article)
  if (!slug) {
    warnings.push(`No slug mapping for id ${article.id}: ${article.title}`)
    continue
  }
  let body = String(article.content ?? '').replace(/\r\n/g, '\n')
  body = rewriteIframes(body)
  body = collectMedia(body, article.title)
  body = convertCallouts(body)
  body = normalizeMath(body)
  const template = templateFor(article.id)
  body = template === 'project-log'
    ? projectLogHeadings(body)
    : shiftHeadings(body, template === 'photo-journal' ? 0 : 1)
  body = body.trim() + '\n'
  if (template === 'photo-journal') body = photoJournalBody(body)
  else body = await reserveImageSpace(body)
  const metadata = {
    title: article.title,
    slug,
    summary: plainSummary(body) || article.title,
    publishedAt: article.createdAt,
    updatedAt: article.updatedAt,
    category: article.category || '未分类',
    tags: normalizeTags(article.tags),
    top: Number.isInteger(article.top) ? article.top : 0,
    template,
  }
  const output = frontmatter(metadata) + body
  const flags = featureFlags(body)
  const record = { id: article.id, title: article.title, slug, oldPath: oldPathFor(article), flags }
  if (article.private) {
    const target = path.join(outPrivate, `${slug}.md`)
    await fs.writeFile(target, output)
    privateArticles.push({ ...record, file: target })
  } else {
    const target = path.join(outPublic, `${slug}.md`)
    await fs.writeFile(target, output)
    imported.push({ ...record, file: target })
  }
}

// Local Markdown files absent from the public API are preserved separately;
// they are not silently published.
if (sourceMarkdownDir) {
  const titles = new Set(articles.map((article) => article.title))
  const files = (await fs.readdir(sourceMarkdownDir)).filter((file) => file.endsWith('.md'))
  for (const file of files) {
    const source = await fs.readFile(path.join(sourceMarkdownDir, file), 'utf8')
    const match = /^---\n([\s\S]*?)\n---\n?/.exec(source.replace(/\r\n/g, '\n'))
    if (!match) continue
    const parsed = YAML.parse(match[1]) ?? {}
    if (titles.has(parsed.title)) continue
    const target = path.join(outUnpublished, file)
    await fs.writeFile(target, source)
    unpublished.push({ title: parsed.title, file: target })
  }
}

const mediaRows = [...media.values()].sort((a, b) => a.source.localeCompare(b.source))
const csvEscape = (value) => `"${String(value).replace(/"/g, '""')}"`
const csv = [
  ['source_url', 'server_source_path', 'target_url', 'target_file', 'articles'].join(','),
  ...mediaRows.map((row) => [row.source, row.sourcePath, row.target, row.targetFile, row.articles.join(' | ')].map(csvEscape).join(',')),
].join('\n')
await fs.writeFile(mediaCsvPath, `${csv}\n`)

const report = {
  generatedAt: new Date().toISOString(),
  source: { apiJson: path.resolve(apiPath), slugMap: path.resolve(mapPath), markdownDir: sourceMarkdownDir ? path.resolve(sourceMarkdownDir) : null },
  counts: { public: imported.length, private: privateArticles.length, unpublished: unpublished.length, media: mediaRows.length },
  public: imported,
  private: privateArticles,
  unpublished,
  media: { csv: path.resolve(mediaCsvPath), sourceRoot: '/opt/vanblog/data/static', targetRoot: 'storage/media/vanblog', rows: mediaRows },
  warnings,
  limitations: [
    'Mermaid code blocks are preserved; the public site renders them client-side.',
    'KaTeX math is preserved and rendered by the shared Markdown pipeline.',
    'Raw HTML is passed through the shared allowlist sanitizer; iframe embeds become PDF links.',
    'This script only reports media targets; run import-vanblog-media.mjs to copy them before publishing.',
    'VanBlog aggregate view counts are not present in the public API snapshot.',
  ],
}
await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`)

console.log(JSON.stringify(report.counts))
console.log(`report: ${path.resolve(reportPath)}`)
console.log(`media:  ${path.resolve(mediaCsvPath)}`)
for (const warning of warnings) console.log(`warning: ${warning}`)
