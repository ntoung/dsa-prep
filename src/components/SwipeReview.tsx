import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { Ban, Check, CheckCheck, Code2, Flame, NotepadText, PartyPopper, RotateCcw, Search } from 'lucide-react'
import { ALL_PROBLEMS, PROBLEMS_BY_ID } from '../data/problems'
import { setProblemIdInUrl } from '../lib/problemQueryParam'
import { useSwipeShortcuts } from '../hooks/useSwipeShortcuts'
import { ProblemCard, type ProblemCardHandle } from './ProblemCard'
import { MCQCard } from './MCQCard'
import { PatternCard, type PatternCardHandle } from './PatternCard'
import { NotesPanelHost } from './NotesPanelHost'
import { SolutionEditorHost, type SolutionEditorTarget } from './SolutionEditorHost'
import { AnnotationEditorHost, type AnnotationEditorTarget } from './AnnotationEditorHost'
import { ProblemSearch } from './ProblemSearch'
import { ProblemLoading } from './ProblemLoading'
import { useProblemDetails } from '../hooks/useProblemDetails'
import { LESSONS } from '../data/lessons'
import type { useReviewState } from '../hooks/useReviewState'
import type { useSettings } from '../hooks/useSettings'
import type { useExcludedProblems } from '../hooks/useExcludedProblems'
import type { useNotes } from '../hooks/useNotes'
import type { useUserSolutions } from '../hooks/useUserSolutions'
import type { useSolutionAnnotations } from '../hooks/useSolutionAnnotations'
import type { useSubmissions } from '../hooks/useSubmissions'
import { usePracticeSession, type QueueItem } from '../hooks/usePracticeSession'

const LESSONS_BY_CATEGORY = new Map(LESSONS.map((lesson) => [lesson.category as string, lesson]))
const GOAL_TOAST_DURATION_MS = 3000
// How many cards later a "revisit" pattern card gets re-spliced back in -
// session-only, not persisted, since there's no Leitner record for a
// category to schedule a real due date against.
const PATTERN_REVISIT_DELAY = 5
// How many upcoming queue items get their write-up/solution chunk fetched -
// the 3 visible stacked cards plus a couple ahead, so a swipe never lands on
// a card that's still loading on a normal connection.
const DETAIL_PREFETCH_COUNT = 5

interface SwipeReviewProps {
  review: ReturnType<typeof useReviewState>
  settings: ReturnType<typeof useSettings>
  excluded: ReturnType<typeof useExcludedProblems>
  notes: ReturnType<typeof useNotes>
  userSolutions: ReturnType<typeof useUserSolutions>
  solutionAnnotations: ReturnType<typeof useSolutionAnnotations>
  // Read-only here: Solve's Accepted submits drive the "easy" suggestion.
  submissions: ReturnType<typeof useSubmissions>
  onOpenGlobalNote: () => void
  onOpenTopic: (category: string) => void
  // Switches to Solve with this problem's workspace open. Never grades the
  // card - Solve's Accepted submits feed back via the "Easy?" chip instead.
  onOpenInSolve: (problemId: string) => void
  session: ReturnType<typeof usePracticeSession>
}

