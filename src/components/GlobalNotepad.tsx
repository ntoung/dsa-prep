import { X } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useEscapeToClose } from '../hooks/useEscapeToClose'
import { useMediaQuery } from '../hooks/useMediaQuery'

const MIN_WIDTH = 280
const MAX_WIDTH = 520
const DEFAULT_WIDTH = 380
const DESKTOP_QUERY = '(min-width: 700px)'

interface GlobalNotepadProps {
  value: string
  onChange: (text: string) => void
  onClose: () => void
}

// Desktop-width variant of App.tsx's global scratchpad: a resizable
// right-side sidebar instead of NotesPanel's bottom sheet. Kept as its own
// component rather than a NotesPanel prop/variant so per-problem notes, the
// annotation editor, and the solution editor - NotesPanel's other callers -
// stay on the bottom-sheet layout untouched, same rationale as
// LearnFlipCard duplicating ProblemCard's JSX (see CLAUDE.md). Falls back
// to NotesPanel's own bottom-sheet chrome below the 700px breakpoint, since
// a resizable side sidebar doesn't fit a phone-width viewport.
export function GlobalNotepad({ value, onChange, onClose }: GlobalNotepadProps) {
  useEscapeToClose(onClose)
  const isDesktop = useMediaQuery(DESKTOP_QUERY)
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  const draggingRef = useRef(false)

  const handlePointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
  }, [])

  const handlePointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    const next = window.innerWidth - e.clientX
    setWidth(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, next)))
  }, [])

  const handlePointerUp = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = false
    e.currentTarget.releasePointerCapture(e.pointerId)
  }, [])

  return (
    <div className="notepad-overlay" onClick={onClose}>
      <div
        className="notepad-panel"
        style={isDesktop ? { width } : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        {isDesktop && (
          <div
            className="notepad-resize-handle"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize notepad"
          />
        )}
        <div className="notes-panel-header">
          <h2>Notepad</h2>
          <button
            type="button"
            className="icon-button icon-button-sm"
            aria-label="Close notepad"
            title="Close notepad"
            onClick={onClose}
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        <textarea
          className="notes-textarea"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Jot anything - not tied to any specific problem..."
          autoFocus
        />
      </div>
    </div>
  )
}
