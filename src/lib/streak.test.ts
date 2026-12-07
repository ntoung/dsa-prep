import { describe, expect, it } from 'vitest'
import { computeStreak, dailyCountsFromLog, dateKey, todayKey } from './streak'

describe('dateKey', () => {
  it('formats as YYYY-MM-DD using local date fields', () => {
    expect(dateKey(new Date(2026, 0, 5))).toBe('2026-01-05')
    expect(dateKey(new Date(2026, 10, 30))).toBe('2026-11-30')
  })
})

describe('todayKey', () => {
  it('is dateKey applied to the given instant', () => {
    const now = new Date(2026, 2, 3)
    expect(todayKey(now)).toBe(dateKey(now))
  })
})

describe('dailyCountsFromLog', () => {
  it('groups entries by local day and counts them', () => {
    const counts = dailyCountsFromLog([
      { timestamp: new Date(2026, 0, 1, 9).toISOString() },
      { timestamp: new Date(2026, 0, 1, 20).toISOString() },
      { timestamp: new Date(2026, 0, 2, 9).toISOString() },
    ])
    expect(counts).toEqual({ '2026-01-01': 2, '2026-01-02': 1 })
  })

  it('returns an empty object for an empty log', () => {
    expect(dailyCountsFromLog([])).toEqual({})
  })
})

describe('computeStreak', () => {
  it('is 0 when there is no activity today or yesterday', () => {
    const now = new Date(2026, 0, 10)
    expect(computeStreak(['2026-01-05'], now)).toBe(0)
  })

  it('counts consecutive days ending today', () => {
    const now = new Date(2026, 0, 10)
    const days = ['2026-01-08', '2026-01-09', '2026-01-10']
    expect(computeStreak(days, now)).toBe(3)
  })

  it('still counts the streak if today has no activity yet but yesterday does (grace day)', () => {
    const now = new Date(2026, 0, 10)
    const days = ['2026-01-08', '2026-01-09']
    expect(computeStreak(days, now)).toBe(2)
  })

  it('stops at the first gap', () => {
    const now = new Date(2026, 0, 10)
    const days = ['2026-01-05', '2026-01-09', '2026-01-10']
    expect(computeStreak(days, now)).toBe(2)
  })

  it('is 0 for an empty activity set', () => {
    expect(computeStreak([], new Date(2026, 0, 10))).toBe(0)
  })
})
