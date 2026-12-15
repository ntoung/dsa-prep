// LeetCode-style solve screen for one problem: Description/Solution tabs on
// the left, editor top-right, results bottom-right; on narrow screens all
// four become top-level tabs. Loaded lazily by SolveView (default export) so
// CodeMirror only downloads once someone actually opens a problem.
import type { EditorView } from '@codemirror/view'
import { ArrowRight, CheckCheck, CircleAlert, CircleCheck, LoaderCircle, Play, RefreshCw, RotateCcw, X } from 'lucide-react'
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useRunnerStatus } from '../hooks/useRunnerStatus'
import type { useSolutionAnnotations } from '../hooks/useSolutionAnnotations'
import { useTestSuite } from '../hooks/useTestSuite'
import type { UserSolution } from '../hooks/useUserSolutions'
import { getPythonRunner, type RunnerStatus, type RunOutcome, type TestCase } from '../lib/runner/pythonRunner'
import { isAcceptedReport, type RunKind, type RunReport } from '../lib/runner/runReport'
import { suiteSpec } from '../lib/runner/testSuites'
import type { Submission } from '../lib/solveProgress'
import {
  clearSolveSession,
  getSolveSession,
  saveSolveSession,
  type SolveLeftTab,
  type SolveNarrowPane,
} from '../lib/solveSessionCache'
import type { SolutionOption } from '../lib/solutionOptions'
import type { Problem } from '../types'
import type { AnnotationEditorTarget } from './AnnotationEditorHost'
import { CodeEditor } from './CodeEditor'
import { CodeSymbolRow } from './CodeSymbolRow'
import { RunResults } from './RunResults'
import { SolveDescription } from './SolveDescription'
import { SolveNotes } from './SolveNotes'
import { SolveSolution } from './SolveSolution'
import { TabList } from './TabList'

const TIME_LIMIT_MS = 5000
const DRAFT_SAVE_DELAY_MS = 500

// The left pane's tabs (side by side with the editor on wide screens).
type LeftTab = SolveLeftTab

// Problems whose solution was opened in the workspace during this page
// session. Module-level (not component state) so closing and reopening the
// workspace - or a Learn round trip - can't forget it; it's what keeps an
// Accepted submit after peeking from suggesting an "easy" Swipe grade.
// Deliberately conservative: once seen, every later submit counts as viewed.
const solutionViewedIds = new Set<string>()
const LEFT_TABS: { id: LeftTab; label: string }[] = [
  { id: 'description', label: 'Description' },
  { id: 'solution', label: 'Solution' },
  { id: 'notes', label: 'Notes' },
]

// Narrow screens show one pane at a time: any left-pane tab, the editor, or
// the results.
type NarrowPane = SolveNarrowPane
const NARROW_PANES: { id: NarrowPane; label: string }[] = [...LEFT_TABS, { id: 'code', label: 'Code' }, { id: 'result', label: 'Result' }]

function isLeftTab(pane: NarrowPane): pane is LeftTab {
  return LEFT_TABS.some((tab) => tab.id === pane)
}

// Must match the max-width breakpoint in App.css that swaps the split layout
// for top-level tabs - it decides which tab strip labels the panels.
const NARROW_QUERY = '(max-width: 767px)'

// Tab/panel ids for the ARIA tab pattern. Static: only one workspace is ever
// open at a time.
const LEFT_PANEL_ID = 'solve-left-panel'
const leftTabId = (tab: LeftTab) => `solve-left-tab-${tab}`
const narrowTabId = (pane: NarrowPane) => `solve-tab-${pane}`
// Every left-pane tab on the top-level strip shows the same left-pane panel.
const narrowPanelId = (pane: NarrowPane) => (isLeftTab(pane) ? LEFT_PANEL_ID : `solve-panel-${pane}`)

interface SolveWorkspaceProps {
  problem: Problem
  initialCode: string
  starterCode: string
  fontSize: number
  onDraftChange: (code: string) => void
  onDraftReset: () => void
  onSubmitted: (submission: Submission) => void
  onSaveSolution: (code: string) => void
  // The next unsolved problem (see nextUnsolvedProblemId); null once the
  // whole list is solved. Offered in the top bar after an Accepted submit.
  nextProblem: { id: string; title: string } | null
  onOpenProblem: (problemId: string) => void
  onClose: () => void
  // Names where closing goes: the picker, or the tab that launched it.
  closeLabel: string
  // The card's per-problem features, shown in the Description/Solution tabs.
  reviewCount: number
  lastReviewedAt: string | null
  // The per-problem note (useNotes) - edited on the Notes tab.
  note: string
  onNoteChange: (text: string) => void
  onOpenTopic: (category: string) => void
  userSolutions: UserSolution[]
  solutionAnnotations: ReturnType<typeof useSolutionAnnotations>
  progressiveReveal: boolean
  onAddSolution: () => void
  onEditSolution: (option: SolutionOption) => void
  onOpenAnnotationLine: (target: AnnotationEditorTarget) => void
}

