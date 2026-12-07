import { useCallback } from 'react'
import { type Migration } from '../lib/versionedStorage'
import { useVersionedState } from './useVersionedState'

const USER_SOLUTIONS_KEY = 'dsa-prep:user-solutions'
const USER_SOLUTIONS_VERSION = 2

export interface UserSolution {
  id: string
  label: string
  code: string
  // Explicitly pinned via the editor's "set as default" toggle - overrides
  // the stack ordering (most-recently-added shown first) in
  // solutionOptions.ts's getInitialSolutionId. At most one true per problem.
  default: boolean
}

type UserSolutionsState = Record<string, UserSolution[]>

// Doubles as the v1 -> v2 migration that added `default` (see
// versionedStorage.ts) - coerces it to a real boolean rather than trusting
// whatever shape old/corrupt data has.
function normalizeUserSolutions(data: unknown): UserSolutionsState {
  if (!data || typeof data !== 'object') return {}
  const result: UserSolutionsState = {}
  for (const [id, value] of Object.entries(data as Record<string, unknown>)) {
    if (!Array.isArray(value)) continue
    const solutions = value
      .filter(
        (s): s is UserSolution =>
          Boolean(s) && typeof s === 'object' && typeof s.id === 'string' && typeof s.label === 'string' && typeof s.code === 'string',
      )
      .map((s) => ({ id: s.id, label: s.label, code: s.code, default: s.default === true }))
    if (solutions.length > 0) result[id] = solutions
  }
  return result
}

const USER_SOLUTIONS_MIGRATIONS: Migration<UserSolutionsState>[] = [
  { version: 1, migrate: normalizeUserSolutions },
  { version: 2, migrate: normalizeUserSolutions },
]

// Personal solutions a user writes for a problem, alongside the authored
// solutionCode/alternateSolutions from problems.json - kept in its own store
// (like useNotes.ts) rather than merged into problems.json, since this is
// user data, not authored content.
export function useUserSolutions() {
  const [state, setState] = useVersionedState(USER_SOLUTIONS_KEY, USER_SOLUTIONS_VERSION, USER_SOLUTIONS_MIGRATIONS, () => ({}))

  const getSolutions = useCallback((problemId: string) => state[problemId] ?? [], [state])

  const addSolution = useCallback((problemId: string, label: string, code: string, isDefault: boolean) => {
    const solution: UserSolution = { id: crypto.randomUUID(), label, code, default: isDefault }
    setState((prev) => {
      const existing = prev[problemId] ?? []
      const siblings = isDefault ? existing.map((s) => ({ ...s, default: false })) : existing
      return { ...prev, [problemId]: [...siblings, solution] }
    })
    return solution.id
  }, [setState])

  const updateSolution = useCallback((problemId: string, id: string, label: string, code: string, isDefault: boolean) => {
    setState((prev) => {
      const existing = prev[problemId]
      if (!existing) return prev
      return {
        ...prev,
        [problemId]: existing.map((s) => (s.id === id ? { ...s, label, code, default: isDefault } : { ...s, default: isDefault ? false : s.default })),
      }
    })
  }, [setState])

  const removeSolution = useCallback((problemId: string, id: string) => {
    setState((prev) => {
      const existing = prev[problemId]
      if (!existing) return prev
      const next = existing.filter((s) => s.id !== id)
      if (next.length === existing.length) return prev
      if (next.length > 0) return { ...prev, [problemId]: next }
      return Object.fromEntries(Object.entries(prev).filter(([key]) => key !== problemId))
    })
  }, [setState])

  return { getSolutions, addSolution, updateSolution, removeSolution }
}
