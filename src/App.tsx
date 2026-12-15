import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { HelpCircle } from 'lucide-react'
import type { Tab } from './types'
import { useReviewState } from './hooks/useReviewState'
import { useSettings } from './hooks/useSettings'
import { useExcludedProblems } from './hooks/useExcludedProblems'
import { useNotes } from './hooks/useNotes'
import { useUserSolutions } from './hooks/useUserSolutions'
import { useSolutionAnnotations } from './hooks/useSolutionAnnotations'
import { usePracticeSession } from './hooks/usePracticeSession'
import { useGlobalNote } from './hooks/useGlobalNote'
import { useCodeDrafts } from './hooks/useCodeDrafts'
import { useSubmissions } from './hooks/useSubmissions'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { SHORTCUTS } from './lib/keyboardShortcuts'
import { getTabFromUrl, setTabInUrl } from './lib/tabRoute'
import { changeSolveProblem, launchSolveFrom, NO_SOLVE_LAUNCH, type SolveLaunch } from './lib/solveLaunch'
import { BottomNav } from './components/BottomNav'
import { SwipeReview } from './components/SwipeReview'
import { LearnView } from './components/LearnView'
import { SolveView } from './components/SolveView'
import { StatsView } from './components/StatsView'
import { SettingsView } from './components/SettingsView'
import { KeyboardShortcutsOverlay } from './components/KeyboardShortcutsOverlay'
import { GlobalNotepad } from './components/GlobalNotepad'
import './App.css'

