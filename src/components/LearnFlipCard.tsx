import { Check, Copy, ExternalLink, MessageSquarePlus, NotebookPen, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Language, Problem } from '../types'
import type { UserSolution } from '../hooks/useUserSolutions'
import type { useSolutionAnnotations } from '../hooks/useSolutionAnnotations'
import { buildSolutionOptions, getAnnotationSolutionKey, getInitialSolutionId, type SolutionOption } from '../lib/solutionOptions'
import { copyText } from '../lib/clipboard'
import { SolutionTabs } from './SolutionTabs'
import { AnnotatedSolutionCode } from './AnnotatedSolutionCode'
import type { AnnotationEditorTarget } from './AnnotationEditorHost'
import { CardActionsMenu, type CardAction } from './CardActionsMenu'

interface LearnFlipCardProps {
  problem: Problem
  flipped: boolean
  onToggleFlip: () => void
  onOpenNotes?: () => void
  hasNote?: boolean
  language: Language
  userSolutions: UserSolution[]
  solutionAnnotations: ReturnType<typeof useSolutionAnnotations>
  onAddSolution: () => void
  onEditSolution: (option: SolutionOption) => void
  onOpenAnnotationLine: (target: AnnotationEditorTarget) => void
}

export function LearnFlipCard({
  problem,
  flipped,
  onToggleFlip,
  onOpenNotes,
  hasNote = false,
  language,
  userSolutions,
  solutionAnnotations,
  onAddSolution,
  onEditSolution,
  onOpenAnnotationLine,
}: LearnFlipCardProps) {
  const [copied, setCopied] = useState(false)
  const [annotateMode, setAnnotateMode] = useState(false)
  const options = buildSolutionOptions(problem, language, userSolutions)
  const initialSolutionId = getInitialSolutionId(userSolutions)
  const [selectedId, setSelectedId] = useState(initialSolutionId)
  // This component isn't remounted per problem (LearnView reuses one
  // instance across different activeProblemIds), so the selection has to be
  // reset explicitly when the problem underneath it changes - and also when
  // adding/editing a solution changes what getInitialSolutionId returns for
  // the *same* problem (the editor opens on top of this still-mounted card
  // rather than remounting it). Deliberately keyed on the derived id, not on
  // userSolutions itself: userSolutions is a fresh array reference every
  // render, so depending on it directly would reset the open tab on any
  // unrelated re-render instead of only when the top-of-stack/default
  // actually changes.
  useEffect(() => {
    setSelectedId(initialSolutionId)
  }, [problem.id, initialSolutionId])
  const selected = options.find((o) => o.id === selectedId) ?? options[0]
  const code = selected.code
  const annotationSolutionKey = getAnnotationSolutionKey(selected.id, language)
  const lineAnnotations = solutionAnnotations.getAnnotations(problem.id, annotationSolutionKey)

  // Same reused-instance reasoning as the selectedId reset above - leaving
  // annotate mode on across a problem switch would apply it to a card the
  // user never explicitly asked to annotate.
  useEffect(() => {
    setAnnotateMode(false)
  }, [problem.id])

  useEffect(() => {
    if (!copied) return
    const timeout = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timeout)
  }, [copied])

  const linkButton = (
    <a
      className="icon-button icon-button-sm card-top-actions-right"
      href={problem.url}
      target="_blank"
      rel="noreferrer"
      aria-label="View original problem on LeetCode"
      title="View original problem on LeetCode"
      onClick={(e) => e.stopPropagation()}
    >
      <ExternalLink size={16} strokeWidth={2} aria-hidden="true" />
    </a>
  )

  // Shared between both faces so the difficulty/topic badges read
  // identically whichever side is showing.
  const cardTopHeader = (
    <div className="card-top-header">
      <span className={`difficulty-badge difficulty-${problem.difficulty.toLowerCase()}`}>{problem.difficulty}</span>
      {problem.patterns.map((pattern) => (
        <span key={pattern} className="pattern-tag">
          {pattern}
        </span>
      ))}
    </div>
  )

  // Front-face only, same as ProblemCard - acts on the solution shown there,
  // not the explanation on the back.
  const notesButton = onOpenNotes && (
    <button
      type="button"
      className={`icon-button icon-button-sm card-top-actions-right-2${hasNote ? ' icon-button-active' : ''}`}
      aria-label={hasNote ? 'Edit note' : 'Add note'}
      title={hasNote ? 'Edit note' : 'Add note'}
      onClick={(e) => {
        e.stopPropagation()
        onOpenNotes()
      }}
    >
      <NotebookPen size={16} strokeWidth={2} aria-hidden="true" />
    </button>
  )

  // Acts on the solution shown below, so it's anchored to the code block
  // itself (CardActionsMenu.tsx, positioned via .card-solution-wrap) rather
  // than the card's top corner where notes/link live - same grouping as
  // ProblemCard.tsx (see its comment).
  const solutionActions: CardAction[] = [
    { id: 'add-solution', icon: Plus, label: 'Add your own solution', onClick: onAddSolution },
    {
      id: 'annotate',
      icon: MessageSquarePlus,
      label: annotateMode ? 'Exit annotate mode' : 'Annotate solution',
      active: annotateMode,
      onClick: () => setAnnotateMode((v) => !v),
    },
    {
      id: 'copy',
      icon: copied ? Check : Copy,
      label: copied ? 'Solution copied' : 'Copy solution to clipboard',
      onClick: () => copyText(code).then((ok) => ok && setCopied(true)),
    },
  ]

  return (
    <div className="learn-flip-card" onClick={annotateMode ? undefined : onToggleFlip}>
      <div className={`card-inner${flipped ? ' flipped' : ''}`}>
        <div className="card-face card-front">
          {notesButton}
          {linkButton}
          {cardTopHeader}
          <h2 className="card-title">{problem.title}</h2>
          <SolutionTabs options={options} selectedId={selected.id} onSelect={setSelectedId} onEdit={onEditSolution} />
          <div className="card-solution-wrap">
            <AnnotatedSolutionCode
              code={code}
              annotations={lineAnnotations}
              annotateMode={annotateMode}
              onOpenLine={(lineIndex, lineText) =>
                onOpenAnnotationLine({ problemId: problem.id, solutionKey: annotationSolutionKey, lineIndex, lineText })
              }
            />
            <CardActionsMenu actions={solutionActions} key={problem.id} />
          </div>
          {selected.complexity && (
            <p className="solution-tab-complexity">
              Time: {selected.complexity.time} · Space: {selected.complexity.space}
            </p>
          )}
          <p className="card-flip-hint">
            {annotateMode ? 'Tap a line to add a note · tap the icon again when done' : 'Tap card for explanation'}
          </p>
        </div>
        <div className="card-face card-back">
          {linkButton}
          {cardTopHeader}
          <h2 className="card-title">{problem.title}</h2>
          <div className="detail-block">
            <h3>Summary</h3>
            <p>{problem.summary}</p>
          </div>
          <div className="detail-block">
            <h3>Approach</h3>
            <p>{problem.approachSummary}</p>
          </div>
          <div className="detail-block">
            <h3>Walkthrough</h3>
            <p>{problem.walkthrough}</p>
          </div>
          <div className="detail-block detail-complexity">
            <h3>Complexity</h3>
            <p>Time: {problem.complexity.time}</p>
            <p>Space: {problem.complexity.space}</p>
          </div>
          {problem.pitfalls.length > 0 && (
            <div className="detail-block">
              <h3>Pitfalls</h3>
              <ul>
                {problem.pitfalls.map((pitfall) => (
                  <li key={pitfall}>{pitfall}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
