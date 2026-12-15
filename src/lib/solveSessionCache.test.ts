import { describe, expect, it } from 'vitest'
import { clearSolveSession, getSolveSession, saveSolveSession, type SolveSession } from './solveSessionCache'

const session: SolveSession = {
  report: { kind: 'script', code: 'print(1)', tests: [], outcome: { kind: 'loadError', message: 'offline' } },
  savedCode: null,
  leftTab: 'notes',
  narrowPane: 'result',
}

describe('solveSessionCache', () => {
  it('returns undefined for a problem with no saved session', () => {
    expect(getSolveSession('never-opened')).toBeUndefined()
  })

  it('returns the session saved for a problem, keyed by id', () => {
    saveSolveSession('two-sum', session)

    expect(getSolveSession('two-sum')).toBe(session)
    expect(getSolveSession('valid-anagram')).toBeUndefined()
  })

  it('forgets a problem once its session is cleared', () => {
    saveSolveSession('contains-duplicate', session)

    clearSolveSession('contains-duplicate')

    expect(getSolveSession('contains-duplicate')).toBeUndefined()
  })
})
