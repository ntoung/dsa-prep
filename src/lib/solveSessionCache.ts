// Transient, in-memory per-problem state for the Solve workspace: the last
// run report and which tabs were showing. It survives the workspace
// unmounting (e.g. a pattern-tag jump to Learn and back) but deliberately
// not a page reload - unlike the code draft (useCodeDrafts), a run result is
// cheap to reproduce and not worth persisting to localStorage.
import type { RunReport } from './runner/runReport'

export type SolveLeftTab = 'description' | 'solution' | 'notes'
export type SolveNarrowPane = SolveLeftTab | 'code' | 'result'

export interface SolveSession {
  report: RunReport | null
  // The accepted code last saved as a personal solution, so the Save button
  // doesn't offer to save the same report twice after a round trip.
  savedCode: string | null
  leftTab: SolveLeftTab
  narrowPane: SolveNarrowPane
}

const sessions = new Map<string, SolveSession>()

export function getSolveSession(problemId: string): SolveSession | undefined {
  return sessions.get(problemId)
}

export function saveSolveSession(problemId: string, session: SolveSession): void {
  sessions.set(problemId, session)
}

export function clearSolveSession(problemId: string): void {
  sessions.delete(problemId)
}
