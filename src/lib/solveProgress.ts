// Pure logic behind the Solve tab's two persisted entities (useCodeDrafts,
// useSubmissions): shape validation for data read back from localStorage,
// bounded submission history, and the solved/attempted status shown in the
// problem picker.

export interface CodeDraft {
  code: string
  // ISO timestamp of the last edit.
  updatedAt: string
}

export interface Submission {
  // ISO timestamp of when the submission ran.
  at: string
  passed: number
  total: number
  runMs: number
  // Whether the solution had been opened in the Solve workspace (this page
  // session) before this submit - an Accepted submit without it is what
  // makes Swipe suggest an "easy" grade (see suggestedEasyGrade).
  solutionViewed: boolean
}

export type SolveStatus = 'solved' | 'attempted' | 'untouched'

// Only the most recent few - this is "how did my last attempts go", not an
// audit log, and localStorage is shared with every other entity.
export const MAX_SUBMISSIONS_PER_PROBLEM = 5

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function normalizeDrafts(data: unknown): Record<string, CodeDraft> {
  if (!isRecord(data)) return {}
  const result: Record<string, CodeDraft> = {}
  for (const [problemId, value] of Object.entries(data)) {
    if (isRecord(value) && typeof value.code === 'string' && typeof value.updatedAt === 'string') {
      result[problemId] = { code: value.code, updatedAt: value.updatedAt }
    }
  }
  return result
}

function toSubmission(value: unknown): Submission | null {
  const isValid =
    isRecord(value) &&
    typeof value.at === 'string' &&
    typeof value.passed === 'number' &&
    typeof value.total === 'number' &&
    typeof value.runMs === 'number'
  if (!isValid) return null
  return {
    at: value.at as string,
    passed: value.passed as number,
    total: value.total as number,
    runMs: value.runMs as number,
    // Submissions saved before this field existed (v1) are treated as
    // "viewed", so old data never fabricates a grade suggestion.
    solutionViewed: typeof value.solutionViewed === 'boolean' ? value.solutionViewed : true,
  }
}

export function normalizeSubmissions(data: unknown): Record<string, Submission[]> {
  if (!isRecord(data)) return {}
  const result: Record<string, Submission[]> = {}
  for (const [problemId, value] of Object.entries(data)) {
    if (!Array.isArray(value)) continue
    const submissions = value
      .map(toSubmission)
      .filter((submission): submission is Submission => submission !== null)
      .slice(-MAX_SUBMISSIONS_PER_PROBLEM)
    if (submissions.length > 0) result[problemId] = submissions
  }
  return result
}

export function appendSubmission(history: readonly Submission[], submission: Submission): Submission[] {
  return [...history, submission].slice(-MAX_SUBMISSIONS_PER_PROBLEM)
}

export function isAccepted(submission: Submission): boolean {
  return submission.total > 0 && submission.passed === submission.total
}

// The problem the picker's "Next unsolved" button and the workspace's
// post-Accepted "Next problem" button both go to: the first unsolved problem
// after `currentId` in list order (wrapping around), preferring ones that
// have a test suite so the next problem can actually be graded. Null when
// everything in the list is solved.
export function nextUnsolvedProblemId(
  problemIds: readonly string[],
  currentId: string | null,
  isTested: (id: string) => boolean,
  statusOf: (id: string) => SolveStatus,
): string | null {
  const start = currentId === null ? 0 : problemIds.indexOf(currentId) + 1
  const ordered = [...problemIds.slice(start), ...problemIds.slice(0, start)].filter((id) => id !== currentId)
  const unsolved = ordered.filter((id) => statusOf(id) !== 'solved')
  return unsolved.find(isTested) ?? unsolved[0] ?? null
}

// Solved is sticky: once any kept submission passed everything, a later
// failed experiment doesn't demote the problem back to "attempted".
export function solveStatus(history: readonly Submission[] | undefined): SolveStatus {
  if (!history || history.length === 0) return 'untouched'
  return history.some(isAccepted) ? 'solved' : 'attempted'
}

// Phase 4 of the code-editor plan: solving a problem cold in Solve suggests
// grading its Swipe card "easy" - a suggestion only; the user still confirms
// by swiping (or tapping). Decided by the newest Accepted submit since the
// card was last reviewed: it counts only if the solution wasn't viewed
// first. Returns that submission, or null for no suggestion.
export function suggestedEasyGrade(history: readonly Submission[] | undefined, lastReviewedAt: string | null): Submission | null {
  const sinceReview = (history ?? []).filter((submission) => lastReviewedAt === null || submission.at > lastReviewedAt)
  const newestAccepted = sinceReview.filter(isAccepted).at(-1)
  return newestAccepted && !newestAccepted.solutionViewed ? newestAccepted : null
}
