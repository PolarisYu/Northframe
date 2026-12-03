import { undo } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'

export type EditorAction = 'undo' | 'heading' | 'bold' | 'link' | 'code' | 'math'

interface Snippet {
  before: string
  placeholder: string
  after: string
}

function insertSnippet(view: EditorView, snippet: Snippet) {
  const range = view.state.selection.main
  const selected = view.state.sliceDoc(range.from, range.to)
  const content = selected || snippet.placeholder
  const insert = `${snippet.before}${content}${snippet.after}`
  const contentStart = range.from + snippet.before.length
  const contentEnd = contentStart + content.length

  view.dispatch({
    changes: { from: range.from, to: range.to, insert },
    selection: { anchor: contentStart, head: contentEnd },
    scrollIntoView: true,
    userEvent: 'input',
  })
}

function toggleHeading(view: EditorView) {
  const range = view.state.selection.main
  const line = view.state.doc.lineAt(range.head)
  const heading = /^(#{1,6})[\t ]+(.*)$/.exec(line.text)
  const withoutHeading = heading?.[2] ?? line.text
  const nextText = heading?.[1] === '##' ? withoutHeading : `## ${withoutHeading}`
  const markerDifference = nextText.length - line.text.length
  const nextHead = Math.max(line.from, Math.min(line.from + nextText.length, range.head + markerDifference))

  view.dispatch({
    changes: { from: line.from, to: line.to, insert: nextText },
    selection: { anchor: nextHead },
    scrollIntoView: true,
    userEvent: 'input',
  })
}

export function runEditorAction(view: EditorView, action: EditorAction): boolean {
  if (view.composing) return false

  if (action === 'undo') {
    const handled = undo(view)
    view.focus()
    return handled
  }

  if (action === 'heading') {
    toggleHeading(view)
  } else if (action === 'bold') {
    insertSnippet(view, { before: '**', placeholder: 'bold text', after: '**' })
  } else if (action === 'link') {
    const range = view.state.selection.main
    const selected = view.state.sliceDoc(range.from, range.to)
    const label = selected || 'link text'
    const destination = 'https://example.com'
    const insert = `[${label}](${destination})`
    const destinationStart = range.from + label.length + 3

    view.dispatch({
      changes: { from: range.from, to: range.to, insert },
      selection: { anchor: destinationStart, head: destinationStart + destination.length },
      scrollIntoView: true,
      userEvent: 'input',
    })
  } else if (action === 'code') {
    const range = view.state.selection.main
    const selected = view.state.sliceDoc(range.from, range.to)
    const block = selected.includes('\n')
    insertSnippet(view, {
      before: block ? '```ts\n' : '`',
      placeholder: block ? '// synthetic code' : 'code',
      after: block ? '\n```' : '`',
    })
  } else if (action === 'math') {
    const range = view.state.selection.main
    const selected = view.state.sliceDoc(range.from, range.to)
    const block = !selected || selected.includes('\n')
    insertSnippet(view, {
      before: block ? '$$\n' : '$',
      placeholder: block ? 'E = mc^2' : 'x + y',
      after: block ? '\n$$' : '$',
    })
  }

  view.focus()
  return true
}