function passedCount(outcome: RunOutcome): number {
  return outcome.kind === 'results' ? outcome.results.filter((r) => r.status === 'pass').length : 0
}

function errorLineOf(outcome: RunOutcome | undefined): number | null {
  if (!outcome) return null
  if (outcome.kind === 'setupError') return outcome.errorLine
  if (outcome.kind === 'script') return outcome.result.errorLine
  if (outcome.kind === 'results') return outcome.results.find((r) => r.errorLine !== null)?.errorLine ?? null
  return null
}

export default function SolveWorkspace({
  problem,
  initialCode,
  starterCode,
  fontSize,
  onDraftChange,
  onDraftReset,
  onSubmitted,
  onSaveSolution,
  nextProblem,
  onOpenProblem,
  onClose,
  closeLabel,
  reviewCount,
  lastReviewedAt,
  note,
  onNoteChange,
  onOpenTopic,
  userSolutions,
  solutionAnnotations,
  progressiveReveal,
  onAddSolution,
  onEditSolution,
  onOpenAnnotationLine,
}: SolveWorkspaceProps) {
  const status = useRunnerStatus()
  const suiteState = useTestSuite(problem.id)
  const suite = suiteState.state === 'loaded' ? suiteState.suite : null
  const [seed, setSeed] = useState(initialCode)
  const [editorKey, setEditorKey] = useState(0)
  // Restored from the in-memory session cache, so a pattern-tag jump to Learn
  // (which unmounts this workspace) comes back to the same results and tabs.
  const [cachedSession] = useState(() => getSolveSession(problem.id))
  const [report, setReport] = useState<RunReport | null>(cachedSession?.report ?? null)
  const [isRunning, setIsRunning] = useState(false)
  const [savedCode, setSavedCode] = useState<string | null>(cachedSession?.savedCode ?? null)
  const [leftTab, setLeftTab] = useState<LeftTab>(cachedSession?.leftTab ?? 'description')
  const [narrowPane, setNarrowPane] = useState<NarrowPane>(cachedSession?.narrowPane ?? 'code')
  useEffect(() => {
    saveSolveSession(problem.id, { report, savedCode, leftTab, narrowPane })
  }, [problem.id, report, savedCode, leftTab, narrowPane])
  const selectNarrowPane = (next: NarrowPane) => {
    setNarrowPane(next)
    // Picking a left-pane tab on a phone also decides which one is showing
    // if the window is later widened (and vice versa below).
    if (isLeftTab(next)) setLeftTab(next)
  }
  const selectLeftTab = (next: LeftTab) => {
    setLeftTab(next)
    if (isLeftTab(narrowPane)) setNarrowPane(next)
  }
  useEffect(() => {
    if (leftTab === 'solution' || narrowPane === 'solution') solutionViewedIds.add(problem.id)
  }, [leftTab, narrowPane, problem.id])
  // The editor and results panes are tab panels only on narrow screens; on
  // wide ones they sit side by side with no tab strip controlling them.
  const isNarrow = useMediaQuery(NARROW_QUERY)
  const narrowPanelProps = (pane: 'code' | 'result') => ({
    id: narrowPanelId(pane),
    ...(isNarrow && { role: 'tabpanel', 'aria-labelledby': narrowTabId(pane) }),
  })
  const viewRef = useRef<EditorView | null>(null)
  const codeRef = useRef(initialCode)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onDraftChangeRef = useRef(onDraftChange)
  // Synchronous guard against a second Run/Submit (e.g. a fast double
  // Ctrl+Enter) starting before the isRunning re-render disables the buttons.
  const inFlightRef = useRef(false)

  useEffect(() => {
    onDraftChangeRef.current = onDraftChange
  }, [onDraftChange])

  // Saves any pending debounced edit immediately. Runs when the workspace
  // closes, and when the page is hidden or unloaded (tab switch, refresh,
  // mobile app-kill) - so the last half-second of typing is never lost.
  useEffect(() => {
    const flushPendingDraft = () => {
      if (saveTimerRef.current === null) return
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
      onDraftChangeRef.current(codeRef.current)
    }
    const flushIfHidden = () => {
      if (document.visibilityState === 'hidden') flushPendingDraft()
    }
    window.addEventListener('pagehide', flushPendingDraft)
    document.addEventListener('visibilitychange', flushIfHidden)
    return () => {
      window.removeEventListener('pagehide', flushPendingDraft)
      document.removeEventListener('visibilitychange', flushIfHidden)
      flushPendingDraft()
    }
  }, [])

  // A run still going when the workspace closes is abandoned, so it can't
  // occupy the shared runner when the next problem is opened.
  // isMountedRef also covers a run that was still waiting for the runner
  // (e.g. a respawn after a crash) when the workspace closed: cancel() can't
  // see it yet, so its result must not be reported or recorded afterwards.
  const isMountedRef = useRef(true)
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      if (inFlightRef.current) getPythonRunner().cancel()
    }
  }, [])

  // Focus the heading (not the editor - that would pop the on-screen keyboard
  // on phones) so keyboard and screen-reader users start inside the dialog.
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    titleRef.current?.focus()
  }, [])

  // Escape closes the workspace, except inside CodeMirror, which uses Escape
  // itself (closing autocomplete, leaving its Tab-indent mode).
  const handleDialogKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    if ((event.target as HTMLElement).closest('.cm-editor')) return
    event.preventDefault()
    onClose()
  }

  const handleReady = useCallback((view: EditorView | null) => {
    viewRef.current = view
  }, [])

  const handleChange = useCallback((code: string) => {
    codeRef.current = code
    if (saveTimerRef.current !== null) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null
      onDraftChangeRef.current(code)
    }, DRAFT_SAVE_DELAY_MS)
  }, [])

  const isReady = status.state === 'ready'
  const hasTests = Boolean(suite)
  const canRun = isReady && !isRunning && suiteState.state === 'loaded'

  const execute = async (kind: RunKind) => {
    if (!canRun || inFlightRef.current) return
    if (kind === 'submit' && !suite) return
    inFlightRef.current = true
    const runner = getPythonRunner()
    // Snapshot the code being graded - the user may keep typing while it runs.
    const code = codeRef.current
    const tests: TestCase[] = !suite ? [] : kind === 'run' ? suite.examples : [...suite.examples, ...suite.tests]
    setIsRunning(true)
    setNarrowPane('result')
    const startedAt = new Date().toISOString()
    try {
      const outcome = !suite
        ? await runner.run({ kind: 'script', code }, TIME_LIMIT_MS)
        : await runner.run({ kind: 'tests', code, spec: suiteSpec(suite), tests }, TIME_LIMIT_MS)
      if (!isMountedRef.current) return
      setReport({ kind: suite ? kind : 'script', code, tests, outcome })
      if (suite && kind === 'submit' && outcome.kind !== 'loadError') {
        const runMs = outcome.kind === 'results' ? outcome.runMs : 0
        onSubmitted({
          at: startedAt,
          passed: passedCount(outcome),
          total: tests.length,
          runMs,
          solutionViewed: solutionViewedIds.has(problem.id),
        })
      }
    } finally {
      inFlightRef.current = false
      setIsRunning(false)
    }
  }

  const executeRef = useRef(execute)
  useEffect(() => {
    executeRef.current = execute
  })
  const runFromKeyboard = useCallback(() => executeRef.current('run'), [])
  const submitFromKeyboard = useCallback(() => executeRef.current('submit'), [])

  const resetToStarter = () => {
    if (!window.confirm('Reset to the starter code? Your current code for this problem will be lost.')) return
    if (saveTimerRef.current !== null) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = null
    codeRef.current = starterCode
    onDraftReset()
    setSeed(starterCode)
    setEditorKey((key) => key + 1)
    // Drops the cached results too (the save effect then re-records just the
    // current tabs, with no report).
    clearSolveSession(problem.id)
    setReport(null)
    setSavedCode(null)
  }

  // Saves the code that was actually accepted (report.code), not whatever the
  // editor holds now - the user may have kept editing after the submit.
  const saveSolution = () => {
    if (!report || !isAcceptedReport(report)) return
    onSaveSolution(report.code)
    setSavedCode(report.code)
  }

  return (
    <div className="solve-overlay" role="dialog" aria-modal="true" aria-labelledby="solve-title" onKeyDown={handleDialogKeyDown}>
      <header className="solve-topbar">
        <button type="button" className="icon-button icon-button-sm" aria-label={closeLabel} title={closeLabel} onClick={onClose}>
          <X size={18} strokeWidth={2} aria-hidden="true" />
        </button>
        <h1 id="solve-title" className="solve-title" ref={titleRef} tabIndex={-1}>
          {problem.title}
        </h1>
        <RuntimeBadge status={status} />
        <div className="solve-actions">
          {nextProblem && isAcceptedReport(report) && (
            <button
              type="button"
              className="icon-button icon-button-sm solve-next-problem"
              aria-label={`Next problem: ${nextProblem.title}`}
              title={`Next problem: ${nextProblem.title}`}
              onClick={() => onOpenProblem(nextProblem.id)}
            >
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          )}
          <button type="button" className="icon-button icon-button-sm" aria-label="Reset to starter code" title="Reset to starter code" onClick={resetToStarter}>
            <RotateCcw size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button icon-button-sm"
            aria-label={hasTests ? 'Run examples' : 'Run code'}
            title={hasTests ? "Run examples (Ctrl+')" : "Run code (Ctrl+')"}
            disabled={!canRun}
            onClick={() => execute('run')}
          >
            <Play size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button icon-button-sm solve-submit"
            aria-label="Submit all tests"
            title={hasTests ? 'Submit all tests (Ctrl+Enter)' : 'No tests for this problem yet'}
            disabled={!canRun || !hasTests}
            onClick={() => execute('submit')}
          >
            <CheckCheck size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      <TabList
        className="solve-tabs"
        label="Solve sections"
        tabs={NARROW_PANES}
        selectedId={narrowPane}
        onSelect={selectNarrowPane}
        tabId={narrowTabId}
        panelId={narrowPanelId}
      />

      <main className="solve-split">
        <section className={`solve-pane solve-left${isLeftTab(narrowPane) ? ' is-active' : ''}`}>
          <TabList
            className="solve-left-tabs"
            label="Problem sections"
            tabs={LEFT_TABS}
            selectedId={leftTab}
            onSelect={selectLeftTab}
            tabId={leftTabId}
            panelId={() => LEFT_PANEL_ID}
          />
          {/* Labelled by whichever tab strip is showing: the top-level one
              on narrow screens, the left pane's own one otherwise. */}
          <div
            className="solve-left-body"
            id={LEFT_PANEL_ID}
            role="tabpanel"
            aria-labelledby={isNarrow ? narrowTabId(leftTab) : leftTabId(leftTab)}
          >
            {leftTab === 'description' && (
              <SolveDescription
                problem={problem}
                suiteState={suiteState}
                reviewCount={reviewCount}
                lastReviewedAt={lastReviewedAt}
                hasNote={note !== ''}
                onOpenNotes={() => selectLeftTab('notes')}
                onOpenTopic={onOpenTopic}
              />
            )}
            {leftTab === 'notes' && <SolveNotes problemTitle={problem.title} value={note} onChange={onNoteChange} />}
            {leftTab === 'solution' && (
              <SolveSolution
                problem={problem}
                userSolutions={userSolutions}
                solutionAnnotations={solutionAnnotations}
                progressiveReveal={progressiveReveal}
                onAddSolution={onAddSolution}
                onEditSolution={onEditSolution}
                onOpenAnnotationLine={onOpenAnnotationLine}
              />
            )}
          </div>
        </section>
        <section className={`solve-pane solve-code${narrowPane === 'code' ? ' is-active' : ''}`} {...narrowPanelProps('code')}>
          <CodeEditor
            key={editorKey}
            initialValue={seed}
            fontSize={fontSize}
            errorLine={errorLineOf(report?.outcome)}
            onChange={handleChange}
            onReady={handleReady}
            onRun={runFromKeyboard}
            onSubmit={submitFromKeyboard}
          />
          <CodeSymbolRow viewRef={viewRef} />
        </section>
        <section className={`solve-pane solve-result${narrowPane === 'result' ? ' is-active' : ''}`} {...narrowPanelProps('result')}>
          <RunResults
            report={report}
            isRunning={isRunning}
            isSaved={report !== null && savedCode === report.code}
            onSaveSolution={saveSolution}
          />
        </section>
      </main>
    </div>
  )
}

// On narrow screens the label collapses to just the icon (full text stays in
// title and is announced to screen readers) so the top bar never overflows.
function RuntimeBadge({ status }: { status: RunnerStatus }) {
  const label =
    status.state === 'loading'
      ? 'Loading Python'
      : status.state === 'failed'
        ? `Python failed: ${status.message}`
        : `Python ready (${(status.loadMs / 1000).toFixed(1)}s)`
  const Icon = status.state === 'loading' ? LoaderCircle : status.state === 'failed' ? CircleAlert : CircleCheck
  return (
    <span className={`runtime-badge is-${status.state}`} title={label} role="status" aria-label={label}>
      <Icon size={14} className={status.state === 'loading' ? 'runtime-badge-spin' : undefined} aria-hidden="true" />
      <span className="runtime-badge-label">{label}</span>
      {status.state === 'failed' && (
        <button
          type="button"
          className="icon-button icon-button-sm"
          aria-label="Retry loading Python"
          title="Retry loading Python"
          onClick={() => getPythonRunner().retry()}
        >
          <RefreshCw size={14} aria-hidden="true" />
        </button>
      )}
    </span>
  )
}
