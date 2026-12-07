import problemsData from './problems.json'
import type { Problem } from '../types'

// One typed catalog for every screen that reads the authored set. Review
// history is keyed by these ids, so the list and the lookup have to be the
// same objects everywhere they're read.
export const ALL_PROBLEMS = problemsData as Problem[]

export const PROBLEMS_BY_ID = new Map(ALL_PROBLEMS.map((problem) => [problem.id, problem]))
