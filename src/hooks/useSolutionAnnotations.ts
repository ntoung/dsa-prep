import { useCallback } from 'react'
import { type Migration } from '../lib/versionedStorage'
import { useVersionedState } from './useVersionedState'

const SOLUTION_ANNOTATIONS_KEY = 'dsa-prep:solution-annotations'
const SOLUTION_ANNOTATIONS_VERSION = 1

// lineIndex (0-based, within that solution variant's code) -> note text.
export type LineAnnotations = Record<number, string>

type SolutionAnnotationsState = Record<string, Record<string, LineAnnotations>>

function normalizeSolutionAnnotations(data: unknown): SolutionAnnotationsState {
  if (!data || typeof data !== 'object') return {}
  const result: SolutionAnnotationsState = {}
  for (const [problemId, problemValue] of Object.entries(data as Record<string, unknown>)) {
    if (!problemValue || typeof problemValue !== 'object') continue
    const solutions: Record<string, LineAnnotations> = {}
    for (const [solutionKey, solutionValue] of Object.entries(problemValue as Record<string, unknown>)) {
      if (!solutionValue || typeof solutionValue !== 'object') continue
      const lines: LineAnnotations = {}
      for (const [lineKey, text] of Object.entries(solutionValue as Record<string, unknown>)) {
        const lineIndex = Number(lineKey)
        if (!Number.isInteger(lineIndex) || typeof text !== 'string' || text === '') continue
        lines[lineIndex] = text
      }
      if (Object.keys(lines).length > 0) solutions[solutionKey] = lines
    }
    if (Object.keys(solutions).length > 0) result[problemId] = solutions
  }
  return result
}

const SOLUTION_ANNOTATIONS_MIGRATIONS: Migration<SolutionAnnotationsState>[] = [
  { version: 1, migrate: normalizeSolutionAnnotations },
]

// Per-line notes on solution code, scoped by problem + solution variant (see
// solutionOptions.ts's getAnnotationSolutionKey) so switching between the
// primary/alternate/user solutions - or between languages, for the primary -
// never shows a note next to the wrong code. Kept in its own store (like
// useNotes.ts and useUserSolutions.ts) rather than merged into either, since
// this is a third, independent kind of user data.
export function useSolutionAnnotations() {
  const [state, setState] = useVersionedState(
    SOLUTION_ANNOTATIONS_KEY,
    SOLUTION_ANNOTATIONS_VERSION,
    SOLUTION_ANNOTATIONS_MIGRATIONS,
    () => ({}),
  )

  const getAnnotations = useCallback(
    (problemId: string, solutionKey: string): LineAnnotations => state[problemId]?.[solutionKey] ?? {},
    [state],
  )

  const setAnnotation = useCallback((problemId: string, solutionKey: string, lineIndex: number, text: string) => {
    setState((prev) => {
      const problemEntry = prev[problemId] ?? {}
      const solutionEntry = problemEntry[solutionKey] ?? {}
      const nextSolutionEntry = { ...solutionEntry }
      if (text === '') {
        if (!(lineIndex in nextSolutionEntry)) return prev
        delete nextSolutionEntry[lineIndex]
      } else {
        if (nextSolutionEntry[lineIndex] === text) return prev
        nextSolutionEntry[lineIndex] = text
      }

      const nextProblemEntry = { ...problemEntry }
      if (Object.keys(nextSolutionEntry).length === 0) {
        delete nextProblemEntry[solutionKey]
      } else {
        nextProblemEntry[solutionKey] = nextSolutionEntry
      }

      if (Object.keys(nextProblemEntry).length === 0) {
        const next = { ...prev }
        delete next[problemId]
        return next
      }
      return { ...prev, [problemId]: nextProblemEntry }
    })
  }, [setState])

  const removeAnnotation = useCallback(
    (problemId: string, solutionKey: string, lineIndex: number) => setAnnotation(problemId, solutionKey, lineIndex, ''),
    [setAnnotation],
  )

  // Called when a user solution's code is edited (SolutionEditorHost) - line
  // indices anchor into a specific code text, so an edit can silently
  // misalign them. Wiping is simpler and more honest than trying to carry
  // annotations across an edit whose diff we don't track.
  const clearSolutionAnnotations = useCallback((problemId: string, solutionKey: string) => {
    setState((prev) => {
      const problemEntry = prev[problemId]
      if (!problemEntry || !(solutionKey in problemEntry)) return prev
      const nextProblemEntry = { ...problemEntry }
      delete nextProblemEntry[solutionKey]
      if (Object.keys(nextProblemEntry).length === 0) {
        const next = { ...prev }
        delete next[problemId]
        return next
      }
      return { ...prev, [problemId]: nextProblemEntry }
    })
  }, [setState])

  return { getAnnotations, setAnnotation, removeAnnotation, clearSolutionAnnotations }
}
