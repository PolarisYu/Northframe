/**
 * Canonicalisation applied to Vditor IR output before it is stored or exported.
 *
 * Vditor serialises its IR DOM through Lute, which normalises some Markdown
 * constructs. Most of that is harmless, but task-list items gain one extra space
 * after the checkbox on every parse/serialise cycle, so repeated open/save would
 * grow the source without bound. These rules make serialisation idempotent while
 * leaving prose, hard line breaks and code content intact (whitespace-only lines
 * inside fences are emptied once because Lute re-indents them on every pass).
 */

export interface LuteLike {
  VditorIRDOM2Md(html: string): string
}

/**
 * Lute drops `<br>` when it serialises an IR DOM back to Markdown, which would
 * silently remove every hard line break in a legacy article. Temporarily replace
 * each real `<br>` element with an invisible private-use token before
 * serialisation, then restore it according to the surrounding block.
 */
const BR_TOKEN = '\uE000NFBR\uE001'

export function detectEol(markdown: string) {
  return markdown.includes('\r\n') ? '\r\n' : '\n'
}

function isTableDelimiter(line: string) {
  if (!/^\s*\|/.test(line) || !/\|\s*$/.test(line)) return false
  const cells = line.trim().slice(1, -1).split('|')
  if (cells.length === 0) return false
  return cells.every((cell) => /^\s*:?-+:?\s*$/.test(cell))
}

function normaliseDelimiterCell(cell: string) {
  const trimmed = cell.trim()
  const left = trimmed.startsWith(':')
  const right = trimmed.endsWith(':')
  if (left && right) return ':---:'
  if (left) return ':---'
  if (right) return '---:'
  return '---'
}

function normaliseTableDelimiter(line: string) {
  const cells = line.trim().slice(1, -1).split('|').map(normaliseDelimiterCell)
  return `| ${cells.join(' | ')} |`
}

function fenceMarker(line: string) {
  const match = /^\s*(`{3,}|~{3,})/.exec(line)
  return match?.[1] ?? null
}

function normaliseBody(body: string) {
  const lines = body.split('\n')
  let fence: string | null = null

  const normalised = lines.map((line) => {
    const marker = fenceMarker(line)
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) {
        fence = null
        return line
      }
      // Lute re-indents whitespace-only lines inside fenced code on every pass.
      // Emptying them once makes repeated saves converge.
      return line.trim() === '' ? '' : line
    }
    if (marker) {
      fence = marker
      return line
    }
    if (line.trim() === '') return ''

    const task = /^(\s*[-*+] \[[ xX]\])\s+(.*)$/.exec(line)
    if (task) return `${task[1]?.replace('[X]', '[x]')} ${task[2] ?? ''}`

    if (isTableDelimiter(line)) return normaliseTableDelimiter(line)

    return line
  })

  return normalised.join('\n')
}

function ensureFrontmatterGap(markdown: string) {
  const lines = markdown.split('\n')
  if (lines[0]?.trim() !== '---') return markdown
  const close = lines.findIndex((line, index) => index > 0 && line.trim() === '---')
  if (close === -1 || close >= lines.length - 1) return markdown
  if ((lines[close + 1] ?? '').trim() === '') return markdown
  lines.splice(close + 1, 0, '')
  return lines.join('\n')
}

function restoreHardBreaks(line: string) {
  if (!line.includes(BR_TOKEN)) return line

  const leading = /^\s*/.exec(line)?.[0] ?? ''
  const trimmed = line.slice(leading.length)

  // These blocks cannot contain a two-space hard break; keep a literal <br>.
  if (trimmed.startsWith('|') || trimmed.startsWith('#')) {
    return line.replaceAll(BR_TOKEN, '<br>')
  }
  if (trimmed.startsWith('>')) {
    const quotePrefix = /^(?:>\s?)+/.exec(trimmed)?.[0] ?? '> '
    return line.replaceAll(BR_TOKEN, `  \n${leading}${quotePrefix}`)
  }
  if (/\]\(|\)\[/.test(line)) {
    return line.replaceAll(BR_TOKEN, '<br>')
  }

  const listMarker = /^([-*+]|\d+[.)])\s+/.exec(trimmed)
  if (listMarker) {
    const indent = ' '.repeat(leading.length + listMarker[0].length)
    return line.replaceAll(BR_TOKEN, `  \n${indent}`)
  }

  return line.replaceAll(BR_TOKEN, '  \n')
}

/**
 * Serialises the live IR DOM. `html` is the contenteditable `.vditor-reset`
 * element, and `lute` is the Lute instance loaded by the pinned Vditor build.
 */
export function serializeVditorIr(html: string, lute: LuteLike) {
  const withTokens = html.replace(/<br\b[^>]*\/?>/gi, BR_TOKEN)
  const markdown = lute.VditorIRDOM2Md(withTokens)
  const restored = markdown.split('\n').map(restoreHardBreaks).join('\n')
  return normaliseVditorMarkdown(restored)
}

export function normaliseVditorMarkdown(markdown: string) {
  const eol = detectEol(markdown)
  const lf = markdown.replace(/\r\n/g, '\n')
  const body = ensureFrontmatterGap(lf)
  const normalised = normaliseBody(body)
  return eol === '\n' ? normalised : normalised.replace(/\n/g, eol)
}
