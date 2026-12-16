// The Problem fields every screen can read synchronously at startup - the
// light index the Swipe queue, Stats, the Solve picker and Learn's topic lists
// are built from. Every other field (write-up, solutions, reveal stages,
// translations, ...) is split into a per-problem chunk that loads on demand
// - see vite-plugin-problem-data.ts and loadProblem() in ./problems.ts.
//
// Shared by the app (ProblemSummary in ../types.ts) and the Vite plugin that
// does the split, so the type and the build output can't drift apart. Keep it
// small: every field added here ships in the main bundle for all 150
// problems.
export const PROBLEM_INDEX_FIELDS = ['id', 'title', 'category', 'difficulty', 'url', 'patterns'] as const

export type ProblemIndexField = (typeof PROBLEM_INDEX_FIELDS)[number]
