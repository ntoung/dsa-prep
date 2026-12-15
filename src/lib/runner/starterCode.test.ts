import { describe, expect, it } from 'vitest'
import problemsJson from '../../data/problems.json'
import type { Problem } from '../../types'
import { starterCode } from './starterCode'

// The full authored data, read directly - the app's own catalog only carries
// the light index (see src/data/problems.ts).
const ALL_PROBLEMS = problemsJson as Problem[]
const PROBLEMS_BY_ID = new Map(ALL_PROBLEMS.map((problem) => [problem.id, problem]))

function starterFor(id: string): string {
  const problem = PROBLEMS_BY_ID.get(id)
  if (!problem) throw new Error(`unknown problem ${id}`)
  return starterCode(problem.solutionCode)
}

describe('starterCode', () => {
  it('stubs a plain function and drops its imports', () => {
    expect(starterFor('group-anagrams')).toBe('def group_anagrams(strs: list[str]) -> list[list[str]]:\n    pass\n')
  })

  it('keeps only the outer signature when the solution nests helper functions', () => {
    expect(starterFor('subsets')).toBe('def subsets(nums: list[int]) -> list[list[int]]:\n    pass\n')
  })

  it('stubs every top-level function when a problem has several', () => {
    expect(starterFor('encode-and-decode-strings')).toBe(
      'def encode(strs: list[str]) -> str:\n    pass\n\n\ndef decode(s: str) -> list[str]:\n    pass\n',
    )
  })

  it('keeps a design class header and stubs each method body', () => {
    const starter = starterFor('min-stack')
    expect(starter).toContain('class MinStack:\n    def __init__(self) -> None:\n        pass\n\n    def push(self, val: int) -> None:\n        pass')
    expect(starter).toContain('    def get_min(self) -> int:\n        pass')
    expect(starter).not.toContain('self.stack')
  })

  it('keeps provided node classes verbatim but stubs the solution function', () => {
    const starter = starterFor('reverse-linked-list')
    expect(starter).toContain('class ListNode:\n    def __init__(self, val=0, next=None):\n        self.val = val')
    expect(starter).toContain('def reverse_list(head: ListNode | None) -> ListNode | None:\n    pass')
    expect(starter).not.toContain('prev = None')
  })

  it('produces a non-empty, solution-free starter for every authored problem', () => {
    for (const problem of ALL_PROBLEMS) {
      const starter = starterCode(problem.solutionCode)
      expect(starter.trim(), problem.id).not.toBe('')
      expect(starter, problem.id).toContain('pass')
    }
  })
})
