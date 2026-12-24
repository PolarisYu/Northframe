import type { MarkdownCommand } from '../commands'
import type { EditorLabels, EditorMode } from '../types'

interface ToolbarProps {
  labels: EditorLabels
  mode: EditorMode
  readOnly: boolean
  canUndo: boolean
  canRedo: boolean
  uploading: boolean
  syncScroll: boolean
  onCommand: (command: MarkdownCommand) => void
  onUndo: () => void
  onRedo: () => void
  onPickImage: () => void
  onToggleSyncScroll: () => void
  fullscreen?: boolean
  onToggleFullscreen?: (() => void) | null
}

interface ToolbarButton {
  key: string
  glyph: string
  label: string
  command?: MarkdownCommand
  action?: 'undo' | 'redo' | 'image'
  disabled?: boolean
}

export function Toolbar({
  labels,
  mode,
  readOnly,
  canUndo,
  canRedo,
  uploading,
  syncScroll,
  onCommand,
  onUndo,
  onRedo,
  onPickImage,
  onToggleSyncScroll,
  fullscreen = false,
  onToggleFullscreen = null,
}: ToolbarProps) {
  const editing = mode !== 'preview' && !readOnly
  const inline: ToolbarButton[] = [
    { key: 'h1', glyph: 'H1', label: labels.heading1, command: 'heading1' },
    { key: 'h2', glyph: 'H2', label: labels.heading2, command: 'heading2' },
    { key: 'h3', glyph: 'H3', label: labels.heading3, command: 'heading3' },
  ]
  const marks: ToolbarButton[] = [
    { key: 'bold', glyph: 'B', label: labels.bold, command: 'bold' },
    { key: 'italic', glyph: 'I', label: labels.italic, command: 'italic' },
    { key: 'strike', glyph: 'S', label: labels.strike, command: 'strike' },
    { key: 'code', glyph: '</>', label: labels.inlineCode, command: 'inlineCode' },
    { key: 'code-block', glyph: '{ }', label: labels.codeBlock, command: 'codeBlock' },
  ]
  const blocks: ToolbarButton[] = [
    { key: 'quote', glyph: '❝', label: labels.quote, command: 'quote' },
    { key: 'ul', glyph: '•', label: labels.bulletList, command: 'bulletList' },
    { key: 'ol', glyph: '1.', label: labels.orderedList, command: 'orderedList' },
    { key: 'task', glyph: '☑', label: labels.taskList, command: 'taskList' },
    { key: 'link', glyph: '↗', label: labels.link, command: 'link' },
    { key: 'image', glyph: '▣', label: labels.image, action: 'image' },
    { key: 'table', glyph: '▦', label: labels.table, command: 'table' },
    { key: 'divider', glyph: '—', label: labels.divider, command: 'divider' },
  ]

  function renderButton(button: ToolbarButton) {
    const isAction = Boolean(button.action)
    const disabled = !editing
      || uploading && button.action === 'image'
      || (button.action === 'undo' && !canUndo)
      || (button.action === 'redo' && !canRedo)
      || button.disabled
    return (
      <button
        key={button.key}
        type="button"
        className={`nfe-toolbar-button nfe-toolbar-button--${button.key}`}
        title={button.label}
        aria-label={button.label}
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          if (button.action === 'undo') onUndo()
          else if (button.action === 'redo') onRedo()
          else if (button.action === 'image') onPickImage()
          else if (button.command) onCommand(button.command)
        }}
      >
        {button.glyph}
      </button>
    )
  }

  return (
    <div className="nfe-toolbar" role="toolbar" aria-label={labels.toolbar}>
      <div className="nfe-toolbar-group">
        {inline.map(renderButton)}
      </div>
      <span className="nfe-toolbar-sep" aria-hidden="true" />
      <div className="nfe-toolbar-group">
        {marks.map(renderButton)}
      </div>
      <span className="nfe-toolbar-sep" aria-hidden="true" />
      <div className="nfe-toolbar-group nfe-toolbar-group--wrap">
        {blocks.map(renderButton)}
      </div>
      <span className="nfe-toolbar-sep" aria-hidden="true" />
      <div className="nfe-toolbar-group">
        {renderButton({ key: 'undo', glyph: '↶', label: labels.undo, action: 'undo' })}
        {renderButton({ key: 'redo', glyph: '↷', label: labels.redo, action: 'redo' })}
      </div>
      {mode === 'split' ? (
        <>
          <span className="nfe-toolbar-sep" aria-hidden="true" />
          <div className="nfe-toolbar-group">
            <button
              type="button"
              className={syncScroll ? 'nfe-toolbar-button nfe-toolbar-sync is-active' : 'nfe-toolbar-button nfe-toolbar-sync'}
              title={syncScroll ? labels.syncScrollOn : labels.syncScrollOff}
              aria-label={syncScroll ? labels.syncScrollOn : labels.syncScrollOff}
              aria-pressed={syncScroll}
              onClick={onToggleSyncScroll}
            >
              ⇅
            </button>
          </div>
        </>
      ) : null}
      {onToggleFullscreen ? (
        <>
          <span className="nfe-toolbar-sep" aria-hidden="true" />
          <div className="nfe-toolbar-group">
            <button
              type="button"
              className={fullscreen ? 'nfe-toolbar-button nfe-toolbar-fullscreen is-active' : 'nfe-toolbar-button nfe-toolbar-fullscreen'}
              title={fullscreen ? labels.exitFullscreen : labels.fullscreen}
              aria-label={fullscreen ? labels.exitFullscreen : labels.fullscreen}
              aria-pressed={fullscreen}
              onMouseDown={(event) => event.preventDefault()}
              onClick={onToggleFullscreen}
            >
              ⛶
            </button>
          </div>
        </>
      ) : null}
      {uploading ? <span className="nfe-toolbar-status" role="status">{labels.uploading}</span> : null}
    </div>
  )
}
