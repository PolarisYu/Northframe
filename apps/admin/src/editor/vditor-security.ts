const BLOCKED_ELEMENTS = [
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
]

const blockedPairs = new RegExp(
  `<(${BLOCKED_ELEMENTS.join('|')})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`,
  'gi',
)
const blockedSingles = new RegExp(`<\\/?(?:${BLOCKED_ELEMENTS.join('|')})\\b[^>]*>`, 'gi')

function unsafeLink(value: string) {
  return /^\s*(?:javascript|vbscript|data):/i.test(value)
}

/**
 * Defence-in-depth pass for Vditor's preview HTML. Lute's sanitizer strips event
 * handlers and javascript: links but still allows remote iframe/embed/link/media
 * elements, so those are removed here as well. The admin CSP is the second layer.
 * Attribute matching assumes Lute-serialised HTML, which uses double quotes.
 */
export function safePreviewHtml(html: string) {
  let output = html
  let previous = ''
  // Repeat pair removal so nested blocked containers are fully unwrapped.
  while (output !== previous) {
    previous = output
    output = output.replace(blockedPairs, '')
  }
  output = output.replace(blockedSingles, '')

  output = output.replace(/<img\b[^>]*>/gi, (tag) => {
    const source = /\bsrc\s*=\s*"([^"]*)"/i.exec(tag)?.[1] ?? ''
    const withoutSrcset = tag.replace(/\s(?:srcset|sizes)\s*=\s*"[^"]*"/gi, '')
    // "/" alone would also keep protocol-relative "//host/x" remote loads.
    const isLocal = source.startsWith('/') && !source.startsWith('//')
    if (isLocal || source.startsWith('data:image/')) return withoutSrcset
    return withoutSrcset.replace(/\bsrc\s*=\s*"[^"]*"/i, 'src=""')
  })

  output = output.replace(/\s(?:srcdoc|action|formaction|poster|background|srcset)\s*=\s*"[^"]*"/gi, '')

  output = output.replace(/\bhref\s*=\s*"([^"]*)"/gi, (match, value: string) =>
    unsafeLink(value) ? 'href="#"' : match,
  )
  output = output.replace(/\bxlink:href\s*=\s*"([^"]*)"/gi, (match, value: string) =>
    unsafeLink(value) ? 'xlink:href="#"' : match,
  )

  return output
}
