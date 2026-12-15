import { describe, expect, it } from 'vitest'
import problemsJson from './problems.json'
import { PROBLEM_INDEX_FIELDS } from './problemIndexFields'
import { ALL_PROBLEMS, getLoadedProblem, loadProblem, PROBLEMS_BY_ID } from './problems'

// The app reads problems.json through vite-plugin-problem-data.ts's split
// (light index + one lazy chunk per problem). These check the split loses,
// adds and reorders nothing.
describe('problem data split', () => {
  it('keeps every problem, in authored order, in the index', () => {
    expect(ALL_PROBLEMS.map((problem) => problem.id)).toEqual(problemsJson.map((problem) => problem.id))
    expect(PROBLEMS_BY_ID.size).toBe(problemsJson.length)
  })

  it('ships only the index fields in the index', () => {
    for (const problem of ALL_PROBLEMS) {
      expect(Object.keys(problem).every((field) => (PROBLEM_INDEX_FIELDS as readonly string[]).includes(field))).toBe(true)
    }
  })

  it('reassembles every problem exactly from index + lazy details', async () => {
    const loaded = await Promise.all(ALL_PROBLEMS.map((problem) => loadProblem(problem.id)))
    expect(loaded).toEqual(problemsJson)
  })

  it('caches a loaded problem for synchronous reads', async () => {
    const problem = await loadProblem('two-sum')
    expect(getLoadedProblem('two-sum')).toBe(problem)
    expect(await loadProblem('two-sum')).toBe(problem)
  })

  it('rejects an unknown id', async () => {
    await expect(loadProblem('not-a-problem')).rejects.toThrow('Unknown problem id')
  })
})