function App() {
  const [tab, setTabState] = useState<Tab>(getTabFromUrl)
  const [pendingTopic, setPendingTopic] = useState<string | null>(null)
  // The tab a cross-tab topic jump (openTopic below) was launched from, so
  // closing that topic - by any means: X button, Escape, or the back button
  // via LearnView's own useOverlayHistory - lands back on the card/pill that
  // triggered it instead of stranding the user on a bare Learn tab.
  const [returnTab, setReturnTab] = useState<Tab | null>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  // The Solve tab's open problem - lives here (not in SolveView) so jumping
  // from a Solve pattern tag to Learn and back reopens the same problem.
  // Also remembers the tab that launched it (Swipe's "Open in Solve") so
  // closing the workspace returns there - see src/lib/solveLaunch.ts.
  const [solveLaunch, setSolveLaunch] = useState<SolveLaunch>(NO_SOLVE_LAUNCH)
  // Lives here, not inside SwipeReview, so the 'g' shortcut and the header
  // button both open the same panel regardless of tab - the note itself is
  // global (independent of any problem), so its open state shouldn't be
  // scoped to whichever tab happens to render the button that triggers it.
  const [globalNoteOpen, setGlobalNoteOpen] = useState(false)
  const review = useReviewState()
  const settings = useSettings()
  const excluded = useExcludedProblems()
  const notes = useNotes()
  const userSolutions = useUserSolutions()
  const solutionAnnotations = useSolutionAnnotations()
  const globalNote = useGlobalNote()
  const codeDrafts = useCodeDrafts()
  const submissions = useSubmissions()
  // Lives here (mounted for the app's whole lifetime) rather than inside
  // SwipeReview, so switching to Learn/Stats/Settings and back doesn't wipe
  // the deck's queue/index/undo-stack - see usePracticeSession's own comment.
  const session = usePracticeSession(review, settings, excluded)

  // The shortcuts that are always available, everywhere - Swipe's own
  // review-action shortcuts are scoped to SwipeReview itself since they only
  // make sense there.
  useKeyboardShortcuts([
    { def: SHORTCUTS.help, handler: () => setShortcutsOpen((open) => !open) },
    { def: SHORTCUTS.openGlobalNote, handler: () => setGlobalNoteOpen((open) => !open) },
  ])

  const shellStyle = { '--code-font-size': `${settings.codeFontSize}px` } as CSSProperties

  const setTab = (next: Tab) => {
    setTabState(next)
    setTabInUrl(next)
  }

  // Overlays pop their own history entries asynchronously (useOverlayHistory),
  // and the entry they land on can carry a different tab's path - e.g. a
  // Solve pattern tag jumps to Learn, and the Solve overlay's cleanup pop then
  // lands back on the old /solve entry while Learn is showing. Tab switches
  // never create history entries (replaceState), so after any history
  // navigation the URL should just name whichever tab is actually showing.
  useEffect(() => {
    const keepUrlOnActiveTab = () => {
      if (getTabFromUrl() !== tab) setTabInUrl(tab)
    }
    window.addEventListener('popstate', keepUrlOnActiveTab)
    return () => window.removeEventListener('popstate', keepUrlOnActiveTab)
  }, [tab])

  const openTopic = (category: string) => {
    setReturnTab(tab)
    setPendingTopic(category)
    setTab('learn')
  }

  const openInSolve = (problemId: string) => {
    setSolveLaunch(launchSolveFrom(tab, problemId))
    setTab('solve')
  }

  const changeSolveProblemId = (problemId: string | null) => {
    const { launch, returnTo } = changeSolveProblem(solveLaunch, problemId)
    setSolveLaunch(launch)
    if (returnTo) setTab(returnTo)
  }

  // Picking a tab by hand leaves the "Open in Solve" round trip, so a later
  // close of that problem shouldn't yank the user back to Swipe.
  const pickTab = (next: Tab) => {
    if (solveLaunch.returnTab) setSolveLaunch({ ...solveLaunch, returnTab: null })
    setTab(next)
  }

  // Passed to LearnView so its closeTopic - already the single place every
  // close route (X, Escape, back button) funnels through - can hand off back
  // to the tab openTopic was called from, but only for a topic that actually
  // got here via that jump (LearnView tracks that distinction itself).
  const exitJumpedTopic = () => {
    if (!returnTab) return
    setTab(returnTab)
    setReturnTab(null)
  }

  return (
    <div className="app-shell" style={shellStyle}>
      <div className="app-view">
        {tab === 'swipe' && (
          <SwipeReview
            review={review}
            settings={settings}
            excluded={excluded}
            notes={notes}
            userSolutions={userSolutions}
            solutionAnnotations={solutionAnnotations}
            submissions={submissions}
            onOpenGlobalNote={() => setGlobalNoteOpen(true)}
            onOpenTopic={openTopic}
            onOpenInSolve={openInSolve}
            session={session}
          />
        )}
        {tab === 'learn' && (
          <LearnView
            review={review}
            excluded={excluded}
            notes={notes}
            userSolutions={userSolutions}
            solutionAnnotations={solutionAnnotations}
            settings={settings}
            initialCategory={pendingTopic}
            onInitialCategoryConsumed={() => setPendingTopic(null)}
            onExitJumpedTopic={exitJumpedTopic}
          />
        )}
        {tab === 'solve' && (
          <SolveView
            settings={settings}
            drafts={codeDrafts}
            submissions={submissions}
            userSolutions={userSolutions}
            review={review}
            notes={notes}
            solutionAnnotations={solutionAnnotations}
            activeProblemId={solveLaunch.problemId}
            onActiveProblemChange={changeSolveProblemId}
            closeLabel={solveLaunch.returnTab === 'swipe' ? 'Back to Swipe' : undefined}
            onOpenTopic={openTopic}
          />
        )}
        {tab === 'stats' && (
          <StatsView review={review} settings={settings} excluded={excluded} onOpenTopic={openTopic} />
        )}
        {tab === 'settings' && <SettingsView settings={settings} />}

        <button
          type="button"
          className="icon-button shortcuts-help-button"
          aria-label="Show keyboard shortcuts"
          title="Keyboard shortcuts"
          onClick={() => setShortcutsOpen(true)}
        >
          <HelpCircle size={20} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
      <BottomNav active={tab} onChange={pickTab} />

      {shortcutsOpen && <KeyboardShortcutsOverlay onClose={() => setShortcutsOpen(false)} />}
      {globalNoteOpen && (
        <GlobalNotepad
          value={globalNote.value}
          onChange={globalNote.setValue}
          onClose={() => setGlobalNoteOpen(false)}
        />
      )}
    </div>
  )
}

export default App
