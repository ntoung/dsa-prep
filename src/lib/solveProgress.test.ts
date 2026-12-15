import { describe, expect, it } from 'vitest'
import {
  appendSubmission,
  MAX_SUBMISSIONS_PER_PROBLEM,
  nextUnsolvedProblemId,
  normalizeDrafts,
  normalizeSubmissions,
  solveStatus,
  type SolveStatus,
  type Submission,
} from './solveProgress'

function submission(passed: number, total: number, at = '2026-12-14T10:00:00.000Z'): Submission {
  return { at, passed, total, runMs: 12 }
}

describe('normalizeDrafts', () => {
  it('keeps well-formed drafts and drops malformed entries', () => {
    const data = {
      'two-sum': { code: 'def two_sum(): pass', updatedAt: '2026-12-14T10:00:00.000Z' },
      'bad-code': { code: 42, updatedAt: '2026-12-14T10:00:00.000Z' },
      'missing-date': { code: 'x' },
      'not-an-object': 'x',
    }
    expect(normalizeDrafts(data)).toEqual({ 'two-sum': data['two-sum'] })
  })

  it('returns an empty map for non-object data', () => {
    expect(normalizeDrafts(null)).toEqual({})
    expect(normalizeDrafts(['x'])).toEqual({})
  })
})

describe('normalizeSubmissions', () => {
  it('drops malformed submissions and problems left with none', () => {
    const data = {
      'two-sum': [submission(3, 3), { at: 'x', passed: '3' }],
      'only-bad': [{ nope: true }],
      'not-a-list': submission(1, 1),
    }
    expect(normalizeSubmissions(data)).toEqual({ 'two-sum': [submission(3, 3)] })
  })

  it('trims an over-long stored history to the newest entries', () => {
    const history = Array.from({ length: MAX_SUBMISSIONS_PER_PROBLEM + 2 }, (_, i) => submission(i, 10))
    const normalized = normalizeSubmissions({ p: history })
    expect(normalized.p).toHaveLength(MAX_SUBMISSIONS_PER_PROBLEM)
    expect(normalized.p.at(-1)).toEqual(history.at(-1))
  })
})

describe('appendSubmission', () => {
  it('keeps only the newest entries without mutating the input', () => {
    const history = Array.from({ length: MAX_SUBMISSIONS_PER_PROBLEM }, (_, i) => submission(i, 10))
    const next = appendSubmission(history, submission(10, 10))
    expect(next).toHaveLength(MAX_SUBMISSIONS_PER_PROBLEM)
    expect(next.at(-1)).toEqual(submission(10, 10))
    expect(next[0]).toEqual(history[1])
    expect(history).toHaveLength(MAX_SUBMISSIONS_PER_PROBLEM)
  })
})

describe('nextUnsolvedProblemId', () => {
  const ids = ['a', 'b', 'c', 'd']
  const allTested = () => true
  const statuses =
    (solved: string[]) =>
    (id: string): SolveStatus =>
      solved.includes(id) ? 'solved' : 'untouched'

  it('starts from the top of the list when nothing is open', () => {
    expect(nextUnsolvedProblemId(ids, null, allTested, statuses([]))).toBe('a')
  })

  it('picks the next unsolved problem after the current one', () => {
    expect(nextUnsolvedProblemId(ids, 'a', allTested, statuses(['a', 'b']))).toBe('c')
  })

  it('wraps around past the end of the list', () => {
    expect(nextUnsolvedProblemId(ids, 'd', allTested, statuses(['c', 'd']))).toBe('a')
  })

  it('never returns the current problem, even if it is unsolved', () => {
    expect(nextUnsolvedProblemId(ids, 'b', allTested, statuses(['a', 'c', 'd']))).toBeNull()
  })

  it('prefers a problem with tests over a nearer untested one', () => {
    expect(nextUnsolvedProblemId(ids, 'a', (id) => id === 'd', statuses([]))).toBe('d')
  })

  it('falls back to an untested unsolved problem when no tested one is left', () => {
    expect(nextUnsolvedProblemId(ids, 'a', (id) => id === 'a', statuses([]))).toBe('b')
  })

  it('returns null when everything is solved', () => {
    expect(nextUnsolvedProblemId(ids, 'a', allTested, statuses(ids))).toBeNull()
  })
})

describe('solveStatus', () => {
  it('is untouched with no history', () => {
    expect(solveStatus(undefined)).toBe('untouched')
    expect(solveStatus([])).toBe('untouched')
  })

  it('is attempted when nothing passed every test', () => {
    expect(solveStatus([submission(2, 5), submission(4, 5)])).toBe('attempted')
  })

  it('stays solved after a later failing submission', () => {
    expect(solveStatus([submission(5, 5), submission(1, 5)])).toBe('solved')
  })

  it('does not count an empty suite as solved', () => {
    expect(solveStatus([submission(0, 0)])).toBe('attempted')
  })
})
