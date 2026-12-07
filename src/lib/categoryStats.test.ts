import { describe, expect, it } from 'vitest'
import { averageStageByCategory } from './categoryStats'
import type { ReviewRecord } from './spacedRepetition'
import type { Problem } from '../types'

function problem(id: string, category: string): Problem {
  return {
    id,
    title: id,
    category,
    difficulty: 'Easy',
    url: '',
    patterns: [],
    summary: '',
    approachSummary: '',
    walkthrough: '',
    complexity: { time: 'O(n)', space: 'O(1)' },
    pitfalls: [],
    solutionCode: '',
    needsReview: false,
    reviewReason: '',
  }
}

function record(stage: number): ReviewRecord {
  return { stage, dueAt: new Date().toISOString(), lastReviewedAt: null, reviewCount: 1 }
}

describe('averageStageByCategory', () => {
  it('averages stage per category', () => {
    const problems = [problem('a', 'Arrays'), problem('b', 'Arrays'), problem('c', 'Trees')]
    const averages = averageStageByCategory(problems, { a: record(2), b: record(4), c: record(1) })
    expect(averages.get('Arrays')).toBe(3)
    expect(averages.get('Trees')).toBe(1)
  })

  it('counts an unreviewed problem as stage 0', () => {
    const problems = [problem('a', 'Arrays'), problem('b', 'Arrays')]
    const averages = averageStageByCategory(problems, { a: record(4) })
    expect(averages.get('Arrays')).toBe(2)
  })

  it('returns an empty map for no problems', () => {
    expect(averageStageByCategory([], {})).toEqual(new Map())
  })
})
