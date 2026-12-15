// Symbol keys above the on-screen keyboard (shown on narrow screens only, via
// CSS): the characters Python needs constantly that phone keyboards bury on
// a second or third layer, plus indent/outdent/undo.
import type { EditorView } from '@codemirror/view'
import { indentLess, indentMore, undo } from '@codemirror/commands'
import { IndentDecrease, IndentIncrease, Undo2 } from 'lucide-react'
import type { PointerEvent, RefObject } from 'react'

const SYMBOL_KEYS = [':', '(', '[', '{', '=', '_', "'", '"', '.', ',', '+', '-', '<', '>']
const CLOSING_PAIRS: Record<string, string> = { '(': ')', '[': ']', '{': '}', "'": "'", '"': '"' }

interface CodeSymbolRowProps {
  viewRef: RefObject<EditorView | null>
}

export function CodeSymbolRow({ viewRef }: CodeSymbolRowProps) {
  // preventDefault on pointerdown keeps focus (and the phone keyboard) in
  // the editor instead of moving it to the tapped button.
  const keepEditorFocus = (event: PointerEvent) => event.preventDefault()

  const insert = (symbol: string) => {
    const view = viewRef.current
    if (!view) return
    const closing = CLOSING_PAIRS[symbol] ?? ''
    const { from, to } = view.state.selection.main
    view.dispatch({
      changes: { from, to, insert: symbol + closing },
      selection: { anchor: from + symbol.length },
      scrollIntoView: true,
    })
    view.focus()
  }

  const runCommand = (command: (view: EditorView) => boolean) => {
    const view = viewRef.current
    if (!view) return
    command(view)
    view.focus()
  }

  return (
    <div className="code-symbol-row" role="toolbar" aria-label="Code symbols">
      <button type="button" aria-label="Indent" onPointerDown={keepEditorFocus} onClick={() => runCommand(indentMore)}>
        <IndentIncrease size={16} aria-hidden="true" />
      </button>
      <button type="button" aria-label="Outdent" onPointerDown={keepEditorFocus} onClick={() => runCommand(indentLess)}>
        <IndentDecrease size={16} aria-hidden="true" />
      </button>
      <button type="button" aria-label="Undo" onPointerDown={keepEditorFocus} onClick={() => runCommand(undo)}>
        <Undo2 size={16} aria-hidden="true" />
      </button>
      {SYMBOL_KEYS.map((symbol) => (
        <button key={symbol} type="button" aria-label={`Insert ${symbol}`} onPointerDown={keepEditorFocus} onClick={() => insert(symbol)}>
          {symbol}
        </button>
      ))}
    </div>
  )
}
