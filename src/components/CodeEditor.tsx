// Thin React wrapper around CodeMirror 6. CodeMirror owns the document; React
// only seeds the initial value and is told about changes, which avoids
// re-creating the editor (and losing cursor/undo history) on every keystroke.
// Remount it (via `key`) to load a different document.
import { indentWithTab } from '@codemirror/commands'
import { python } from '@codemirror/lang-python'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorState, StateEffect, StateField } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, keymap } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { basicSetup } from 'codemirror'
import { useEffect, useRef } from 'react'

interface CodeEditorProps {
  initialValue: string
  fontSize: number
  errorLine: number | null
  onChange: (value: string) => void
  onReady: (view: EditorView | null) => void
  // LeetCode's bindings: Mod-' runs the examples, Mod-Enter submits.
  onRun: () => void
  onSubmit: () => void
}

const setErrorLine = StateEffect.define<number | null>()

const errorLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, transaction) {
    let next = decorations.map(transaction.changes)
    for (const effect of transaction.effects) {
      if (!effect.is(setErrorLine)) continue
      const line = effect.value
      next =
        line !== null && line >= 1 && line <= transaction.state.doc.lines
          ? Decoration.set([Decoration.line({ class: 'cm-error-line' }).range(transaction.state.doc.line(line).from)])
          : Decoration.none
    }
    return next
  },
  provide: (field) => EditorView.decorations.from(field),
})

// Colors come from --syn-* CSS variables (App.css) so one style works in
// both light and dark mode. Replaces basicSetup's defaultHighlightStyle,
// whose fixed dark-blue/purple tokens are unreadable on a dark background.
const syntaxColors = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword, tags.operatorKeyword], color: 'var(--syn-keyword)' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--syn-string)' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--syn-number)' },
  { tag: tags.comment, color: 'var(--syn-comment)', fontStyle: 'italic' },
  { tag: [tags.function(tags.definition(tags.variableName)), tags.function(tags.variableName)], color: 'var(--syn-function)' },
  { tag: [tags.definition(tags.className), tags.className, tags.typeName, tags.standard(tags.variableName)], color: 'var(--syn-type)' },
  { tag: [tags.self, tags.propertyName], color: 'var(--syn-property)' },
])

const appTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--code-bg)', color: 'var(--syn-text)' },
  '.cm-content': { caretColor: 'var(--syn-text)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--syn-text)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: 'var(--syn-selection) !important',
  },
  '.cm-matchingBracket': { backgroundColor: 'var(--syn-selection)', outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--mono, ui-monospace, Consolas, monospace)', lineHeight: '1.5' },
  '.cm-gutters': { backgroundColor: 'var(--code-bg)', color: 'var(--text)', borderRight: '1px solid var(--border)' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'transparent' },
  '.cm-error-line': { backgroundColor: 'rgba(239, 68, 68, 0.18)' },
})

// Phone keyboards fight code: autocorrect rewrites identifiers and
// autocapitalize turns `def` into `Def`. Turn all of that off.
const mobileFriendlyInput = EditorView.contentAttributes.of({
  autocorrect: 'off',
  autocapitalize: 'off',
  spellcheck: 'false',
  'aria-label': 'Code editor',
})

export function CodeEditor({ initialValue, fontSize, errorLine, onChange, onReady, onRun, onSubmit }: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const initialValueRef = useRef(initialValue)
  // Latest callbacks, read by CodeMirror's long-lived listeners so the editor
  // never has to be rebuilt just because a parent re-rendered.
  const callbacksRef = useRef({ onChange, onRun, onSubmit })

  useEffect(() => {
    callbacksRef.current = { onChange, onRun, onSubmit }
  }, [onChange, onRun, onSubmit])

  useEffect(() => {
    if (!hostRef.current) return
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        // Only read at mount - load a different document by remounting via `key`.
        doc: initialValueRef.current,
        extensions: [
          keymap.of([
            { key: "Mod-'", run: () => (callbacksRef.current.onRun(), true) },
            { key: 'Mod-Enter', run: () => (callbacksRef.current.onSubmit(), true) },
          ]),
          basicSetup,
          python(),
          syntaxHighlighting(syntaxColors),
          keymap.of([indentWithTab]),
          errorLineField,
          appTheme,
          mobileFriendlyInput,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) callbacksRef.current.onChange(update.state.doc.toString())
          }),
        ],
      }),
    })
    viewRef.current = view
    onReady(view)
    return () => {
      onReady(null)
      view.destroy()
      viewRef.current = null
    }
  }, [onReady])

  useEffect(() => {
    viewRef.current?.dispatch({ effects: setErrorLine.of(errorLine) })
  }, [errorLine])

  return <div ref={hostRef} className="code-editor" style={{ fontSize }} />
}
