const BLOCKED_ELEMENTS = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'link',
  'meta',
  'base',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'video',
  'audio',
  'source',
  'track',
  'svg',
])

const VOID_BLOCKED_ELEMENTS = new Set([
  'embed',
  'link',
  'meta',
  'base',
  'input',
  'source',
  'track',
  'frame',
])

const REMOVED_ATTRIBUTES = new Set([
  'srcdoc',
  'action',
  'formaction',
  'poster',
  'background',
  'srcset',
  'sizes',
])

const NAME_START = /[a-zA-Z]/
const NAME_CHAR = /[a-zA-Z0-9:-]/

function decodeHtmlEntities(value: string) {
  let result = value
  for (let pass = 0; pass < 3; pass += 1) {
    const decoded = result.replace(
      /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|#39|colon|tab|newline);?/gi,
      (match, entity: string) => {
        const lower = entity.toLowerCase()
        if (lower === 'amp') return '&'
        if (lower === 'lt') return '<'
        if (lower === 'gt') return '>'
        if (lower === 'quot') return '"'
        if (lower === 'apos' || lower === '#39') return "'"
        if (lower === 'colon') return ':'
        if (lower === 'tab') return '\t'
        if (lower === 'newline') return '\n'
        if (lower.startsWith('#x')) {
          const code = Number.parseInt(lower.slice(2), 16)
          return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
        }
        if (lower.startsWith('#')) {
          const code = Number.parseInt(lower.slice(1), 10)
          return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
        }
        return match
      },
    )
    if (decoded === result) return result
    result = decoded
  }
  return result
}

function unsafeLink(value: string) {
  const decoded = decodeHtmlEntities(value)
  // Browsers ignore ASCII whitespace/control characters inside URL schemes.
  const compact = decoded.replace(/[\u0000-\u0020\u007f-\u009f]+/g, '').toLowerCase()
  return /^(?:javascript|vbscript|data):/.test(compact)
}

function safeImageSource(value: string) {
  const decoded = decodeHtmlEntities(value).trim()
  if (!decoded || /[\u0000-\u001f\u007f]/.test(decoded) || decoded.includes('\\')) return false
  if (decoded.startsWith('data:image/')) return true
  return decoded.startsWith('/') && !decoded.startsWith('//')
}

interface ParsedTag {
  name: string
  closing: boolean
  selfClosing: boolean
  attributes: Array<{ name: string; value: string | null; quote: '"' | "'" | '' }>
  end: number
}

function parseTagAt(html: string, start: number): ParsedTag | null {
  let index = start + 1
  if (html[index] === '/') {
    index += 1
  }
  const closing = html[start + 1] === '/'
  if (!html[index] || !NAME_START.test(html[index]!)) return null
  const nameStart = index
  index += 1
  while (index < html.length && NAME_CHAR.test(html[index]!)) index += 1
  const name = html.slice(nameStart, index).toLowerCase()

  const attributes: ParsedTag['attributes'] = []
  while (index < html.length) {
    while (index < html.length && /\s/.test(html[index]!)) index += 1
    if (index >= html.length) return null
    if (html[index] === '>') {
      return { name, closing, selfClosing: false, attributes, end: index + 1 }
    }
    if (html[index] === '/' && html[index + 1] === '>') {
      return { name, closing, selfClosing: true, attributes, end: index + 2 }
    }
    if (closing && html[index] === '/') {
      index += 1
      continue
    }

    const attrNameStart = index
    while (index < html.length && !/[\s=/>]/.test(html[index]!)) index += 1
    if (index === attrNameStart) {
      index += 1
      continue
    }
    const attrName = html.slice(attrNameStart, index)
    while (index < html.length && /\s/.test(html[index]!)) index += 1
    if (html[index] !== '=') {
      attributes.push({ name: attrName, value: null, quote: '' })
      continue
    }
    index += 1
    while (index < html.length && /\s/.test(html[index]!)) index += 1
    if (index >= html.length) return null
    if (html[index] === '"' || html[index] === "'") {
      const quote = html[index] as '"' | "'"
      index += 1
      const valueStart = index
      while (index < html.length && html[index] !== quote) index += 1
      if (index >= html.length) return null
      const value = html.slice(valueStart, index)
      index += 1
      attributes.push({ name: attrName, value, quote })
    } else {
      const valueStart = index
      while (index < html.length && !/[\s>]/.test(html[index]!)) index += 1
      const value = html.slice(valueStart, index)
      attributes.push({ name: attrName, value, quote: '' })
    }
  }
  return null
}

