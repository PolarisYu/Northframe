import React, { type ReactNode } from 'react'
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
  icon: ReactNode
  label: string
  command?: MarkdownCommand
  action?: 'undo' | 'redo' | 'image'
  disabled?: boolean
  className?: string
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="nfe-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
}

const icons = {
  quote: <Icon><path d="M9 11H5.5A1.5 1.5 0 0 1 4 9.5v-3A1.5 1.5 0 0 1 5.5 5h3A1.5 1.5 0 0 1 10 6.5V10c0 4-1.5 6-4 7" /><path d="M20 11h-3.5A1.5 1.5 0 0 1 15 9.5v-3A1.5 1.5 0 0 1 16.5 5h3A1.5 1.5 0 0 1 21 6.5V10c0 4-1.5 6-4 7" /></Icon>,
  bulletList: <Icon><circle cx="4.5" cy="7" r="1.2" fill="currentColor" stroke="none" /><circle cx="4.5" cy="12" r="1.2" fill="currentColor" stroke="none" /><circle cx="4.5" cy="17" r="1.2" fill="currentColor" stroke="none" /><path d="M8.5 7h11M8.5 12h11M8.5 17h11" /></Icon>,
  orderedList: <Icon><path d="M4 6h1.5v4M4 10h3M4 15.5c0-1 2.5-1 2.5 0 0 .8-2.5 1.7-2.5 2.5h3" /><path d="M11 7h9M11 12h9M11 17h9" /></Icon>,
  taskList: <Icon><rect x="3.5" y="4.5" width="6" height="6" rx="1" /><path d="m4.8 7.5 1.4 1.3 2.2-2.3" /><rect x="3.5" y="13.5" width="6" height="6" rx="1" /><path d="M12.5 7.5h8M12.5 16.5h8" /></Icon>,
  link: <Icon><path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7l-1.5 1.5" /><path d="M13.5 10.5a4 4 0 0 0-5.7 0L5 13.3a4 4 0 0 0 5.7 5.7l1.5-1.5" /></Icon>,
  image: <Icon><rect x="3.5" y="4.5" width="17" height="15" rx="1" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m4.5 17 5-4.5 3.5 3 2.5-2 4 3.5" /></Icon>,
  table: <Icon><rect x="3.5" y="4.5" width="17" height="15" rx="1" /><path d="M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15M15 4.5v15" /></Icon>,
  divider: <Icon><path d="M4 12h16" /><path d="M8 7h8M8 17h8" opacity="0.45" /></Icon>,
  undo: <Icon><path d="M9 8 4.5 12.5 9 17" /><path d="M5 12.5h8.5a5 5 0 0 1 5 5V18" /></Icon>,
  redo: <Icon><path d="m15 8 4.5 4.5L15 17" /><path d="M19 12.5h-8.5a5 5 0 0 0-5 5V18" /></Icon>,
  sync: <Icon><path d="M8 4v15M8 19l-3-3M8 4l3 3" /><path d="M16 20V5M16 5l-3 3M16 20l3-3" /></Icon>,
  fullscreen: <Icon><path d="M9 4H4v5M15 4h5v5M20 15v5h-5M4 15v5h5" /></Icon>,
}
const textIcon = (text: string, className = '') => <span className={`nfe-tool-glyph ${className}`.trim()}>{text}</span>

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
    { key: 'h1', icon: textIcon('H1', 'is-heading'), label: labels.heading1, command: 'heading1' },
    { key: 'h2', icon: textIcon('H2', 'is-heading'), label: labels.heading2, command: 'heading2' },
    { key: 'h3', icon: textIcon('H3', 'is-heading'), label: labels.heading3, command: 'heading3' },
  ]
  const marks: ToolbarButton[] = [
    { key: 'bold', icon: textIcon('B', 'is-bold'), label: labels.bold, command: 'bold' },
    { key: 'italic', icon: textIcon('I', 'is-italic'), label: labels.italic, command: 'italic' },
    { key: 'strike', icon: textIcon('S', 'is-strike'), label: labels.strike, command: 'strike' },
    { key: 'code', icon: textIcon('</>', 'is-code'), label: labels.inlineCode, command: 'inlineCode' },
    { key: 'code-block', icon: textIcon('{ }', 'is-code'), label: labels.codeBlock, command: 'codeBlock' },
  ]
  const blocks: ToolbarButton[] = [
    { key: 'quote', icon: icons.quote, label: labels.quote, command: 'quote' },
    { key: 'ul', icon: icons.bulletList, label: labels.bulletList, command: 'bulletList' },
    { key: 'ol', icon: icons.orderedList, label: labels.orderedList, command: 'orderedList' },
    { key: 'task', icon: icons.taskList, label: labels.taskList, command: 'taskList' },
    { key: 'link', icon: icons.link, label: labels.link, command: 'link' },
    { key: 'image', icon: icons.image, label: labels.image, action: 'image' },
    { key: 'table', icon: icons.table, label: labels.table, command: 'table' },
    { key: 'divider', icon: icons.divider, label: labels.divider, command: 'divider' },
  ]

  function renderButton(button: ToolbarButton) {
    const disabled = !editing
      || (uploading && button.action === 'image')
      || (button.action === 'undo' && !canUndo)
      || (button.action === 'redo' && !canRedo)
      || button.disabled
    return (
      <button
        key={button.key}
        type="button"
        className={`nfe-toolbar-button nfe-toolbar-button--${button.key} ${button.className ?? ''}`.trim()}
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
        {button.icon}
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
        {renderButton({ key: 'undo', icon: icons.undo, label: labels.undo, action: 'undo' })}
        {renderButton({ key: 'redo', icon: icons.redo, label: labels.redo, action: 'redo' })}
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
              onMouseDown={(event) => event.preventDefault()}
              onClick={onToggleSyncScroll}
            >
              {icons.sync}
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
              {icons.fullscreen}
            </button>
          </div>
        </>
      ) : null}
      {uploading ? <span className="nfe-toolbar-status" role="status">{labels.uploading}</span> : null}
    </div>
  )
}
