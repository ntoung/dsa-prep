import { useEffect, useState } from 'react'
import { loadTestSuite, type TestSuite } from '../lib/runner/testSuites'

// loading -> then either a suite, null (no suite authored yet), or 'failed'
// (the suite's chunk didn't download - offline, or a stale tab after a
// deploy), which is surfaced rather than leaving Run silently disabled.
export type SuiteState = { state: 'loading' } | { state: 'loaded'; suite: TestSuite | null } | { state: 'failed' }

export function useTestSuite(problemId: string): SuiteState {
  const [loaded, setLoaded] = useState<{ id: string; result: SuiteState } | null>(null)
  useEffect(() => {
    let isCurrent = true
    loadTestSuite(problemId).then(
      (suite) => {
        if (isCurrent) setLoaded({ id: problemId, result: { state: 'loaded', suite } })
      },
      () => {
        if (isCurrent) setLoaded({ id: problemId, result: { state: 'failed' } })
      },
    )
    return () => {
      isCurrent = false
    }
  }, [problemId])
  return loaded?.id === problemId ? loaded.result : { state: 'loading' }
}
