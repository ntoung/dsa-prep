import type { Language, Problem } from '../types'
import type { UserSolution } from '../hooks/useUserSolutions'
import { getSolution } from './getSolution'

export interface SolutionOption {
  id: string
  label: string
  code: string
  // Only set on alternates that override Problem.complexity - see
  // CONTENT_SCHEMA.md's "Alternate solutions" section.
  complexity?: { time: string; space: string }
  removable: boolean
}

// Combines the primary solution (language-aware, via getSolution) with any
// authored alternateSolutions and this problem's user-added ones into a
// single ordered list - shared by ProblemCard and LearnFlipCard so both
// switchers agree on what "the solutions for this problem" means. Pure data
// merging only, no JSX - safe to share even though the two cards'
// gesture-critical JSX itself deliberately isn't (see CLAUDE.md).
export function buildSolutionOptions(problem: Problem, language: Language, userSolutions: UserSolution[]): SolutionOption[] {
  const options: SolutionOption[] = [
    { id: 'primary', label: 'Optimal', code: getSolution(problem, language).code, removable: false },
  ]

  problem.alternateSolutions?.forEach((alt, i) => {
    options.push({ id: `alt-${i}`, label: alt.label, code: alt.code, complexity: alt.complexity, removable: false })
  })

  userSolutions.forEach((solution) => {
    options.push({ id: solution.id, label: solution.label, code: solution.code, removable: true })
  })

  return options
}

// Key for useSolutionAnnotations, scoping a line's notes to the exact code
// text they were written against. Alternate/user solutions have exactly one
// code blob regardless of the selected code language, so their id alone is
// already a stable key; only 'primary' varies its code per language (see
// getSolution), so it's the one id that needs a language qualifier.
export function getAnnotationSolutionKey(solutionId: string, language: Language): string {
  return solutionId === 'primary' ? `primary:${language}` : solutionId
}

// Which solution id a problem's card should open on: an explicitly pinned
// default (SolutionEditor's "set as default" toggle) wins; otherwise the
// most recently added user solution (stack - last in wins), since a fresh
// attempt is more often what you want to see again than the original
// authored one; otherwise the primary authored solution.
export function getInitialSolutionId(userSolutions: UserSolution[]): string {
  const pinned = userSolutions.find((s) => s.default)
  if (pinned) return pinned.id
  if (userSolutions.length > 0) return userSolutions[userSolutions.length - 1].id
  return 'primary'
}
