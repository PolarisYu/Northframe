import type { MouseEvent } from 'react'
import type { EditorAction } from './editor-commands'

interface EditorToolbarProps {
  onAction: (action: EditorAction) => void
}

const TOOLS: Array<{ action: EditorAction; label: string; text: string; shortcut?: string }> = [
  { action: 'undo', label: 'Undo last edit', text: '↶ Undo', shortcut: 'Ctrl/⌘ Z' },
  { action: 'heading', label: 'Toggle level-two heading', text: 'H2', shortcut: 'Ctrl/⌘ Shift H' },
  { action: 'bold', label: 'Bold selection', text: 'Bold', shortcut: 'Ctrl/⌘ B' },
  { action: 'link', label: 'Insert link', text: 'Link', shortcut: 'Ctrl/⌘ K' },
  { action: 'code', label: 'Insert inline or fenced code', text: 'Code', shortcut: 'Ctrl/⌘ E' },
  { action: 'math', label: 'Insert math source', text: '∑ Math', shortcut: 'Ctrl/⌘ Shift M' },
]

export function EditorToolbar({ onAction }: EditorToolbarProps) {
  const preserveEditorFocus = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
  }

  return (
    <div className="editor-toolbar" role="toolbar" aria-label="Markdown formatting">
      {TOOLS.map((tool) => (
        <button
          className="editor-tool"
          type="button"
          key={tool.action}
          aria-label={tool.label}
          title={tool.shortcut ? `${tool.label} · ${tool.shortcut}` : tool.label}
          onMouseDown={preserveEditorFocus}
          onClick={() => onAction(tool.action)}
        >
          {tool.text}
        </button>
      ))}
    </div>
  )
}
