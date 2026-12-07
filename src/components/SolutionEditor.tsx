import { Star, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { useEscapeToClose } from '../hooks/useEscapeToClose'

interface SolutionEditorProps {
  initialLabel?: string
  initialCode?: string
  initialIsDefault?: boolean
  onSave: (label: string, code: string, isDefault: boolean) => void
  // Present only when editing an existing user solution, not when adding a
  // new one.
  onDelete?: () => void
  onClose: () => void
}

export function SolutionEditor({
  initialLabel = '',
  initialCode = '',
  initialIsDefault = false,
  onSave,
  onDelete,
  onClose,
}: SolutionEditorProps) {
  const [label, setLabel] = useState(initialLabel)
  const [code, setCode] = useState(initialCode)
  const [isDefault, setIsDefault] = useState(initialIsDefault)
  useEscapeToClose(onClose)

  const canSave = label.trim() !== '' && code.trim() !== ''

  const handleSave = () => {
    if (!canSave) return
    onSave(label.trim(), code, isDefault)
    onClose()
  }

  const handleDelete = () => {
    onDelete?.()
    onClose()
  }

  return (
    <div className="notes-overlay" onClick={onClose}>
      <div className="notes-panel solution-editor-panel" onClick={(e) => e.stopPropagation()}>
        <div className="notes-panel-header">
          <h2>{onDelete ? 'Edit your solution' : 'Add your solution'}</h2>
          <button type="button" className="icon-button icon-button-sm" aria-label="Close" title="Close" onClick={onClose}>
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        <input
          className="solution-editor-label-input"
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Label, e.g. My recursive attempt"
          aria-label="Solution label"
          autoFocus
        />
        <textarea
          className="notes-textarea solution-editor-code-textarea"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Paste or write your solution here..."
          aria-label="Solution code"
          spellCheck={false}
        />
        <div className="solution-editor-actions">
          {onDelete && (
            <button type="button" className="icon-button icon-button-danger" aria-label="Delete" title="Delete" onClick={handleDelete}>
              <Trash2 size={18} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className={`icon-button${isDefault ? ' icon-button-active' : ''}`}
            aria-pressed={isDefault}
            aria-label={isDefault ? 'Unset as default solution' : 'Set as default solution'}
            title={isDefault ? 'Unset as default solution' : 'Set as default solution'}
            onClick={() => setIsDefault((v) => !v)}
          >
            <Star size={18} strokeWidth={2} fill={isDefault ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
          <button type="button" className="solution-editor-save-button" disabled={!canSave} onClick={handleSave}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
