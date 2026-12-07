import { describe, expect, it } from 'vitest'
import { buildPracticeQueue, pickWeightedByWeakness, weightedShuffleByWeakness } from './practiceQueue'
import type { PracticeMode, Problem } from '../types'

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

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

describe('weightedShuffleByWeakness', () => {
  it('returns a permutation of the input categories', () => {
    const categories = ['a', 'b', 'c', 'd']
    const random = mulberry32(1)
    const result = weightedShuffleByWeakness(categories, () => 0, random)
    expect(new Set(result)).toEqual(new Set(categories))
    expect(result).toHaveLength(4)
  })

  it('biases weaker (lower weaknessOf) categories toward the front on average', () => {
    const categories = ['weak', 'mid', 'strong']
    const weaknessOf = (c: string) => ({ weak: 0, mid: 100, strong: 100000 })[c]!
    const random = mulberry32(99)
    const totals: Record<string, number> = { weak: 0, mid: 0, strong: 0 }
    const trials = 500
    for (let i = 0; i < trials; i++) {
      const order = weightedShuffleByWeakness(categories, weaknessOf, random)
      order.forEach((category, index) => {
        totals[category] += index
      })
    }
    const avg = (c: string) => totals[c] / trials
    expect(avg('weak')).toBeLessThan(avg('mid'))
    expect(avg('mid')).toBeLessThan(avg('strong'))
  })
})

describe('pickWeightedByWeakness', () => {
  it('picks the single weakest category far more often than a much stronger one', () => {
    const categories = ['weak', 'strong']
    const weaknessOf = (c: string) => (c === 'weak' ? 0 : 100)
    const random = mulberry32(11)
    let weakCount = 0
    const trials = 1000
    for (let i = 0; i < trials; i++) {
      if (pickWeightedByWeakness(categories, weaknessOf, random) === 'weak') weakCount++
    }
    expect(weakCount).toBeGreaterThan(trials * 0.9)
  })

  it('always returns one of the given categories', () => {
    const categories = ['a', 'b', 'c']
    const random = mulberry32(2)
    for (let i = 0; i < 50; i++) {
      expect(categories).toContain(pickWeightedByWeakness(categories, () => 1, random))
    }
  })
})

describe('buildPracticeQueue', () => {
  const problems = [
    problem('a1', 'Arrays'),
    problem('a2', 'Arrays'),
    problem('a3', 'Arrays'),
    problem('t1', 'Trees'),
    problem('t2', 'Trees'),
    problem('g1', 'Graphs'),
  ]
  const dueAtOf = () => new Date().toISOString()

  const modes: PracticeMode[] = ['random', 'bfs', 'dfs']
  for (const mode of modes) {
    it(`includes every due problem exactly once in ${mode} mode`, () => {
      const random = mulberry32(4)
      const queue = buildPracticeQueue(problems, mode, dueAtOf, random)
      expect(queue.sort()).toEqual(problems.map((p) => p.id).sort())
    })
  }

  it('random mode ignores category weighting entirely (no weaknessOf needed)', () => {
    const random = mulberry32(6)
    const queue = buildPracticeQueue(problems, 'random', dueAtOf, random)
    expect(queue).toHaveLength(problems.length)
  })

  it('returns an empty queue for no due problems', () => {
    expect(buildPracticeQueue([], 'bfs', dueAtOf, mulberry32(1))).toEqual([])
  })

  it('dfs stays within the same category across consecutive picks more than bfs does', () => {
    const manyProblems = [
      ...Array.from({ length: 6 }, (_, i) => problem(`arr-${i}`, 'Arrays')),
      ...Array.from({ length: 6 }, (_, i) => problem(`tree-${i}`, 'Trees')),
      ...Array.from({ length: 6 }, (_, i) => problem(`graph-${i}`, 'Graphs')),
    ]
    const categoryOf = new Map(manyProblems.map((p) => [p.id, p.category]))

    function switchRate(mode: PracticeMode, seed: number): number {
      const random = mulberry32(seed)
      const queue = buildPracticeQueue(manyProblems, mode, dueAtOf, random)
      let switches = 0
      for (let i = 1; i < queue.length; i++) {
        if (categoryOf.get(queue[i]) !== categoryOf.get(queue[i - 1])) switches++
      }
      return switches / (queue.length - 1)
    }

    // Average over several seeds so one unlucky draw can't flip the comparison.
    const seeds = [1, 2, 3, 4, 5]
    const dfsAvg = seeds.reduce((sum, seed) => sum + switchRate('dfs', seed), 0) / seeds.length
    const bfsAvg = seeds.reduce((sum, seed) => sum + switchRate('bfs', seed), 0) / seeds.length
    expect(dfsAvg).toBeLessThan(bfsAvg)
  })

  it('accepts a weaknessOf function for bfs/dfs without dropping or duplicating problems', () => {
    const weaknessOf = (category: string) => (category === 'Trees' ? 0 : 5)
    const random = mulberry32(8)
    const queue = buildPracticeQueue(problems, 'bfs', dueAtOf, random, weaknessOf)
    expect(queue.sort()).toEqual(problems.map((p) => p.id).sort())
  })
})
