import { describe, expect, it } from 'vitest'
import { changeSolveProblem, launchSolveFrom, NO_SOLVE_LAUNCH } from './solveLaunch'

describe('launchSolveFrom', () => {
  it('remembers the tab a problem was opened from', () => {
    expect(launchSolveFrom('swipe', 'two-sum')).toEqual({ problemId: 'two-sum', returnTab: 'swipe' })
  })

  it('has no return tab when opened from the Solve picker itself', () => {
    expect(launchSolveFrom('solve', 'two-sum')).toEqual({ problemId: 'two-sum', returnTab: null })
  })
})

describe('changeSolveProblem', () => {
  it('returns to the launching tab once when the workspace closes', () => {
    const { launch, returnTo } = changeSolveProblem(launchSolveFrom('swipe', 'two-sum'), null)
    expect(returnTo).toBe('swipe')
    expect(launch).toEqual(NO_SOLVE_LAUNCH)
  })

  it('keeps the return tab when swapping to the next problem in place', () => {
    const swapped = changeSolveProblem(launchSolveFrom('swipe', 'two-sum'), 'valid-anagram')
    expect(swapped.returnTo).toBeNull()
    expect(swapped.launch).toEqual({ problemId: 'valid-anagram', returnTab: 'swipe' })
    expect(changeSolveProblem(swapped.launch, null).returnTo).toBe('swipe')
  })

  it('stays on Solve when closing a problem picked from the Solve list', () => {
    const opened = changeSolveProblem(NO_SOLVE_LAUNCH, 'two-sum')
    expect(changeSolveProblem(opened.launch, null).returnTo).toBeNull()
  })
})
