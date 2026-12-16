// The Solve tab: a problem picker (grouped by category, respecting the same
// problem-list and difficulty settings as Swipe) that opens a LeetCode-style
// workspace for writing and running a solution. A separate practice mode
// alongside Swipe, not a replacement for it - it never touches the
// spaced-repetition review state.
import { ArrowRight, CircleCheck, CircleDashed, CircleDot, RotateCw, X } from 'lucide-react'
import { lazy, Suspense, useMemo, useState } from 'react'
import { ALL_PROBLEMS, PROBLEMS_BY_ID } from '../data/problems'
import { isProblemInEnabledLists } from '../data/problemLists'
import type { useCodeDrafts } from '../hooks/useCodeDrafts'
import type { useNotes } from '../hooks/useNotes'
import { useOverlayHistory } from '../hooks/useOverlayHistory'
import { useProblemDetails } from '../hooks/useProblemDetails'
import type { useReviewState } from '../hooks/useReviewState'
import { useRunnerStatus } from '../hooks/useRunnerStatus'
import type { useSettings } from '../hooks/useSettings'
import type { useSolutionAnnotations } from '../hooks/useSolutionAnnotations'
import type { useSubmissions } from '../hooks/useSubmissions'
import type { useUserSolutions } from '../hooks/useUserSolutions'
import { starterCode } from '../lib/runner/starterCode'
import { TESTED_PROBLEM_IDS } from '../lib/runner/testSuites'
import { nextUnsolvedProblemId, type SolveStatus } from '../lib/solveProgress'
import type { ProblemSummary } from '../types'
import { AnnotationEditorHost, type AnnotationEditorTarget } from './AnnotationEditorHost'
import { LazyLoadBoundary } from './LazyLoadBoundary'
import { ProblemLoading } from './ProblemLoading'
import { SolutionEditorHost, type SolutionEditorTarget } from './SolutionEditorHost'

// Its own chunk: CodeMirror + the workspace only download when a problem is
// actually opened, keeping the main bundle the size it was before Solve.
const SolveWorkspace = lazy(() => import('./SolveWorkspace'))

interface SolveViewProps {
  settings: ReturnType<typeof useSettings>
  drafts: ReturnType<typeof useCodeDrafts>
  submissions: ReturnType<typeof useSubmissions>
  userSolutions: ReturnType<typeof useUserSolutions>
  review: ReturnType<typeof useReviewState>
  notes: ReturnType<typeof useNotes>
  solutionAnnotations: ReturnType<typeof useSolutionAnnotations>
  // Owned by App rather than this component, so a pattern-tag jump to Learn
  // (which unmounts this tab) lands back on the same open problem when the
  // Learn topic is closed - App returns to this tab via its returnTab logic.
  activeProblemId: string | null
  onActiveProblemChange: (problemId: string | null) => void
  // Close-button label: set when another tab launched the problem.
  closeLabel?: string
  onOpenTopic: (category: string) => void
}

interface CategoryGroup {
  category: string
  problems: ProblemSummary[]
}

// Category order follows problems.json's own (roadmap) order, the same order
// the rest of the app presents categories in.
function groupByCategory(problems: ProblemSummary[]): CategoryGroup[] {
  const groups = new Map<string, ProblemSummary[]>()
  for (const problem of problems) {
    groups.set(problem.category, [...(groups.get(problem.category) ?? []), problem])
  }
  return [...groups].map(([category, items]) => ({ category, problems: items }))
}

const STATUS_ICON: Record<SolveStatus, { Icon: typeof CircleCheck; label: string }> = {
  solved: { Icon: CircleCheck, label: 'Solved' },
  attempted: { Icon: CircleDot, label: 'Attempted' },
  untouched: { Icon: CircleDashed, label: 'Not attempted' },
}

function savedSolutionLabel(): string {
  return `Solved in editor (${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})`
}

