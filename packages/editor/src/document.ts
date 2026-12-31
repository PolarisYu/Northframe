import type { EditorBlock, EditorBlockKind } from './types'

export interface SourceLine {
  text: string
  start: number
  end: number
  lineNumber: number
}

export function detectEol(source: string): '\n' | '\r\n' {
  return source.includes('\r\n') ? '\r\n' : '\n'
}

export function normalizeEol(source: string) {
  return source.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

export function restoreEol(source: string, eol: '\n' | '\r\n') {
  return eol === '\r\n' ? source.replace(/\n/g, '\r\n') : source
}

export function countLines(source: string) {
  return normalizeEol(source).split('\n').length
}

export function sourceLines(source: string): SourceLine[] {
  const lines: SourceLine[] = []
  let start = 0
  let lineNumber = 1
  while (start <= source.length) {
    const newline = source.indexOf('\n', start)
    if (newline === -1) {
      lines.push({ text: source.slice(start), start, end: source.length, lineNumber })
      break
    }
    lines.push({ text: source.slice(start, newline), start, end: newline, lineNumber })
    start = newline + 1
    lineNumber += 1
    if (start > source.length) break
  }
  return lines
}

function isBlank(line: string) {
  return line.trim().length === 0
}

function fenceOpen(line: string) {
  const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
  if (!match) return null
  const marker = match[1]!
  const info = match[2]!.trim()
  return {
    char: marker[0]!,
    length: marker.length,
    language: info ? info.split(/\s+/, 1)[0] : undefined,
  }
}

function isFenceClose(line: string, char: string, length: number) {
  const trimmed = line.replace(/^ {0,3}/, '')
  if (!trimmed.startsWith(char.repeat(length))) return false
  return new RegExp(`^\\${char}{${length},}\\s*$`).test(trimmed)
}

function directiveOpen(line: string) {
  const match = /^ {0,3}:::[ \t]*([A-Za-z][A-Za-z0-9_-]*)(?:[ \t]+(.*))?$/.exec(line)
  if (!match) return null
  return { name: match[1]!, meta: match[2]?.trim() ?? '' }
}

function isDirectiveClose(line: string) {
  return /^ {0,3}:::[ \t]*$/.test(line)
}

function headingMatch(line: string) {
  const match = /^ {0,3}(#{1,6})(?:[ \t]+(.*)|[ \t]*)$/.exec(line)
  if (!match) return null
  return { level: match[1]!.length }
}

function isThematicBreak(line: string) {
  return /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)
}

function isSetextUnderline(line: string) {
  return /^ {0,3}(=+|-+)[ \t]*$/.test(line)
}

function isTableLine(line: string) {
  return /^ {0,3}\|/.test(line)
}

function isQuoteLine(line: string) {
  return /^ {0,3}>/.test(line)
}

function isListLine(line: string) {
  return /^ {0,3}(?:[-+*]|\d{1,9}[.)])(?:[ \t]+|$)/.test(line)
}

function isContinuationLine(line: string) {
  return /^(?: {2,}|\t)/.test(line)
}

function startsDisplayMath(line: string) {
  return /^ {0,3}\$\$/.test(line)
}

function closesDisplayMathOnSameLine(line: string) {
  const trimmed = line.trim()
  return trimmed.startsWith('$$') && trimmed.length > 4 && trimmed.endsWith('$$')
}

function specialBlockStart(line: string) {
  return Boolean(
    fenceOpen(line)
    || directiveOpen(line)
    || headingMatch(line)
    || isThematicBreak(line)
    || startsDisplayMath(line)
    || isQuoteLine(line)
    || isListLine(line)
    || isTableLine(line),
  )
}

function makeBlock(
  lines: SourceLine[],
  startIndex: number,
  endIndex: number,
  kind: EditorBlockKind,
  source: string,
  extra: Pick<EditorBlock, 'headingLevel' | 'directiveName' | 'language'> = {},
): EditorBlock {
  const lineStart = lines[startIndex]!.lineNumber
  const lineEnd = lines[endIndex]!.lineNumber
  const start = lines[startIndex]!.start
  const end = lines[endIndex]!.end
  return {
    id: `block-${lineStart}`,
    index: 0,
    kind,
    start,
    end,
    lineStart,
    lineEnd,
    text: source.slice(start, end),
    ...extra,
  }
}

/**
 * Lossless block scanner. It understands the block shapes that matter for
 * editing and scroll anchoring (fences, `:::` directives, headings, lists,
 * tables, quotes, display math, paragraphs) while keeping exact source offsets
 * so replacing a block never rewrites unrelated whitespace.
 */
