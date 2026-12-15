import { useSyncExternalStore } from 'react'
import { getPythonRunner, type RunnerStatus } from '../lib/runner/pythonRunner'

// Subscribes to the app-wide Python runner's load state. Calling this is
// also what first creates the runner (and starts the Pyodide download), so
// the Solve tab mounting is enough to warm Python up before a problem opens.
export function useRunnerStatus(): RunnerStatus {
  const runner = getPythonRunner()
  return useSyncExternalStore(runner.subscribe, runner.getStatus)
}
