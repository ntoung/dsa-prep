// The Solve workspace's "Notes" tab: the same per-problem note as the
// card's note button in Swipe and Learn (useNotes), edited inline instead
// of in NotesPanel's bottom sheet - there's room for it here. Saves on every
// keystroke, same as NotesPanel.
interface SolveNotesProps {
  problemTitle: string
  value: string
  onChange: (text: string) => void
}

export function SolveNotes({ problemTitle, value, onChange }: SolveNotesProps) {
  return (
    <div className="solve-panel-body solve-notes">
      <p className="solve-notes-hint">Same note as this problem's card in Swipe and Learn.</p>
      <textarea
        className="notes-textarea solve-notes-textarea"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Jot a mnemonic, gotcha, or reminder for this problem..."
        aria-label={`Note for ${problemTitle}`}
      />
    </div>
  )
}
