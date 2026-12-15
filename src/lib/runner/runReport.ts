// What the Solve workspace keeps about its most recent run, plus the small
// pure helpers RunResults and SolveWorkspace both need.
import type { RunOutcome, TestCase } from './pythonRunner'

// run = examples only, submit = examples + full suite, script = no suite
// authored yet, so the file just executes and its prints are shown.
export type RunKind = 'run' | 'submit' | 'script'

export interface RunReport {
  kind: RunKind
  // The exact code that produced this outcome - what "Save as my solution"
  // saves, so edits made after an Accepted submit are never saved as solved.
  code: string
  tests: TestCase[]
  outcome: RunOutcome
}

export function formatArgs(args: unknown[]): string {
  return args.map((arg) => JSON.stringify(arg)).join(', ')
}

export function isAcceptedReport(report: RunReport | null): boolean {
  return (
    report?.kind === 'submit' &&
    report.outcome.kind === 'results' &&
    report.outcome.results.length > 0 &&
    report.outcome.results.every((r) => r.status === 'pass')
  )
}
