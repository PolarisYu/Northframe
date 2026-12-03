import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { bracketMatching, defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorState, Prec } from '@codemirror/state'
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  keymap,
  lineNumbers,
  placeholder,
} from '@codemirror/view'
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { runEditorAction, type EditorAction } from './editor-commands'

export interface CodeMirrorEditorHandle {
  replaceDocument: (content: string) => boolean
  runAction: (action: EditorAction) => boolean
  focus: () => void
  requestMeasure: () => void
}

interface CodeMirrorEditorProps {
  initialValue: string
  onChange: (value: string) => void
  onCompositionChange: (composing: boolean) => void
}

/**
 * The EditorView is created once per mounted component. Incoming React props are
 * callback refs, not a controlled document, so renders and IME updates never
 * replace the document, selection, scroll position, or undo history.
 */
export const CodeMirrorEditor = forwardRef<CodeMirrorEditorHandle, CodeMirrorEditorProps>(
  function CodeMirrorEditor({ initialValue, onChange, onCompositionChange }, ref) {
    const hostRef = useRef<HTMLDivElement>(null)
    const viewRef = useRef<EditorView | null>(null)
    const initialValueRef = useRef(initialValue)
    const onChangeRef = useRef(onChange)
    const onCompositionChangeRef = useRef(onCompositionChange)

    useEffect(() => {
      onChangeRef.current = onChange
    }, [onChange])

    useEffect(() => {
      onCompositionChangeRef.current = onCompositionChange
    }, [onCompositionChange])

    useImperativeHandle(ref, () => ({
      replaceDocument(content) {
        const view = viewRef.current
        if (!view || view.composing) return false
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: content },
          selection: { anchor: 0 },
          scrollIntoView: true,
          userEvent: 'input',
        })
        view.focus()
        return true
      },
      runAction(action) {
        const view = viewRef.current
        return view ? runEditorAction(view, action) : false
      },
      focus() {
        viewRef.current?.focus()
      },
      requestMeasure() {
        viewRef.current?.requestMeasure()
      },
    }), [])

    useEffect(() => {
      const host = hostRef.current
      if (!host) return

      const view = new EditorView({
        parent: host,
        state: EditorState.create({
          doc: initialValueRef.current,
          extensions: [
            lineNumbers(),
            highlightActiveLine(),
            drawSelection(),
            history(),
            markdown(),
            bracketMatching(),
            syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
            EditorState.tabSize.of(2),
            EditorView.lineWrapping,
            placeholder('Write synthetic Markdown for the editor lab…'),
            EditorView.contentAttributes.of({
              'aria-label': 'Markdown source editor',
              'aria-multiline': 'true',
              spellcheck: 'true',
            }),
            EditorView.domEventHandlers({
              compositionstart() {
                onCompositionChangeRef.current(true)
              },
              compositionend() {
                onCompositionChangeRef.current(false)
              },
            }),
            Prec.high(keymap.of([
              { key: 'Mod-b', run: (view) => runEditorAction(view, 'bold') },
              { key: 'Mod-k', run: (view) => runEditorAction(view, 'link') },
              { key: 'Mod-e', run: (view) => runEditorAction(view, 'code') },
              { key: 'Mod-Shift-m', run: (view) => runEditorAction(view, 'math') },
              { key: 'Mod-Shift-h', run: (view) => runEditorAction(view, 'heading') },
            ])),
            keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
            EditorView.updateListener.of((update) => {
              if (update.docChanged) onChangeRef.current(update.state.doc.toString())
            }),
          ],
        }),
      })

      viewRef.current = view
      return () => {
        viewRef.current = null
        view.destroy()
      }
    }, [])

    return <div className="codemirror-host" ref={hostRef} />
  },
)