export function SolveView({
  settings,
  drafts,
  submissions,
  userSolutions,
  review,
  notes,
  solutionAnnotations,
  activeProblemId,
  onActiveProblemChange: setActiveProblemId,
  closeLabel = 'Back to problem list',
  onOpenTopic,
}: SolveViewProps) {
  // Mounting the tab is what starts Pyodide downloading, so Python is usually
  // ready by the time a problem has been picked.
  useRunnerStatus()
  const [solutionEditorTarget, setSolutionEditorTarget] = useState<SolutionEditorTarget | null>(null)
  const [annotationEditorTarget, setAnnotationEditorTarget] = useState<AnnotationEditorTarget | null>(null)
  const closeProblem = () => setActiveProblemId(null)
  // Keyed on "a problem is open", not on which one: the workspace's Next
  // button swaps problems in place, and that should neither push a history
  // entry per problem nor pop the one already pushed - one back press always
  // returns to the list.
  // Keyed on the id resolving to a real problem, so a stale/unknown id never
  // pushes a history entry with no overlay behind it.
  const isProblemOpen = activeProblemId !== null && PROBLEMS_BY_ID.has(activeProblemId)
  useOverlayHistory(isProblemOpen ? 'open' : null, closeProblem)

  const problems = useMemo(
    () =>
      ALL_PROBLEMS.filter(
        (problem) =>
          isProblemInEnabledLists(problem, settings.enabledLists) && settings.enabledDifficulties.includes(problem.difficulty),
      ),
    [settings.enabledLists, settings.enabledDifficulties],
  )
  const groups = useMemo(() => groupByCategory(problems), [problems])
  const solvedCount = problems.filter((problem) => submissions.getStatus(problem.id) === 'solved').length
  const testedCount = problems.filter((problem) => TESTED_PROBLEM_IDS.has(problem.id)).length
  const problemIds = problems.map((problem) => problem.id)
  const isTested = (id: string) => TESTED_PROBLEM_IDS.has(id)
  const nextAfter = (currentId: string | null) => {
    const id = nextUnsolvedProblemId(problemIds, currentId, isTested, submissions.getStatus)
    return id ? PROBLEMS_BY_ID.get(id) : undefined
  }
  const nextUnsolved = nextAfter(null)

  const activeSummary = activeProblemId ? PROBLEMS_BY_ID.get(activeProblemId) : undefined
  const nextAfterActive = activeSummary ? nextAfter(activeSummary.id) : undefined
  // The open problem's write-up, plus the Next button's target prefetched so
  // stepping to it doesn't stop on a loading screen.
  const details = useProblemDetails(
    [activeSummary?.id, nextAfterActive?.id].filter((id): id is string => id !== undefined),
  )
  const activeProblem = activeSummary ? details.problems.get(activeSummary.id) : undefined
  const activeStarter = activeProblem ? starterCode(activeProblem.solutionCode) : ''

  return (
    <div className="solve-view">
      {/* Inert while a problem is open: the workspace below is a modal dialog
          with its own <h1>, so the picker behind it (including its own
          <h1>) leaves the accessibility tree and the tab order. */}
      <div className="solve-picker" inert={isProblemOpen}>
        <h1 className="view-title">Solve</h1>
        <p className="solve-summary">
          {solvedCount} of {problems.length} solved · {testedCount} with tests so far
        </p>
        {nextUnsolved && (
          <button type="button" className="solve-next-button" onClick={() => setActiveProblemId(nextUnsolved.id)}>
            <span>
              Next unsolved: <strong>{nextUnsolved.title}</strong>
            </span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        )}

        {groups.map((group) => (
          <section key={group.category} className="solve-category" aria-labelledby={`solve-cat-${group.category}`}>
            <h2 id={`solve-cat-${group.category}`} className="solve-category-title">
              {group.category}
            </h2>
            <ul className="solve-problem-list">
              {group.problems.map((problem) => {
                const status = submissions.getStatus(problem.id)
                const { Icon, label } = STATUS_ICON[status]
                const isTested = TESTED_PROBLEM_IDS.has(problem.id)
                return (
                  <li key={problem.id}>
                    <button
                      type="button"
                      className="solve-problem-row"
                      aria-label={`${problem.title}, ${problem.difficulty}, ${label}${isTested ? '' : ', no tests yet'}`}
                      onClick={() => setActiveProblemId(problem.id)}
                    >
                      <Icon size={16} className={`solve-status is-${status}`} aria-hidden="true" />
                      <span className="solve-problem-title">{problem.title}</span>
                      {!isTested && <span className="solve-untested-tag">no tests yet</span>}
                      <span className={`difficulty-dot difficulty-dot-${problem.difficulty.toLowerCase()}`} aria-hidden="true" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>

      {activeSummary && !activeProblem && (
        <ProblemLoading
          className="solve-overlay"
          hasFailed={details.failedIds.has(activeSummary.id)}
          onClose={closeProblem}
        />
      )}
      {activeProblem && (
        <LazyLoadBoundary
          fallback={
            <div className="solve-overlay solve-overlay-loading" role="alert">
              <p>Couldn't load the editor. Check your connection, then reload.</p>
              <div className="solve-load-error-actions">
                <button type="button" className="solve-load-error-button" onClick={() => window.location.reload()}>
                  <RotateCw size={16} aria-hidden="true" /> Reload
                </button>
                <button type="button" className="solve-load-error-button" onClick={closeProblem}>
                  <X size={16} aria-hidden="true" /> Close
                </button>
              </div>
            </div>
          }
        >
        <Suspense fallback={<div className="solve-overlay solve-overlay-loading">Loading editor...</div>}>
          <SolveWorkspace
            key={activeProblem.id}
            problem={activeProblem}
            initialCode={drafts.getDraft(activeProblem.id)?.code ?? activeStarter}
            starterCode={activeStarter}
            fontSize={settings.codeFontSize}
            onDraftChange={(code) => drafts.saveDraft(activeProblem.id, code)}
            onDraftReset={() => drafts.clearDraft(activeProblem.id)}
            onSubmitted={(submission) => submissions.recordSubmission(activeProblem.id, submission)}
            onSaveSolution={(code) => userSolutions.addSolution(activeProblem.id, savedSolutionLabel(), code, false)}
            nextProblem={nextAfterActive ? { id: nextAfterActive.id, title: nextAfterActive.title } : null}
            onOpenProblem={setActiveProblemId}
            onClose={closeProblem}
            closeLabel={closeLabel}
            reviewCount={review.reviewState[activeProblem.id]?.reviewCount ?? 0}
            lastReviewedAt={review.reviewState[activeProblem.id]?.lastReviewedAt ?? null}
            note={notes.getNote(activeProblem.id)}
            onNoteChange={(text) => notes.setNote(activeProblem.id, text)}
            onOpenTopic={onOpenTopic}
            userSolutions={userSolutions.getSolutions(activeProblem.id)}
            solutionAnnotations={solutionAnnotations}
            progressiveReveal={settings.progressiveReveal}
            onAddSolution={() => setSolutionEditorTarget({ problemId: activeProblem.id, editingId: null })}
            onEditSolution={(option) => setSolutionEditorTarget({ problemId: activeProblem.id, editingId: option.id })}
            onOpenAnnotationLine={setAnnotationEditorTarget}
          />
        </Suspense>
        </LazyLoadBoundary>
      )}

      {/* The same your-solution / line-annotation editors Swipe and Learn
          open - z-index 600, above the workspace overlay's 400. (The
          per-problem note is edited inline on the workspace's Notes tab.) */}
      <SolutionEditorHost
        target={solutionEditorTarget}
        problems={PROBLEMS_BY_ID}
        userSolutions={userSolutions}
        solutionAnnotations={solutionAnnotations}
        onClose={() => setSolutionEditorTarget(null)}
      />
      <AnnotationEditorHost
        target={annotationEditorTarget}
        solutionAnnotations={solutionAnnotations}
        onClose={() => setAnnotationEditorTarget(null)}
      />
    </div>
  )
}
