import { MoreVertical } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useEscapeToClose } from '../hooks/useEscapeToClose'

export interface CardAction {
  id: string
  icon: LucideIcon
  label: string
  active?: boolean
  onClick: () => void
}

interface CardActionsMenuProps {
  actions: CardAction[]
}

// Groups the actions that operate on the solution code itself - add your own
// solution, annotate, copy - behind one trigger anchored to the code block
// (.card-solution-wrap), rather than each being its own icon crowding the
// block. Notes and the LeetCode link stay separate, plain always-visible
// icons at the card's top corner (see ProblemCard.tsx/LearnFlipCard.tsx) -
// they aren't about the solution code specifically, so they don't belong in
// this menu.
//
// Always click-to-open, on every pointer type - never hover-to-reveal-the-
// list, which would mean discovering five stacked icons by blindly hovering
// over code. The only thing that varies by pointer capability (via
// App.css's (hover: hover) media query) is whether the *trigger* itself is
// visible up front: a mouse can reveal it by hovering the code, the same
// "row hover reveals a '...' button, click opens the menu" pattern as
// GitHub/Notion; a touch pointer has no hover, so it stays visible outright.
//
// Every button here uses capture-phase handlers with the action invoked
// directly inline, the pattern this card's other buttons already rely on to
// survive Framer Motion's native drag/tap listeners (see ProblemCard.tsx's
// "Framer Motion + nested interactive elements gotcha" comment) - that makes
// this safe to reuse unchanged from LearnFlipCard.tsx too, same reasoning as
// SolutionTabs.tsx.
export function CardActionsMenu({ actions }: CardActionsMenuProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  useEscapeToClose(() => setOpen(false), open)

  // Closes the menu on a tap/click anywhere outside it - only ever sees
  // genuine outside clicks, since every click inside already stops
  // propagation in capture phase before it could reach this bubble-phase
  // document listener.
  useEffect(() => {
    if (!open) return
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('click', handleOutside)
    return () => document.removeEventListener('click', handleOutside)
  }, [open])

  if (actions.length === 0) return null

  return (
    <div className={`card-actions-menu${open ? ' card-actions-menu-open' : ''}`} ref={containerRef}>
      <button
        type="button"
        className="icon-button icon-button-sm card-actions-menu-toggle"
        aria-label={open ? 'Close actions menu' : 'More actions'}
        title={open ? 'Close actions menu' : 'More actions'}
        aria-expanded={open}
        onPointerDownCapture={(e) => e.stopPropagation()}
        onClickCapture={(e) => {
          e.stopPropagation()
          setOpen((v) => !v)
        }}
      >
        <MoreVertical size={16} strokeWidth={2} aria-hidden="true" />
      </button>
      <div className="card-actions-menu-list">
        {actions.map(({ id, icon: Icon, label, active, onClick }) => (
          <button
            key={id}
            type="button"
            className={`icon-button icon-button-sm card-actions-menu-item${active ? ' icon-button-active' : ''}`}
            aria-label={label}
            title={label}
            onPointerDownCapture={(e) => e.stopPropagation()}
            onClickCapture={(e) => {
              e.stopPropagation()
              onClick()
              setOpen(false)
            }}
          >
            <Icon size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  )
}
