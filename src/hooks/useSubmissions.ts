import { useCallback } from 'react'
import { type Migration } from '../lib/versionedStorage'
import {
  appendSubmission,
  normalizeSubmissions,
  solveStatus,
  suggestedEasyGrade,
  type SolveStatus,
  type Submission,
} from '../lib/solveProgress'
import { useVersionedState } from './useVersionedState'

const SUBMISSIONS_KEY = 'dsa-prep:submissions'
const SUBMISSIONS_VERSION = 2

type SubmissionsState = Record<string, Submission[]>

// v1: first version - only runs for data written without an envelope
// (version 0), and validates rather than trusts it.
// v2: adds Submission.solutionViewed; older submissions become `true`
// (viewed), so pre-existing history never triggers a grade suggestion.
const SUBMISSIONS_MIGRATIONS: Migration<SubmissionsState>[] = [
  { version: 1, migrate: normalizeSubmissions },
  { version: 2, migrate: normalizeSubmissions },
]

// Recent Submit results per problem (Run doesn't count - it only checks the
// examples). Drives the picker's solved/attempted marks and the Swipe
// card's "easy" grade suggestion.
export function useSubmissions() {
  const [state, setState] = useVersionedState(SUBMISSIONS_KEY, SUBMISSIONS_VERSION, SUBMISSIONS_MIGRATIONS, () => ({}))

  const getStatus = useCallback((problemId: string): SolveStatus => solveStatus(state[problemId]), [state])

  const recordSubmission = useCallback(
    (problemId: string, submission: Submission) => {
      setState((prev) => ({ ...prev, [problemId]: appendSubmission(prev[problemId] ?? [], submission) }))
    },
    [setState],
  )

  const getSuggestedEasyGrade = useCallback(
    (problemId: string, lastReviewedAt: string | null): Submission | null => suggestedEasyGrade(state[problemId], lastReviewedAt),
    [state],
  )

  return { getStatus, recordSubmission, getSuggestedEasyGrade }
}
