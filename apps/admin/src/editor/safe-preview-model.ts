export type InlineToken =
  | { type: 'text' | 'code' | 'strong' | 'emphasis' | 'math'; value: string }
  | { type: 'link'; label: string; href: string | null }
  | { type: 'image'; alt: string }

export type PreviewBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'code'; language: string; code: string }
  | { type: 'math'; code: string }
  | { type: 'quote'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'rule' }

const INLINE_TOKEN = /`[^`\n]+`|!?\[[^\]\n]*\]\([^)\n]*\)|\*\*[^*\n]+\*\*|\$[^$\n]+\$|\*[^*\n]+\*/g
const FENCE_START = /^ {0,3}(`{3,}|~{3,})[\t ]*(.*)$/
const HEADING = /^(#{1,6})[\t ]+(.+)$/
const QUOTE = /^ {0,3}>[\t ]?(.*)$/
const UNORDERED_ITEM = /^[\t ]*[-+*][\t ]+(.+)$/
const ORDERED_ITEM = /^[\t ]*\d+[.)][\t ]+(.+)$/
const RULE = /^ {0,3}(?:(?:\*[\t ]*){3,}|(?:-[\t ]*){3,}|(?:_[\t ]*){3,})$/

/** Allow only explicit web/mail links or relative URLs in this small lab preview. */
export function safePreviewHref(rawHref: string): string | null {
  const href = rawHref.trim()

  if (!href || /[\u0000-\u0020\u007f]/.test(href)) return null
  if (/^(?:https?:|mailto:)/i.test(href)) return href
  if (/^[a-z][a-z\d+.-]*:/i.test(href)) return null
  if (href.startsWith('//') || href.includes('\\')) return null

  return href
}

/**
 * Tokenize a deliberately small inline Markdown subset. Everything unrecognized
 * remains text; React performs the final escaping when it renders these tokens.
 */
export function parseInlineTokens(text: string): InlineToken[] {
  const tokens: InlineToken[] = []
  let cursor = 0

  for (const match of text.matchAll(INLINE_TOKEN)) {
    const index = match.index
    const source = match[0]

    if (index > cursor) tokens.push({ type: 'text', value: text.slice(cursor, index) })

    if (source.startsWith('`')) {
      tokens.push({ type: 'code', value: source.slice(1, -1) })
    } else if (source.startsWith('[') || source.startsWith('![')) {
      const link = /^(!?)\[([^\]]*)\]\(([^)]*)\)$/.exec(source)
      if (link) {
        const isImage = link[1] === '!'
        const label = link[2] ?? ''
        const destination = link[3] ?? ''
        if (isImage) {
          // Do not fetch remote images in this isolated preview lab.
          tokens.push({ type: 'image', alt: label })
        } else {
          tokens.push({ type: 'link', label, href: safePreviewHref(destination) })
        }
      } else {
        tokens.push({ type: 'text', value: source })
      }
    } else if (source.startsWith('**')) {
      tokens.push({ type: 'strong', value: source.slice(2, -2) })
    } else if (source.startsWith('$')) {
      tokens.push({ type: 'math', value: source.slice(1, -1) })
    } else if (source.startsWith('*')) {
      tokens.push({ type: 'emphasis', value: source.slice(1, -1) })
    } else {
      tokens.push({ type: 'text', value: source })
    }

    cursor = index + source.length
  }

  if (cursor < text.length) tokens.push({ type: 'text', value: text.slice(cursor) })
  if (tokens.length === 0 && text) tokens.push({ type: 'text', value: text })

  return tokens
}

function isClosingFence(line: string, openingMarker: string): boolean {
  const trimmed = line.trim()
  const marker = openingMarker[0]
  if (!marker || trimmed.length < openingMarker.length) return false

  for (const character of trimmed) {
    if (character !== marker) return false
  }
  return true
}

function isBlockStart(line: string): boolean {
  const trimmed = line.trim()
  return (
    FENCE_START.test(line) ||
    HEADING.test(line) ||
    QUOTE.test(line) ||
    UNORDERED_ITEM.test(line) ||
    ORDERED_ITEM.test(line) ||
    RULE.test(line) ||
    trimmed === '$$' ||
    (/^\$\$.+\$\$$/.test(trimmed) && trimmed.length > 4)
  )
}

/** A bounded-syntax, line-oriented parser for the lab, not Northframe's production renderer. */
export function parsePreviewBlocks(markdown: string): PreviewBlock[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const blocks: PreviewBlock[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index] ?? ''
    const trimmed = line.trim()

    if (!trimmed) {
      index += 1
      continue
    }

    const fence = FENCE_START.exec(line)
    if (fence) {
      const marker = fence[1] ?? '```'
      const info = fence[2]?.trim() ?? ''
      const language = info.split(/[\t ]+/)[0] ?? ''
      const code: string[] = []
      index += 1

      while (index < lines.length && !isClosingFence(lines[index] ?? '', marker)) {
        code.push(lines[index] ?? '')
        index += 1
      }
      if (index < lines.length) index += 1
      blocks.push({ type: 'code', language, code: code.join('\n') })
      continue
    }

    if (trimmed === '$$') {
      const math: string[] = []
      index += 1
      while (index < lines.length && (lines[index] ?? '').trim() !== '$$') {
        math.push(lines[index] ?? '')
        index += 1
      }
      if (index < lines.length) index += 1
      blocks.push({ type: 'math', code: math.join('\n') })
      continue
    }

    if (/^\$\$.+\$\$$/.test(trimmed) && trimmed.length > 4) {
      blocks.push({ type: 'math', code: trimmed.slice(2, -2) })
      index += 1
      continue
    }

    const heading = HEADING.exec(line)
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading[1]?.length ?? 2,
        text: heading[2] ?? '',
      })
      index += 1
      continue
    }

    if (RULE.test(line)) {
      blocks.push({ type: 'rule' })
      index += 1
      continue
    }

    if (QUOTE.test(line)) {
      const quote: string[] = []
      while (index < lines.length) {
        const match = QUOTE.exec(lines[index] ?? '')
        if (!match) break
        quote.push(match[1] ?? '')
        index += 1
      }
      blocks.push({ type: 'quote', text: quote.join(' ') })
      continue
    }

    const unordered = UNORDERED_ITEM.test(line)
    const ordered = ORDERED_ITEM.test(line)
    if (unordered || ordered) {
      const items: string[] = []
      const itemPattern = ordered ? ORDERED_ITEM : UNORDERED_ITEM
      while (index < lines.length) {
        const match = itemPattern.exec(lines[index] ?? '')
        if (!match) break
        items.push(match[1] ?? '')
        index += 1
      }
      blocks.push({ type: 'list', ordered, items })
      continue
    }

    const paragraph: string[] = []
    while (index < lines.length) {
      const paragraphLine = lines[index] ?? ''
      if (!paragraphLine.trim() || (paragraph.length > 0 && isBlockStart(paragraphLine))) break
      paragraph.push(paragraphLine.trim())
      index += 1
    }
    blocks.push({ type: 'paragraph', text: paragraph.join(' ') })
  }

  return blocks
}
