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

function isSubmission(value: unknown): value is Submission {
  return (
    isRecord(value) &&
    typeof value.at === 'string' &&
    typeof value.passed === 'number' &&
    typeof value.total === 'number' &&
    typeof value.runMs === 'number'
  )
}

export function normalizeSubmissions(data: unknown): Record<string, Submission[]> {
  if (!isRecord(data)) return {}
  const result: Record<string, Submission[]> = {}
  for (const [problemId, value] of Object.entries(data)) {
    if (!Array.isArray(value)) continue
    const submissions = value.filter(isSubmission).slice(-MAX_SUBMISSIONS_PER_PROBLEM)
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