export function SwipeReview({
  review,
  settings,
  excluded,
  notes,
  userSolutions,
  solutionAnnotations,
  submissions,
  onOpenGlobalNote,
  onOpenTopic,
  onOpenInSolve,
  session,
}: SwipeReviewProps) {
  const { queueItems, setQueueItems, index, setIndex, actionStack, setActionStack } = session
  const [topFlipped, setTopFlipped] = useState(settings.revealSolutionOnFlip)
  // Hides the Exclude/Revisit/Mark-reviewed row while the top card is
  // annotating, same reasoning as topFlipped above - see ProblemCard's
  // onAnnotateModeChange comment for why those buttons need their own signal
  // instead of just relying on the card's own gesture being disabled.
  const [topAnnotating, setTopAnnotating] = useState(false)
  const [showGoalToast, setShowGoalToast] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const prevTodayCount = useRef(review.todayCount)
  // Only ever attached to the current top card - lets the icon-button row
  // trigger the same directional exit a drag would (see ProblemCard's
  // fling()), instead of the ghost defaulting to sliding right regardless
  // of which button was pressed.
  const topCardRef = useRef<ProblemCardHandle>(null)
  // Separate ref for the same reason: only ever attached to the top card
  // when it's a pattern card, since PatternCard's fling() has a narrower
  // (left/right only) signature than ProblemCardHandle's.
  const topPatternCardRef = useRef<PatternCardHandle>(null)
  const [notesOpenFor, setNotesOpenFor] = useState<string | null>(null)
  const [solutionEditorTarget, setSolutionEditorTarget] = useState<SolutionEditorTarget | null>(null)
  const [annotationEditorTarget, setAnnotationEditorTarget] = useState<AnnotationEditorTarget | null>(null)

  const remaining = queueItems.slice(index, index + 3)
  const topId = remaining[0]?.id
  const topMode = remaining[0]?.mode
  const details = useProblemDetails(
    queueItems
      .slice(index, index + DETAIL_PREFETCH_COUNT)
      .filter((item) => item.mode !== 'pattern')
      .map((item) => item.id),
  )
  // The action row grades whatever card is on top, so it waits until that
  // card can actually be read.
  const isTopLoaded = topId !== undefined && details.problems.has(topId)
  // Solved cold in Solve since this card's last review -> suggest grading it
  // easy. Only a suggestion: the chip grades on tap, swiping still decides
  // otherwise. Never shown on MCQ/pattern cards.
  const suggestion =
    topMode === 'card' && topId ? submissions.getSuggestedEasyGrade(topId, review.reviewState[topId]?.lastReviewedAt ?? null) : null

  // Mirror the current top card into ?problem=<id> so a page refresh (or a
  // reload from a bookmarked/shared link) can restore it - see
  // getProblemIdFromUrl() above, read back only on first mount.
  useEffect(() => {
    setProblemIdInUrl(topId ?? null)
  }, [topId])

  // Jumping to a searched problem re-splices it to the current queue
  // position instead of replacing the queue outright, so the rest of the
  // session's order (and any already-passed cards) is left intact.
  const jumpToProblem = (id: string) => {
    setQueueItems((prev) => {
      const rest = prev.filter((item) => item.id !== id)
      const before = rest.slice(0, index)
      const after = rest.slice(index)
      return [...before, { id, mode: 'card' }, ...after]
    })
    setSearchOpen(false)
  }

  // The overlay hides while flipped so it never covers the explanation text;
  // reset it whenever a new card becomes the top of the stack, matching
  // whichever face that card starts on.
  useEffect(() => {
    setTopFlipped(settings.revealSolutionOnFlip)
    setTopAnnotating(false)
  }, [topId, settings.revealSolutionOnFlip])

  // Show the "goal reached" toast only at the moment the goal is crossed, not
  // every time this view mounts while already at or past the goal.
  useEffect(() => {
    const wasBelowGoal = prevTodayCount.current < settings.dailyGoal
    const isAtGoal = review.todayCount >= settings.dailyGoal
    if (wasBelowGoal && isAtGoal) {
      setShowGoalToast(true)
      const timeout = setTimeout(() => setShowGoalToast(false), GOAL_TOAST_DURATION_MS)
      prevTodayCount.current = review.todayCount
      return () => clearTimeout(timeout)
    }
    prevTodayCount.current = review.todayCount
  }, [review.todayCount, settings.dailyGoal])

  const handleReviewed = (id: string) => {
    topCardRef.current?.fling('left')
    review.markReviewed(id)
    setActionStack((prev) => [...prev, { kind: 'review', id }])
    setIndex((i) => i + 1)
  }

  const handleReviewedEasy = (id: string) => {
    topCardRef.current?.fling('left')
    review.markReviewedEasy(id)
    setActionStack((prev) => [...prev, { kind: 'review', id }])
    setIndex((i) => i + 1)
  }

  const handleRevisit = (id: string) => {
    // Also the target for swiping up - "review for later" is the same
    // outcome regardless of which direction triggered it.
    topCardRef.current?.fling('right')
    review.markRevisit(id)
    setActionStack((prev) => [...prev, { kind: 'review', id }])
    setIndex((i) => i + 1)
  }

  const handleExclude = (id: string) => {
    topCardRef.current?.fling('down')
    excluded.exclude(id)
    setActionStack((prev) => [...prev, { kind: 'exclude', id }])
    setIndex((i) => i + 1)
  }

  const handleUndo = () => {
    const action = actionStack[actionStack.length - 1]
    if (!action) return
    if (action.kind === 'exclude') {
      excluded.unexclude(action.id)
    } else if (action.kind === 'review') {
      review.undo()
    }
    // 'pattern' has nothing persisted to revert - rewinding the index below
    // is the whole undo. Popping just the stack's current top (rather than
    // clearing it) is what lets repeated undo calls walk back through
    // several consecutive actions in one session.
    setActionStack((prev) => prev.slice(0, -1))
    setIndex((i) => Math.max(0, i - 1))
  }

  const handlePatternDismiss = () => {
    topPatternCardRef.current?.fling('left')
    setActionStack((prev) => [...prev, { kind: 'pattern' }])
    setIndex((i) => i + 1)
  }

  const handlePatternRevisit = (category: string) => {
    topPatternCardRef.current?.fling('right')
    // Ephemeral re-splice, same idea as jumpToProblem's - not persisted,
    // since a category has no Leitner record to schedule a real due date
    // against. Clamped to the current queue length in case it's shorter
    // than the delay (e.g. near the end of a session).
    setQueueItems((prev) => {
      const insertAt = Math.min(prev.length, index + 1 + PATTERN_REVISIT_DELAY)
      const next = [...prev]
      next.splice(insertAt, 0, { id: category, mode: 'pattern' })
      return next
    })
    setActionStack((prev) => [...prev, { kind: 'pattern' }])
    setIndex((i) => i + 1)
  }

  useSwipeShortcuts({
    topId,
    // Grading shortcuts only apply once the card can be read (see isTopLoaded).
    topMode: topMode === 'card' && !isTopLoaded ? undefined : topMode,
    canUndo: actionStack.length > 0,
    annotating: topAnnotating,
    topCardRef,
    onReviewed: handleReviewed,
    onRevisit: handleRevisit,
    onExclude: handleExclude,
    onUndo: handleUndo,
    onOpenNotes: setNotesOpenFor,
  })

  const renderPatternCard = (id: string, stackIndex: number) => {
    const lesson = LESSONS_BY_CATEGORY.get(id)
    if (!lesson) return null
    const isTop = stackIndex === 0
    return (
      <PatternCard
        key={id}
        ref={isTop ? topPatternCardRef : undefined}
        lesson={lesson}
        isTop={isTop}
        stackDepth={stackIndex}
        onDismiss={handlePatternDismiss}
        onRevisit={() => handlePatternRevisit(id)}
        canUndo={isTop ? actionStack.length > 0 : false}
        onUndo={isTop ? handleUndo : undefined}
      />
    )
  }

  // Same stack offset as ProblemCard/MCQCard, so the stack doesn't jump when
  // the real card replaces this one.
  const renderLoadingCard = (id: string, stackIndex: number) => (
    <ProblemLoading
      key={`${id}:loading`}
      className="problem-loading-card"
      style={{
        zIndex: 100 - stackIndex,
        transform: `translateY(${stackIndex * 12}px) scale(${1 - stackIndex * 0.04})`,
        opacity: stackIndex > 2 ? 0 : 1,
      }}
      hasFailed={details.failedIds.has(id)}
    />
  )

  const renderMcqCard = (id: string, stackIndex: number) => {
    if (!PROBLEMS_BY_ID.has(id)) return null
    const problem = details.problems.get(id)
    if (!problem) return renderLoadingCard(id, stackIndex)
    const isTop = stackIndex === 0
    return (
      <MCQCard
        key={id}
        problem={problem}
        language={settings.codeLanguage}
        isTop={isTop}
        stackDepth={stackIndex}
        onCorrect={() => handleReviewed(id)}
        onIncorrect={() => handleRevisit(id)}
        canUndo={isTop ? actionStack.length > 0 : false}
        onUndo={isTop ? handleUndo : undefined}
      />
    )
  }

  const renderProblemCard = (id: string, stackIndex: number) => {
    if (!PROBLEMS_BY_ID.has(id)) return null
    const problem = details.problems.get(id)
    if (!problem) return renderLoadingCard(id, stackIndex)
    const isTop = stackIndex === 0
    return (
      <ProblemCard
        key={id}
        ref={isTop ? topCardRef : undefined}
        problem={problem}
        isTop={isTop}
        stackDepth={stackIndex}
        startFlipped={settings.revealSolutionOnFlip}
        progressiveReveal={settings.progressiveReveal}
        onReviewed={() => handleReviewed(id)}
        onReviewedEasy={() => handleReviewedEasy(id)}
        onRevisit={() => handleRevisit(id)}
        onExclude={() => handleExclude(id)}
        onFlipChange={isTop ? setTopFlipped : undefined}
        onAnnotateModeChange={isTop ? setTopAnnotating : undefined}
        canUndo={isTop ? actionStack.length > 0 : false}
        onUndo={isTop ? handleUndo : undefined}
        onOpenNotes={isTop ? () => setNotesOpenFor(id) : undefined}
        hasNote={notes.hasNote(id)}
        reviewCount={review.reviewState[id]?.reviewCount ?? 0}
        lastReviewedAt={review.reviewState[id]?.lastReviewedAt ?? null}
        onOpenTopic={onOpenTopic}
        language={settings.codeLanguage}
        userSolutions={userSolutions.getSolutions(id)}
        solutionAnnotations={solutionAnnotations}
        onOpenAnnotationLine={isTop ? setAnnotationEditorTarget : undefined}
        onAddSolution={isTop ? () => setSolutionEditorTarget({ problemId: id, editingId: null }) : undefined}
        onEditSolution={isTop ? (option) => setSolutionEditorTarget({ problemId: id, editingId: option.id }) : undefined}
      />
    )
  }

  const renderQueueItem = (item: QueueItem, stackIndex: number) => {
    if (item.mode === 'pattern') return renderPatternCard(item.id, stackIndex)
    if (item.mode === 'mcq') return renderMcqCard(item.id, stackIndex)
    return renderProblemCard(item.id, stackIndex)
  }

  return (
    <div className="swipe-view">
      <div className="swipe-header">
        {searchOpen ? (
          <ProblemSearch
            problems={ALL_PROBLEMS}
            onSelect={jumpToProblem}
            onClose={() => setSearchOpen(false)}
          />
        ) : (
          <>
            {suggestion && topId && (
              <button
                type="button"
                className="swipe-suggestion"
                aria-label="Solved in Solve without the solution - grade easy"
                title="You solved this in Solve without viewing the solution. Tap to grade it easy, or swipe as usual."
                onClick={() => handleReviewedEasy(topId)}
              >
                <CheckCheck size={14} strokeWidth={2.5} aria-hidden="true" />
                Easy?
              </button>
            )}
            {/* In the header, not on the card, so ProblemCard's drag surface
                stays untouched (see CLAUDE.md's gesture constraints). Problem
                cards only: an MCQ is a recall test that opening the code would
                spoil, and a pattern card has no single problem. */}
            {topMode === 'card' && topId && (
              <button
                type="button"
                className="icon-button icon-button-sm"
                aria-label="Open in Solve"
                title="Open in Solve"
                onClick={() => onOpenInSolve(topId)}
              >
                <Code2 size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="icon-button icon-button-sm"
              aria-label="Find a problem"
              title="Find a problem"
              onClick={() => setSearchOpen(true)}
            >
              <Search size={16} strokeWidth={2} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button icon-button-sm"
              aria-label="Open notepad"
              title="Notepad"
              onClick={onOpenGlobalNote}
            >
              <NotepadText size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      <AnimatePresence>
        {showGoalToast && (
          <motion.div
            className="goal-toast"
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.25 }}
          >
            <PartyPopper size={16} strokeWidth={2} aria-hidden="true" /> Daily goal reached
          </motion.div>
        )}
      </AnimatePresence>

      <div className="card-stack">
        {remaining.length === 0 ? (
          <div className="swipe-empty">
            <p className="swipe-empty-title">All caught up!</p>
            <p>No problems due for review right now.</p>
            <p className="swipe-empty-sub">
              {review.streak > 0 ? (
                <>
                  <Flame size={16} strokeWidth={2} aria-hidden="true" /> {review.streak} day streak
                </>
              ) : (
                'Come back tomorrow to keep your streak going.'
              )}
            </p>
          </div>
        ) : (
          <>
            <AnimatePresence>{remaining.map((item, i) => renderQueueItem(item, i))}</AnimatePresence>
            {!topFlipped && !topAnnotating && topMode === 'card' && isTopLoaded && (
              <div className="swipe-actions">
                <button
                  type="button"
                  className="icon-button icon-button-danger"
                  aria-label="Exclude from review rotation"
                  title="Exclude"
                  onClick={() => handleExclude(topId)}
                >
                  <Ban size={22} strokeWidth={2} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button icon-button-warning"
                  aria-label="Revisit later"
                  title="Revisit later"
                  onClick={() => handleRevisit(topId)}
                >
                  <RotateCcw size={24} strokeWidth={2} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button icon-button-positive"
                  aria-label="Mark reviewed"
                  title="Mark reviewed"
                  onClick={() => handleReviewed(topId)}
                >
                  <Check size={26} strokeWidth={2.5} aria-hidden="true" />
                </button>
              </div>
            )}
            {topMode === 'pattern' && (
              <div className="swipe-actions">
                <button
                  type="button"
                  className="icon-button icon-button-warning"
                  aria-label="Show this pattern again soon"
                  title="Show again soon"
                  onClick={() => handlePatternRevisit(topId)}
                >
                  <RotateCcw size={24} strokeWidth={2} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button icon-button-positive"
                  aria-label="Got it"
                  title="Got it"
                  onClick={handlePatternDismiss}
                >
                  <Check size={26} strokeWidth={2.5} aria-hidden="true" />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <NotesPanelHost
        problemId={notesOpenFor}
        problems={PROBLEMS_BY_ID}
        notes={notes}
        onClose={() => setNotesOpenFor(null)}
      />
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
