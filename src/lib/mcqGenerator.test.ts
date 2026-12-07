import { describe, expect, it } from 'vitest'
import { buildMcqQuestion, extractComplexity } from './mcqGenerator'
import { TOPICS } from '../data/lessons'
import type { Problem } from '../types'

// Deterministic PRNG (mulberry32) so branch-weighted generation is
// reproducible across runs instead of relying on true Math.random.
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

function problem(overrides: Partial<Problem> = {}): Problem {
  return {
    id: 'two-sum',
    title: 'Two Sum',
    category: 'Arrays & Hashing',
    difficulty: 'Easy',
    url: '',
    patterns: ['Arrays & Hashing'],
    summary: '',
    approachSummary: '',
    walkthrough: '',
    complexity: { time: 'O(n)', space: 'O(n)' },
    pitfalls: [],
    solutionCode: '',
    needsReview: false,
    reviewReason: '',
    ...overrides,
  }
}

describe('extractComplexity', () => {
  it('extracts the leading O(...) term', () => {
    expect(extractComplexity('O(n)')).toBe('O(n)')
    expect(extractComplexity('O(n log n) amortized')).toBe('O(n log n)')
  })

  it('captures whatever is inside the parens verbatim, even non-pool shapes', () => {
    expect(extractComplexity('O(v + e)')).toBe('O(v + e)')
  })

  it('returns null when the string does not start with O(...)', () => {
    expect(extractComplexity('linear')).toBeNull()
    expect(extractComplexity('')).toBeNull()
  })
})

describe('buildMcqQuestion', () => {
  it('every generated question has 4 unique options and a valid correctIndex', () => {
    const p = problem({
      patterns: ['Arrays & Hashing', 'Two Pointers'],
      complexity: { time: 'O(n)', space: 'O(1)' },
      cruxQuestions: [
        {
          id: 'q1',
          language: 'python',
          codeBefore: 'x = ',
          codeAfter: '',
          options: ['1', '2', '3', '4'],
          correctIndex: 0,
          needsReview: false,
          reviewReason: '',
        },
      ],
    })
    const random = mulberry32(42)
    for (let i = 0; i < 300; i++) {
      const question = buildMcqQuestion(p, 'python', random)
      expect(question).not.toBeNull()
      if (!question) continue
      expect(question.problemId).toBe('two-sum')
      expect(question.options).toHaveLength(4)
      expect(new Set(question.options).size).toBe(4)
      expect(question.correctIndex).toBeGreaterThanOrEqual(0)
      expect(question.correctIndex).toBeLessThan(4)
      expect(['pattern', 'complexity', 'crux']).toContain(question.kind)
    }
  })

  it('exercises all three question kinds over many draws when all are available', () => {
    const p = problem({
      patterns: ['Arrays & Hashing', 'Two Pointers'],
      complexity: { time: 'O(n)', space: 'O(1)' },
      cruxQuestions: [
        {
          id: 'q1',
          language: 'python',
          codeBefore: 'x = ',
          codeAfter: '',
          options: ['1', '2', '3', '4'],
          correctIndex: 0,
          needsReview: false,
          reviewReason: '',
        },
      ],
    })
    const random = mulberry32(7)
    const kinds = new Set<string>()
    for (let i = 0; i < 300; i++) {
      const question = buildMcqQuestion(p, 'python', random)
      if (question) kinds.add(question.kind)
    }
    expect(kinds).toEqual(new Set(['pattern', 'complexity', 'crux']))
  })

  it('falls back to a pattern question when complexity is outside the fixed pool', () => {
    const p = problem({ patterns: ['Graphs'], complexity: { time: 'O(v + e)', space: 'O(v)' } })
    const random = mulberry32(1)
    for (let i = 0; i < 50; i++) {
      const question = buildMcqQuestion(p, 'python', random)
      expect(question?.kind).not.toBe('complexity')
    }
  })

  it('produces a pattern question whose correct answer is the problem\'s only pattern', () => {
    const p = problem({ patterns: ['Backtracking'], complexity: { time: 'O(v + e)', space: 'O(v)' } })
    const random = mulberry32(3)
    // Force the complexity branch to fail (already unreachable via pool) and
    // land on pattern every time - assert correctness of the one that lands.
    const question = buildMcqQuestion(p, 'python', random)
    expect(question?.kind).toBe('pattern')
    expect(question?.options[question.correctIndex]).toBe('Backtracking')
    for (const option of question!.options) {
      expect(TOPICS).toContain(option)
    }
  })

  it('returns null for crux kind when the problem has no crux questions authored', () => {
    const p = problem({ patterns: ['Arrays & Hashing'] })
    const random = mulberry32(5)
    for (let i = 0; i < 50; i++) {
      const question = buildMcqQuestion(p, 'python', random)
      expect(question?.kind).not.toBe('crux')
    }
  })
})
