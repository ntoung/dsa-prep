import { useEffect, useState } from 'react'
import { getLoadedProblem, loadProblem } from '../data/problems'
import type { Problem } from '../types'

export interface ProblemDetailsState {
  // Full problems for whichever of the requested ids have loaded so far.
  problems: ReadonlyMap<string, Problem>
  // Ids whose chunk failed to load - render a reload prompt rather than
  // loading forever. Cleared for an id as soon as it's requested again.
  failedIds: ReadonlySet<string>
}

// Loads the full write-up/solution fields for a set of problem ids (see
// loadProblem in src/data/problems.ts). Already-loaded ids are returned on
// the first render, so revisiting a problem never flashes a loading state.
// Callers can pass ids they only want prefetched (e.g. the next cards in a
// queue) and simply not read them.
export function useProblemDetails(ids: readonly string[]): ProblemDetailsState {
  const key = ids.join('\n')
  const [, setLoadCount] = useState(0)
  const [failed, setFailed] = useState<{ key: string; ids: ReadonlySet<string> }>({ key, ids: new Set() })

  useEffect(() => {
    let cancelled = false
    const requested = key ? key.split('\n') : []
    for (const id of requested) {
      if (getLoadedProblem(id)) continue
      loadProblem(id).then(
        () => {
          if (!cancelled) setLoadCount((count) => count + 1)
        },
        (error: unknown) => {
          console.error(`Failed to load problem "${id}"`, error)
          if (!cancelled) setFailed((prev) => ({ key, ids: new Set(prev.key === key ? [...prev.ids, id] : [id]) }))
        },
      )
    }
    return () => {
      cancelled = true
    }
  }, [key])

  const problems = new Map<string, Problem>()
  for (const id of ids) {
    const problem = getLoadedProblem(id)
    if (problem) problems.set(id, problem)
  }
  return { problems, failedIds: failed.key === key ? failed.ids : new Set() }
}
