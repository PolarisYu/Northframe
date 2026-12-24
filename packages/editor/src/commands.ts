export type MarkdownCommand =
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'bold'
  | 'italic'
  | 'strike'
  | 'inlineCode'
  | 'codeBlock'
  | 'quote'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'link'
  | 'image'
  | 'table'
  | 'divider'

export interface CommandResult {
  value: string
  selectionStart: number
  selectionEnd: number
}

function lineRange(value: string, selectionStart: number, selectionEnd: number) {
  const start = Math.max(0, Math.min(value.length, selectionStart))
  const end = Math.max(start, Math.min(value.length, selectionEnd))
  const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1
  let lineEnd = value.indexOf('\n', end)
  if (lineEnd === -1) lineEnd = value.length
  return { lineStart, lineEnd }
}

function mapSelectedLines(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  transform: (line: string, index: number, lines: string[]) => string,
) {
  const { lineStart, lineEnd } = lineRange(value, selectionStart, selectionEnd)
  const lines = value.slice(lineStart, lineEnd).split('\n')
  const transformed = lines.map((line, index) => transform(line, index, lines))
  const replacement = transformed.join('\n')
  return {
    value: value.slice(0, lineStart) + replacement + value.slice(lineEnd),
    selectionStart: lineStart,
    selectionEnd: lineStart + replacement.length,
  }
}

function prefixLines(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  prefix: (index: number) => string,
  matcher: RegExp,
) {
  return mapSelectedLines(value, selectionStart, selectionEnd, (line, index) => {
    const withoutMarker = line.replace(matcher, '')
    return withoutMarker.length === 0 && line.length > 0
      ? prefix(index)
      : `${prefix(index)}${withoutMarker}`
  })
}

function wrapInline(value: string, start: number, end: number, before: string, after = before): CommandResult {
  const selected = value.slice(start, end)
  const isWrapped = selected.length >= before.length + after.length
    && selected.startsWith(before)
    && selected.endsWith(after)
  if (isWrapped) {
    const inner = selected.slice(before.length, selected.length - after.length)
    const nextValue = value.slice(0, start) + inner + value.slice(end)
    return { value: nextValue, selectionStart: start, selectionEnd: start + inner.length }
  }
  const beforeOutside = value.slice(Math.max(0, start - before.length), start) === before
  const afterOutside = value.slice(end, end + after.length) === after
  if (beforeOutside && afterOutside) {
    const nextValue = value.slice(0, start - before.length)
      + selected
      + value.slice(end + after.length)
    return {
      value: nextValue,
      selectionStart: start - before.length,
      selectionEnd: start - before.length + selected.length,
    }
  }
  const nextValue = value.slice(0, start) + before + selected + after + value.slice(end)
  const caretStart = start + before.length
  return { value: nextValue, selectionStart: caretStart, selectionEnd: caretStart + selected.length }
}

function insertBlock(value: string, start: number, end: number, block: string, selectFrom?: string) {
  const before = value.slice(0, start)
  const after = value.slice(end)
  const prefix = before.length > 0 && !before.endsWith('\n') ? '\n\n' : ''
  const suffix = after.length > 0 && !after.startsWith('\n') ? '\n\n' : ''
  const insertion = `${prefix}${block}${suffix}`
  const nextValue = before + insertion + after
  const base = before.length + prefix.length
  if (selectFrom) {
    const offset = block.indexOf(selectFrom)
    if (offset >= 0) {
      return {
        value: nextValue,
        selectionStart: base + offset,
        selectionEnd: base + offset + selectFrom.length,
      }
    }
  }
  return { value: nextValue, selectionStart: base + block.length, selectionEnd: base + block.length }
}

export function applyCommand(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  command: MarkdownCommand,
): CommandResult {
  const start = Math.max(0, Math.min(value.length, selectionStart))
  const end = Math.max(start, Math.min(value.length, selectionEnd))

  switch (command) {
    case 'heading1':
      return prefixLines(value, start, end, () => '# ', /^ {0,3}#{1,6}[ \t]+/)
    case 'heading2':
      return prefixLines(value, start, end, () => '## ', /^ {0,3}#{1,6}[ \t]+/)
    case 'heading3':
      return prefixLines(value, start, end, () => '### ', /^ {0,3}#{1,6}[ \t]+/)
    case 'quote': {
      const { lineStart, lineEnd } = lineRange(value, start, end)
      const lines = value.slice(lineStart, lineEnd).split('\n')
      const allQuoted = lines.every((line) => line.trim().length === 0 || /^ {0,3}>/.test(line))
      return mapSelectedLines(value, start, end, (line) => {
        if (allQuoted) return line.replace(/^ {0,3}> ?/, '')
        return line.trim().length === 0 ? '>' : `> ${line}`
      })
    }
    case 'bulletList':
      return prefixLines(value, start, end, () => '- ', /^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+/)
    case 'orderedList':
      return prefixLines(value, start, end, (index) => `${index + 1}. `, /^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+/)
    case 'taskList':
      return prefixLines(value, start, end, () => '- [ ] ', /^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/)
    case 'bold':
      return wrapInline(value, start, end, '**')
    case 'italic':
      return wrapInline(value, start, end, '*')
    case 'strike':
      return wrapInline(value, start, end, '~~')
    case 'inlineCode':
      return wrapInline(value, start, end, '`')
    case 'codeBlock': {
      const selected = value.slice(start, end)
      const fence = selected.includes('```') ? '~~~~' : '```'
      const body = selected || ''
      const inserted = `${fence}\n${body}\n${fence}`
      const nextValue = value.slice(0, start) + inserted + value.slice(end)
      const caret = start + fence.length + 1
      return { value: nextValue, selectionStart: caret, selectionEnd: caret + body.length }
    }
    case 'link': {
      const selected = value.slice(start, end) || 'text'
      const inserted = `[${selected}](url)`
      const nextValue = value.slice(0, start) + inserted + value.slice(end)
      if (selected === 'text') {
        const labelStart = start + 1
        return { value: nextValue, selectionStart: labelStart, selectionEnd: labelStart + 4 }
      }
      const urlStart = start + selected.length + 3
      return { value: nextValue, selectionStart: urlStart, selectionEnd: urlStart + 3 }
    }
    case 'image': {
      const selected = value.slice(start, end) || 'alt'
      const inserted = `![${selected}](url)`
      const nextValue = value.slice(0, start) + inserted + value.slice(end)
      if (selected === 'alt') {
        const altStart = start + 2
        return { value: nextValue, selectionStart: altStart, selectionEnd: altStart + 3 }
      }
      const urlStart = start + selected.length + 4
      return { value: nextValue, selectionStart: urlStart, selectionEnd: urlStart + 3 }
    }
    case 'table':
      return insertBlock(
        value,
        start,
        end,
        '| Column 1 | Column 2 |\n| --- | --- |\n| Cell | Cell |',
        'Column 1',
      )
    case 'divider':
      return insertBlock(value, start, end, '---')
    default:
      return { value, selectionStart: start, selectionEnd: end }
  }
}
