import { describe, expect, it } from 'vitest'
import { demote, isDue, isReviewed, newRecord, promote } from './spacedRepetition'

const NOW = new Date('2026-01-15T12:00:00.000Z')

describe('newRecord', () => {
  it('starts at stage 0, due immediately, never reviewed', () => {
    const record = newRecord(NOW)
    expect(record).toEqual({ stage: 0, dueAt: NOW.toISOString(), lastReviewedAt: null, reviewCount: 0 })
  })
})

describe('promote', () => {
  it('advances one stage by default and pushes dueAt out by that stage interval', () => {
    const record = promote(newRecord(NOW), NOW)
    expect(record.stage).toBe(1)
    expect(record.dueAt).toBe(new Date('2026-01-16T12:00:00.000Z').toISOString())
    expect(record.reviewCount).toBe(1)
    expect(record.lastReviewedAt).toBe(NOW.toISOString())
  })

  it('jumps multiple stages when stages > 1 (the "easy" tier)', () => {
    const record = promote(newRecord(NOW), NOW, 2)
    expect(record.stage).toBe(2)
    expect(record.dueAt).toBe(new Date('2026-01-18T12:00:00.000Z').toISOString())
  })

  it('clamps at the max stage instead of running off the interval table', () => {
    let record = newRecord(NOW)
    for (let i = 0; i < 10; i++) record = promote(record, NOW)
    expect(record.stage).toBe(5)
    record = promote(record, NOW)
    expect(record.stage).toBe(5)
  })

  it('increments reviewCount on every call', () => {
    let record = newRecord(NOW)
    record = promote(record, NOW)
    record = promote(record, NOW)
    expect(record.reviewCount).toBe(2)
  })
})

describe('demote', () => {
  it('floors at stage 1, never back to 0, so a revisit is not due immediately', () => {
    const record = demote(newRecord(NOW), NOW)
    expect(record.stage).toBe(1)
    expect(record.dueAt).toBe(new Date('2026-01-16T12:00:00.000Z').toISOString())
  })

  it('drops two stages from a higher stage', () => {
    const record = demote({ stage: 4, dueAt: NOW.toISOString(), lastReviewedAt: null, reviewCount: 3 }, NOW)
    expect(record.stage).toBe(2)
  })

  it('increments reviewCount', () => {
    const record = demote(newRecord(NOW), NOW)
    expect(record.reviewCount).toBe(1)
  })
})

describe('isDue', () => {
  it('treats a missing record as due', () => {
    expect(isDue(undefined, NOW)).toBe(true)
  })

  it('is true when dueAt is in the past or exactly now', () => {
    expect(isDue({ stage: 1, dueAt: NOW.toISOString(), lastReviewedAt: null, reviewCount: 1 }, NOW)).toBe(true)
    const past = new Date(NOW.getTime() - 1000)
    expect(isDue({ stage: 1, dueAt: past.toISOString(), lastReviewedAt: null, reviewCount: 1 }, NOW)).toBe(true)
  })

  it('is false when dueAt is in the future', () => {
    const future = new Date(NOW.getTime() + 1000)
    expect(isDue({ stage: 1, dueAt: future.toISOString(), lastReviewedAt: null, reviewCount: 1 }, NOW)).toBe(false)
  })
})

describe('isReviewed', () => {
  it('is false for a missing record', () => {
    expect(isReviewed(undefined)).toBe(false)
  })

  it('is false when reviewCount is 0', () => {
    expect(isReviewed(newRecord(NOW))).toBe(false)
  })

  it('is true once reviewCount is positive', () => {
    expect(isReviewed(promote(newRecord(NOW), NOW))).toBe(true)
  })
})