function escapeAttribute(value: string, quote: '"' | "'") {
  return quote === '"'
    ? value.replaceAll('"', '&quot;')
    : value.replaceAll("'", '&#39;')
}

function sanitizeTag(tag: ParsedTag) {
  if (tag.closing) return `</${tag.name}>`
  const attributes: string[] = []
  for (const attribute of tag.attributes) {
    const name = attribute.name.toLowerCase()
    if (name.startsWith('on') || REMOVED_ATTRIBUTES.has(name)) continue
    let value = attribute.value
    if (value !== null) {
      if (name === 'href' || name === 'xlink:href') {
        if (unsafeLink(value)) value = '#'
      } else if (name === 'src') {
        if (!safeImageSource(value)) value = ''
      } else if (name === 'style') {
        const decoded = decodeHtmlEntities(value)
        if (/url\s*\(|expression\s*\(|javascript:/i.test(decoded)) continue
      }
      const quote = attribute.quote === "'" ? "'" : '"'
      attributes.push(`${attribute.name}=${quote}${escapeAttribute(value, quote)}${quote}`)
    } else {
      attributes.push(attribute.name)
    }
  }
  return `<${tag.name}${attributes.length > 0 ? ` ${attributes.join(' ')}` : ''}>`
}

/**
 * Defence-in-depth pass for Vditor's preview HTML. Lute's sanitizer strips event
 * handlers and javascript: links but still allows remote iframe/embed/link/media
 * elements, so those (and their contents) are removed here as well. Attribute
 * parsing is quote-aware and decodes HTML entities before URL checks so encoded
 * or single-quoted scheme obfuscation cannot bypass the filter. The admin CSP
 * is the second layer.
 */
export function safePreviewHtml(html: string) {
  let output = ''
  let index = 0
  let skipBlockedUntil: string | null = null
  let skipBlockedDepth = 0

  while (index < html.length) {
    const tagStart = html.indexOf('<', index)
    if (tagStart < 0) {
      if (!skipBlockedUntil) output += html.slice(index)
      break
    }
    if (tagStart > index && !skipBlockedUntil) {
      output += html.slice(index, tagStart)
    }
    if (html.startsWith('<!--', tagStart)) {
      const end = html.indexOf('-->', tagStart + 4)
      index = end < 0 ? html.length : end + 3
      continue
    }
    if (html.startsWith('<!', tagStart) || html.startsWith('<?', tagStart)) {
      const end = html.indexOf('>', tagStart + 2)
      index = end < 0 ? html.length : end + 1
      continue
    }
    const tag = parseTagAt(html, tagStart)
    if (!tag) {
      if (!skipBlockedUntil) output += '<'
      index = tagStart + 1
      continue
    }
    index = tag.end

    if (skipBlockedUntil) {
      if (tag.name === skipBlockedUntil) {
        if (tag.closing) {
          skipBlockedDepth -= 1
          if (skipBlockedDepth <= 0) skipBlockedUntil = null
        } else if (!tag.selfClosing) {
          skipBlockedDepth += 1
        }
      }
      continue
    }

    if (BLOCKED_ELEMENTS.has(tag.name)) {
      if (!tag.closing && !tag.selfClosing && !VOID_BLOCKED_ELEMENTS.has(tag.name)) {
        skipBlockedUntil = tag.name
        skipBlockedDepth = 1
      }
      continue
    }
    output += sanitizeTag(tag)
  }
  return output
}
