import { useCallback } from 'react'
import { type Migration } from '../lib/versionedStorage'
import { appendSubmission, normalizeSubmissions, solveStatus, type SolveStatus, type Submission } from '../lib/solveProgress'
import { useVersionedState } from './useVersionedState'

const SUBMISSIONS_KEY = 'dsa-prep:submissions'
const SUBMISSIONS_VERSION = 1

type SubmissionsState = Record<string, Submission[]>

// v1 is the first version - this migration only runs for data written
// without an envelope (version 0), and validates rather than trusts it.
const SUBMISSIONS_MIGRATIONS: Migration<SubmissionsState>[] = [{ version: 1, migrate: normalizeSubmissions }]

// Recent Submit results per problem (Run doesn't count - it only checks the
// examples). Drives the picker's solved/attempted marks today and, later,
// the Swipe grade suggestion from the code-editor plan.
export function useSubmissions() {
  const [state, setState] = useVersionedState(SUBMISSIONS_KEY, SUBMISSIONS_VERSION, SUBMISSIONS_MIGRATIONS, () => ({}))

  const getStatus = useCallback((problemId: string): SolveStatus => solveStatus(state[problemId]), [state])

  const recordSubmission = useCallback(
    (problemId: string, submission: Submission) => {
      setState((prev) => ({ ...prev, [problemId]: appendSubmission(prev[problemId] ?? [], submission) }))
    },
    [setState],
  )

  return { getStatus, recordSubmission }
}
