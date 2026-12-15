// The Solve workspace's "Solution" tab: the card's solution face (solution
// switcher incl. your own solutions, progressive reveal, line annotations,
// add/copy actions) followed by the card's explanation face (approach,
// walkthrough, complexity, pitfalls).
//
// Composes the same shared leaf components LearnFlipCard does rather than
// reusing ProblemCard - see CLAUDE.md's gesture constraints for why
// ProblemCard's JSX isn't shared. No drag gesture here, so plain onClick
// handlers are correct (no capture-phase workaround needed).
import { Check, ChevronLeft, ChevronRight, Copy, MessageSquarePlus, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { useSolutionAnnotations } from '../hooks/useSolutionAnnotations'
import type { UserSolution } from '../hooks/useUserSolutions'
import { copyText } from '../lib/clipboard'
import { getSolution } from '../lib/getSolution'
import { buildSolutionOptions, getAnnotationSolutionKey, getInitialSolutionId, type SolutionOption } from '../lib/solutionOptions'
import type { Language, Problem, RevealStage } from '../types'
import { AnnotatedSolutionCode } from './AnnotatedSolutionCode'
import type { AnnotationEditorTarget } from './AnnotationEditorHost'
import { CardActionsMenu, type CardAction } from './CardActionsMenu'
import { SolutionTabs } from './SolutionTabs'

// The editor is Python-only, so the reference solution shown beside it is
// too - regardless of the Settings display language Swipe/Learn use.
const SOLVE_LANGUAGE: Language = 'python'
const COPIED_FEEDBACK_MS = 1500

interface SolveSolutionProps {
  problem: Problem
  userSolutions: UserSolution[]
  solutionAnnotations: ReturnType<typeof useSolutionAnnotations>
  // Settings' "Progressive reveal": step from skeleton to full solution
  // instead of showing it all at once (when the problem has stages authored).
  progressiveReveal: boolean
  onAddSolution: () => void
  onEditSolution: (option: SolutionOption) => void
  onOpenAnnotationLine: (target: AnnotationEditorTarget) => void
}

export function SolveSolution({
  problem,
  userSolutions,
  solutionAnnotations,
  progressiveReveal,
  onAddSolution,
  onEditSolution,
  onOpenAnnotationLine,
}: SolveSolutionProps) {
  const options = buildSolutionOptions(problem, SOLVE_LANGUAGE, userSolutions)
  const initialSolutionId = getInitialSolutionId(userSolutions)
  const [selectedId, setSelectedId] = useState(initialSolutionId)
  const [stageIndex, setStageIndex] = useState(0)
  const [annotateMode, setAnnotateMode] = useState(false)
  const [copied, setCopied] = useState(false)

  // Adding/editing one of your own solutions can change which one should be
  // shown by default (the editor opens on top of this still-mounted panel),
  // same reasoning as LearnFlipCard's identical reset.
  useEffect(() => {
    setSelectedId(initialSolutionId)
  }, [initialSolutionId])

  useEffect(() => {
    if (!copied) return
    const timeout = setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS)
    return () => clearTimeout(timeout)
  }, [copied])

  const selected = options.find((o) => o.id === selectedId) ?? options[0]
  const solution = getSolution(problem, SOLVE_LANGUAGE)
  // Same rule as ProblemCard: stages only exist on the primary solution, so
  // an alternate or your own solution is always shown in full.
  const stages: RevealStage[] | null =
    selected.id === 'primary' && progressiveReveal && solution.revealStages && solution.revealStages.length > 0
      ? [...solution.revealStages, { label: 'Solution', code: solution.code }]
      : null
  const currentStage = stages ? Math.min(stageIndex, stages.length - 1) : 0
  const code = stages ? stages[currentStage].code : selected.code
  // Annotations anchor to lines of the full solution - a skeleton stage's
  // line numbers mean something else, so annotating is only offered (and
  // existing notes only shown) once the full solution is on screen.
  const isShowingFullSolution = !stages || currentStage === stages.length - 1
  const isAnnotating = annotateMode && isShowingFullSolution
  const annotationSolutionKey = getAnnotationSolutionKey(selected.id, SOLVE_LANGUAGE)
  const lineAnnotations = isShowingFullSolution ? solutionAnnotations.getAnnotations(problem.id, annotationSolutionKey) : {}

  const solutionActions: CardAction[] = [
    { id: 'add-solution', icon: Plus, label: 'Add your own solution', onClick: onAddSolution },
    ...(isShowingFullSolution
      ? [
          {
            id: 'annotate',
            icon: MessageSquarePlus,
            label: isAnnotating ? 'Exit annotate mode' : 'Annotate solution',
            active: isAnnotating,
            onClick: () => setAnnotateMode((value) => !value),
          },
        ]
      : []),
    {
      id: 'copy',
      icon: copied ? Check : Copy,
      label: copied ? 'Solution copied' : 'Copy solution to clipboard',
      onClick: () => copyText(code).then((ok) => ok && setCopied(true)),
    },
  ]

  return (
    <article className="solve-panel-body">
      <SolutionTabs options={options} selectedId={selected.id} onSelect={setSelectedId} onEdit={onEditSolution} />
      <div className="card-solution-wrap">
        <AnnotatedSolutionCode
          code={code}
          annotations={lineAnnotations}
          annotateMode={isAnnotating}
          onOpenLine={(lineIndex, lineText) =>
            onOpenAnnotationLine({ problemId: problem.id, solutionKey: annotationSolutionKey, lineIndex, lineText })
          }
        />
        <CardActionsMenu actions={solutionActions} />
      </div>

      {stages ? (
        <div className="card-stage-nav">
          <button
            type="button"
            className="icon-button icon-button-sm"
            aria-label="Previous step"
            title="Previous step"
            disabled={currentStage === 0}
            onClick={() => setStageIndex(Math.max(0, currentStage - 1))}
          >
            <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
          </button>
          <p className="card-stage-hint">
            {stages[currentStage].label} ({currentStage + 1}/{stages.length})
          </p>
          <button
            type="button"
            className="icon-button icon-button-sm"
            aria-label="Next step"
            title="Next step"
            disabled={currentStage === stages.length - 1}
            onClick={() => setStageIndex(Math.min(stages.length - 1, currentStage + 1))}
          >
            <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      ) : (
        selected.complexity && (
          <p className="solution-tab-complexity">
            Time: {selected.complexity.time} · Space: {selected.complexity.space}
          </p>
        )
      )}
      {isAnnotating && <p className="card-flip-hint">Click a line to add a note · click the annotate icon again when done</p>}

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
    </article>
  )
}
