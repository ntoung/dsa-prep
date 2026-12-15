import problemIndex from 'virtual:problem-index'
import detailLoaders from 'virtual:problem-details'
import type { Problem, ProblemSummary } from '../types'

// One typed catalog for every screen that reads the authored set. Review
// history is keyed by these ids, so the list and the lookup have to be the
// same objects everywhere they're read.
//
// Only the light index ships in the main bundle (see
// vite-plugin-problem-data.ts) - the write-up and solution fields of each
// problem are their own chunk, fetched by loadProblem() when a card, the
// Learn detail view or the Solve workspace actually needs them.
export const ALL_PROBLEMS: readonly ProblemSummary[] = problemIndex

export const PROBLEMS_BY_ID: ReadonlyMap<string, ProblemSummary> = new Map(
  ALL_PROBLEMS.map((problem) => [problem.id, problem]),
)

const loadedProblems = new Map<string, Problem>()
const pendingLoads = new Map<string, Promise<Problem>>()

// Synchronous read of an already-loaded problem, so a screen that revisits
// one renders it immediately instead of flashing a loading state.
export function getLoadedProblem(id: string): Problem | undefined {
  return loadedProblems.get(id)
}

// Loads (once) and caches the full Problem for an id. A failed fetch (offline,
// or a stale tab after a deploy changed the chunk hashes) isn't cached, so a
// later call retries instead of being stuck with the rejection.
export function loadProblem(id: string): Promise<Problem> {
  const loaded = loadedProblems.get(id)
  if (loaded) return Promise.resolve(loaded)
  const pending = pendingLoads.get(id)
  if (pending) return pending

  const summary = PROBLEMS_BY_ID.get(id)
  const loader = detailLoaders[id]
  if (!summary || !loader) return Promise.reject(new Error(`Unknown problem id "${id}"`))

  const load = loader()
    .then(({ default: details }) => {
      const problem: Problem = { ...summary, ...details }
      loadedProblems.set(id, problem)
      return problem
    })
    .finally(() => pendingLoads.delete(id))
  pendingLoads.set(id, load)
  return load
}
