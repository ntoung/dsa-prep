import type { Tab } from '../types'

// Which problem the Solve workspace has open, plus the tab it was launched
// from when another tab (Swipe's "Open in Solve") opened it directly - so
// closing the workspace by any route (X button, Escape, or the back button
// via SolveView's own useOverlayHistory) lands back where the user came from
// instead of stranding them on the Solve picker. Same idea as App's Learn
// returnTab, kept separate so the two jumps can't clobber each other (Solve
// -> Learn -> back reopens a Solve problem that may itself have come from
// Swipe).
export interface SolveLaunch {
  problemId: string | null
  returnTab: Tab | null
}

export const NO_SOLVE_LAUNCH: SolveLaunch = { problemId: null, returnTab: null }

// Opening from inside Solve itself (the picker) has nowhere else to return to.
export function launchSolveFrom(fromTab: Tab, problemId: string): SolveLaunch {
  return { problemId, returnTab: fromTab === 'solve' ? null : fromTab }
}

// Swapping problems in place (the workspace's "Next problem") keeps the
// return target; closing hands it back once and clears it.
export function changeSolveProblem(
  launch: SolveLaunch,
  problemId: string | null,
): { launch: SolveLaunch; returnTo: Tab | null } {
  if (problemId !== null) return { launch: { ...launch, problemId }, returnTo: null }
  return { launch: NO_SOLVE_LAUNCH, returnTo: launch.returnTab }
}