export function parseBlocks(source: string): EditorBlock[] {
  const lines = sourceLines(source)
  const blocks: EditorBlock[] = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index]!.text
    if (isBlank(line)) {
      index += 1
      continue
    }

    const fence = fenceOpen(line)
    if (fence) {
      let end = index
      for (let next = index + 1; next < lines.length; next += 1) {
        end = next
        if (isFenceClose(lines[next]!.text, fence.char, fence.length)) break
      }
      const extra = fence.language ? { language: fence.language } : {}
      blocks.push(makeBlock(lines, index, end, 'code', source, extra))
      index = end + 1
      continue
    }

    const directive = directiveOpen(line)
    if (directive) {
      let depth = 1
      let end = lines.length - 1
      for (let next = index + 1; next < lines.length; next += 1) {
        if (directiveOpen(lines[next]!.text)) {
          depth += 1
          continue
        }
        if (isDirectiveClose(lines[next]!.text)) {
          depth -= 1
          if (depth === 0) {
            end = next
            break
          }
        }
      }
      blocks.push(makeBlock(lines, index, end, 'directive', source, { directiveName: directive.name }))
      index = end + 1
      continue
    }

    const heading = headingMatch(line)
    if (heading) {
      blocks.push(makeBlock(lines, index, index, 'heading', source, { headingLevel: heading.level }))
      index += 1
      continue
    }

    if (isThematicBreak(line)) {
      blocks.push(makeBlock(lines, index, index, 'hr', source))
      index += 1
      continue
    }

    if (startsDisplayMath(line)) {
      let end = index
      if (!closesDisplayMathOnSameLine(line)) {
        end = lines.length - 1
        for (let next = index + 1; next < lines.length; next += 1) {
          if (lines[next]!.text.trim().endsWith('$$')) {
            end = next
            break
          }
        }
      }
      blocks.push(makeBlock(lines, index, end, 'math', source))
      index = end + 1
      continue
    }

    if (isTableLine(line)) {
      let end = index
      while (end + 1 < lines.length && isTableLine(lines[end + 1]!.text)) end += 1
      blocks.push(makeBlock(lines, index, end, 'table', source))
      index = end + 1
      continue
    }

    if (isQuoteLine(line)) {
      let end = index
      while (end + 1 < lines.length && isQuoteLine(lines[end + 1]!.text)) end += 1
      blocks.push(makeBlock(lines, index, end, 'quote', source))
      index = end + 1
      continue
    }

    if (isListLine(line)) {
      let end = index
      let next = index + 1
      while (next < lines.length) {
        const candidate = lines[next]!.text
        if (isBlank(candidate)) {
          let lookahead = next + 1
          while (lookahead < lines.length && isBlank(lines[lookahead]!.text)) lookahead += 1
          if (lookahead >= lines.length) break
          const following = lines[lookahead]!.text
          if (isListLine(following) || isContinuationLine(following)) {
            next = lookahead
            continue
          }
          break
        }
        if (isListLine(candidate) || isContinuationLine(candidate)) {
          end = next
          next += 1
          continue
        }
        if (!specialBlockStart(candidate) && !isSetextUnderline(candidate)) {
          end = next
          next += 1
          continue
        }
        break
      }
      blocks.push(makeBlock(lines, index, end, 'list', source))
      index = end + 1
      continue
    }

    // Paragraph (or Setext heading when directly followed by an underline).
    let end = index
    let setextLevel: number | null = null
    let next = index + 1
    while (next < lines.length) {
      const candidate = lines[next]!.text
      if (isBlank(candidate)) break
      if (isSetextUnderline(candidate)) {
        setextLevel = candidate.trim().startsWith('=') ? 1 : 2
        end = next
        break
      }
      if (specialBlockStart(candidate)) break
      end = next
      next += 1
    }
    if (setextLevel !== null) {
      blocks.push(makeBlock(lines, index, end, 'heading', source, { headingLevel: setextLevel }))
    } else {
      blocks.push(makeBlock(lines, index, end, 'paragraph', source))
    }
    index = end + 1
  }
  return blocks.map((block, blockIndex) => ({ ...block, index: blockIndex }))
}

export function replaceRange(source: string, start: number, end: number, replacement: string) {
  if (start < 0 || end < start || end > source.length) {
    throw new RangeError('Block range is outside the source document')
  }
  return source.slice(0, start) + replacement + source.slice(end)
}

export function updateBlockText(source: string, block: EditorBlock, nextText: string) {
  return replaceRange(source, block.start, block.end, nextText)
}

/** Remove a block and one neighbouring blank-line separator without touching other content. */
export function deleteBlockText(source: string, block: EditorBlock) {
  let start = block.start
  let end = block.end
  if (source.slice(end, end + 1) === '\n') {
    end += 1
    if (source.slice(end, end + 1) === '\n') end += 1
  } else if (start > 0 && source.slice(start - 1, start) === '\n') {
    start -= 1
    if (start > 0 && source.slice(start - 1, start) === '\n') start -= 1
  }
  return source.slice(0, start) + source.slice(end)
}

/** Return the block immediately before an insertion index, if any. */
export function blockBeforeIndex(blocks: EditorBlock[], index: number) {
  if (!Number.isInteger(index) || index <= 0 || index > blocks.length) return undefined
  return blocks[index - 1]
}

export function appendBlockText(source: string, blockText: string) {
  const trimmed = source.replace(/\n+$/, '')
  if (!trimmed) return blockText
  return `${trimmed}\n\n${blockText}`
}

/** Map an offset to a 1-based line number, used by source caret/selection helpers. */
export function lineAtOffset(source: string, offset: number) {
  let line = 1
  const limit = Math.max(0, Math.min(source.length, offset))
  for (let index = 0; index < limit; index += 1) {
    if (source[index] === '\n') line += 1
  }
  return line
}
