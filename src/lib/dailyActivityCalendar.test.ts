import { describe, expect, it } from 'vitest'
import { buildMonthGrid, heatLevel, HEAT_LEVELS } from './dailyActivityCalendar'

describe('heatLevel', () => {
  it('is 0 for no activity', () => {
    expect(heatLevel(0, 10)).toBe(0)
    expect(heatLevel(-1, 10)).toBe(0)
  })

  it('maxes out heat level when the daily goal is 0 (avoids divide by zero)', () => {
    expect(heatLevel(1, 0)).toBe(HEAT_LEVELS)
  })

  it('scales between 1 and HEAT_LEVELS relative to the goal', () => {
    expect(heatLevel(1, 4)).toBe(1)
    expect(heatLevel(2, 4)).toBe(2)
    expect(heatLevel(4, 4)).toBe(4)
  })

  it('never exceeds HEAT_LEVELS even when count far exceeds the goal', () => {
    expect(heatLevel(100, 4)).toBe(HEAT_LEVELS)
  })

  it('never goes below 1 once there is any activity', () => {
    expect(heatLevel(1, 100)).toBe(1)
  })
})

describe('buildMonthGrid', () => {
  it('pads the grid to full weeks (multiple of 7) with leading/trailing nulls', () => {
    // February 2026 starts on a Sunday, so there should be 0 leading blanks
    // and trailing blanks to round 28 days up to a multiple of 7.
    const grid = buildMonthGrid(2026, 1, {}, 5, new Date(2026, 1, 1))
    expect(grid.length % 7).toBe(0)
    expect(grid.length).toBeGreaterThanOrEqual(28)
  })

  it('marks the cell matching `now` as isToday', () => {
    const now = new Date(2026, 0, 15)
    const grid = buildMonthGrid(2026, 0, {}, 5, now)
    const today = grid.find((cell) => cell?.key === '2026-01-15')
    expect(today?.isToday).toBe(true)
    expect(grid.filter((cell) => cell?.isToday).length).toBe(1)
  })

  it('reads counts from the dailyActivity map by date key', () => {
    const grid = buildMonthGrid(2026, 0, { '2026-01-03': 7 }, 5, new Date(2026, 0, 1))
    const day3 = grid.find((cell) => cell?.key === '2026-01-03')
    expect(day3?.count).toBe(7)
    expect(day3?.level).toBe(HEAT_LEVELS)
  })

  it('defaults uncounted days to 0 count and level', () => {
    const grid = buildMonthGrid(2026, 0, {}, 5, new Date(2026, 0, 1))
    const day1 = grid.find((cell) => cell?.key === '2026-01-01')
    expect(day1?.count).toBe(0)
    expect(day1?.level).toBe(0)
  })
})
