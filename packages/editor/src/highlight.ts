/**
 * Small, dependency-free Markdown source highlighter for the editor's source
 * view. It is intentionally lossless: concatenating every token's text returns
 * the exact input string, so the overlay can sit under the real textarea
 * without changing a single character of source.
 */

export type HighlightKind =
  | 'heading'
  | 'strong'
  | 'emphasis'
  | 'strike'
  | 'code'
  | 'code-inline'
  | 'link'
  | 'url'
  | 'marker'
  | 'quote'
  | 'fence'
  | 'directive'
  | 'hr'
  | null

export interface HighlightToken {
  kind: HighlightKind
  text: string
}

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/
const HEADING = /^( {0,3})(#{1,6})(?=[ \t]|$)/
const HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/
const DIRECTIVE = /^( {0,3})(:{3,})/
const QUOTE = /^( {0,3}>)[ \t]?/
const LIST = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+)(?:(\[[ xX]\])([ \t]+))?/
const INLINE_SPECIAL = /[`*_~[\]<!]/

function pushToken(out: HighlightToken[], kind: HighlightKind, text: string) {
  if (!text) return
  const previous = out[out.length - 1]
  if (previous && previous.kind === kind) {
    previous.text += text
    return
  }
  out.push({ kind, text })
}

function parseInline(line: string, out: HighlightToken[]) {
  let index = 0
  let plain = ''
  const flushPlain = () => {
    if (!plain) return
    pushToken(out, null, plain)
    plain = ''
  }

  while (index < line.length) {
    const rest = line.slice(index)
    const char = rest[0]!

    if (char === '`') {
      const code = /^(`+)([^`]+?)\1/.exec(rest)
      if (code) {
        flushPlain()
        pushToken(out, 'code-inline', code[0])
        index += code[0].length
        continue
      }
    }

    if (char === '!' || char === '[') {
      const link = /^(!?)\[([^\]]*)\]\(([^)\n]*)\)/.exec(rest)
      if (link) {
        flushPlain()
        pushToken(out, 'link', `${link[1]}[${link[2]}]`)
        pushToken(out, 'url', `(${link[3]})`)
        index += link[0].length
        continue
      }
    }

    if (char === '<') {
      const auto = /^<((?:https?:\/\/|mailto:)[^>\s]+|[^>\s@]+@[^>\s]+)>/.exec(rest)
      if (auto) {
        flushPlain()
        pushToken(out, 'url', auto[0])
        index += auto[0].length
        continue
      }
    }

    if (char === '*' || char === '_') {
      const strong = /^(\*\*|__)(?=\S)([\s\S]*?\S)\1/.exec(rest)
      if (strong) {
        flushPlain()
        pushToken(out, 'strong', strong[0])
        index += strong[0].length
        continue
      }
      const previousChar = index > 0 ? line[index - 1]! : ''
      const wordBoundary = char === '*' || !/[\w]/.test(previousChar)
      const emphasis = wordBoundary ? /^(\*|_)(?![*_\s])([^*_\n]*?\S)\1(?![\w*])/.exec(rest) : null
      if (emphasis) {
        flushPlain()
        pushToken(out, 'emphasis', emphasis[0])
        index += emphasis[0].length
        continue
      }
    }

    if (char === '~') {
      const strike = /^~~(?=\S)([\s\S]*?\S)~~/.exec(rest)
      if (strike) {
        flushPlain()
        pushToken(out, 'strike', strike[0])
        index += strike[0].length
        continue
      }
    }

    if (!INLINE_SPECIAL.test(char)) {
      const run = /^[^`*_~[\]<!\\]+/.exec(rest)
      if (run) {
        plain += run[0]
        index += run[0].length
        continue
      }
    }

    plain += char
    index += 1
  }
  flushPlain()
}

/** Tokenize Markdown line by line; code fences suppress inline highlighting. */
export function highlightMarkdown(source: string): HighlightToken[] {
  const out: HighlightToken[] = []
  if (!source) return out
  const lines = source.split('\n')
  let fence: { char: string; size: number } | null = null

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const raw = lines[lineIndex]!
    const hasNewline = lineIndex < lines.length - 1
    const hasCarriageReturn = raw.endsWith('\r')
    const line = hasCarriageReturn ? raw.slice(0, -1) : raw
    const finish = () => {
      if (hasCarriageReturn) pushToken(out, null, '\r')
      if (hasNewline) pushToken(out, null, '\n')
    }

    if (fence) {
      const close = FENCE_CLOSE.exec(line)
      if (close && close[1]![0] === fence.char && close[1]!.length >= fence.size) {
        pushToken(out, 'fence', line)
        fence = null
      } else {
        pushToken(out, 'code', line)
      }
      finish()
      continue
    }

    const open = FENCE_OPEN.exec(line)
    if (open) {
      pushToken(out, 'fence', line)
      finish()
      fence = { char: open[1]![0]!, size: open[1]!.length }
      continue
    }

    const heading = HEADING.exec(line)
    if (heading) {
      const markerLength = heading[1]!.length + heading[2]!.length
      pushToken(out, 'marker', line.slice(0, markerLength))
      pushToken(out, 'heading', line.slice(markerLength))
      finish()
      continue
    }

    const directive = DIRECTIVE.exec(line)
    if (directive) {
      const markerLength = directive[1]!.length + directive[2]!.length
      pushToken(out, 'marker', line.slice(0, markerLength))
      pushToken(out, 'directive', line.slice(markerLength))
      finish()
      continue
    }

    if (HR.test(line)) {
      pushToken(out, 'hr', line)
      finish()
      continue
    }

    const quote = QUOTE.exec(line)
    if (quote) {
      pushToken(out, 'marker', quote[0])
      parseInline(line.slice(quote[0].length), out)
      finish()
      continue
    }

    const list = LIST.exec(line)
    if (list) {
      pushToken(out, null, list[1]!)
      pushToken(out, 'marker', list[2]!)
      pushToken(out, null, list[3]!)
      if (list[4]) {
        pushToken(out, 'marker', list[4])
        pushToken(out, null, list[5] ?? '')
      }
      parseInline(line.slice(list[0].length), out)
      finish()
      continue
    }

    parseInline(line, out)
    finish()
  }

  return out
}
