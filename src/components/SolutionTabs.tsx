import { Pencil } from 'lucide-react'
import type { SolutionOption } from '../lib/solutionOptions'

interface SolutionTabsProps {
  options: SolutionOption[]
  selectedId: string
  onSelect: (id: string) => void
  onEdit: (option: SolutionOption) => void
}

// A wrapping pill row (never horizontally scrolling - see CLAUDE.md's
// gesture doc for why an overflow-x region inside these cards is
// specifically off-limits) letting either card switch between a problem's
// solutions. Every button here uses capture-phase handlers with the action
// invoked directly inline, the pattern ProblemCard.tsx's own buttons already
// rely on to survive Framer Motion's native drag/tap listeners - see its
// "Framer Motion + nested interactive elements gotcha" comment. That makes
// this safe to reuse unchanged from LearnFlipCard.tsx too, which has no
// drag to fight.
export function SolutionTabs({ options, selectedId, onSelect, onEdit }: SolutionTabsProps) {
  if (options.length <= 1) return null

  return (
    <div className="solution-tabs">
      {options.map((option) => {
        const active = option.id === selectedId
        return (
          // The edit icon is a sibling button, not nested inside the select
          // button - React's simulated capture phase runs ancestor-before-
          // descendant, so an outer element's onClickCapture would swallow a
          // nested one's before it ever fires.
          <div key={option.id} className="solution-tab-group">
            <button
              type="button"
              className={`solution-tab${active ? ' solution-tab-active' : ''}`}
              aria-pressed={active}
              onPointerDownCapture={(e) => e.stopPropagation()}
              onClickCapture={(e) => {
                e.stopPropagation()
                onSelect(option.id)
              }}
            >
              {option.label}
            </button>
            {active && option.removable && (
              <button
                type="button"
                className="solution-tab-edit-button"
                aria-label="Edit this solution"
                title="Edit this solution"
                onPointerDownCapture={(e) => e.stopPropagation()}
                onClickCapture={(e) => {
                  e.stopPropagation()
                  onEdit(option)
                }}
              >
                <Pencil size={12} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
