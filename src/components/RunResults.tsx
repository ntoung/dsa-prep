// The Solve workspace's results panel: verdict, then one block per test case
// (input / expected / output, captured prints, traceback). Everything user-
// produced is rendered as plain text - never as HTML.
import { BookmarkPlus, Check } from 'lucide-react'
import { formatArgs, isAcceptedReport, type RunReport } from '../lib/runner/runReport'

interface RunResultsProps {
  report: RunReport | null
  isRunning: boolean
  isSaved: boolean
  onSaveSolution: () => void
}

const MAX_SHOWN_CHARS = 200

function truncate(text: string): string {
  return text.length > MAX_SHOWN_CHARS ? `${text.slice(0, MAX_SHOWN_CHARS)}... (${text.length} chars)` : text
}

function Verdict({ tone, text }: { tone: 'pass' | 'error'; text: string }) {
  return <h2 className={`run-verdict is-${tone}`}>{text}</h2>
}

export function RunResults({ report, isRunning, isSaved, onSaveSolution }: RunResultsProps) {
  if (isRunning) return <p className="run-results-empty">Running...</p>
  if (!report) return <p className="run-results-empty">Run the examples or submit to see results.</p>
  const { outcome, tests, kind } = report

  if (outcome.kind === 'timeout') {
    return <Verdict tone="error" text={`Time Limit Exceeded (${outcome.limitMs / 1000}s) - Python restarted`} />
  }
  if (outcome.kind === 'crash') {
    return (
      <>
        <Verdict tone="error" text="Python crashed - restarted" />
        <p className="run-results-empty">
          The browser ran out of stack. Plain recursion and @cache work thousands of levels deep here, but recursion that
          passes through a built-in (e.g. max(dfs(x) for x in ...) or sorted(key=dfs)) or printing a very deeply nested value
          runs out much sooner. Try a plain loop or explicit stack for that step.
        </p>
        <pre className="run-traceback">{outcome.message}</pre>
      </>
    )
  }
  if (outcome.kind === 'loadError') return <Verdict tone="error" text={`Runner error: ${outcome.message}`} />
  if (outcome.kind === 'setupError') {
    return (
      <>
        <Verdict tone="error" text="Error" />
        {outcome.stdout && <pre className="run-stdout">{outcome.stdout}</pre>}
        <pre className="run-traceback">{outcome.message}</pre>
      </>
    )
  }
  if (outcome.kind === 'script') {
    const { result } = outcome
    return (
      <>
        <Verdict tone={result.error ? 'error' : 'pass'} text={result.error ? 'Error' : `Finished (${result.ms} ms)`} />
        {result.stdout ? <pre className="run-stdout">{result.stdout}</pre> : <p className="run-results-empty">No output.</p>}
        {result.error && <pre className="run-traceback">{result.error}</pre>}
      </>
    )
  }

  const passed = outcome.results.filter((r) => r.status === 'pass').length
  const allPassed = passed === outcome.results.length
  const hasRuntimeError = outcome.results.some((r) => r.status === 'error')
  const failedVerdict = hasRuntimeError ? 'Runtime Error' : 'Wrong Answer'
  const verdict = allPassed ? (kind === 'submit' ? 'Accepted' : 'Examples passed') : failedVerdict

  return (
    <>
      <div className="run-verdict-row">
        <Verdict tone={allPassed ? 'pass' : 'error'} text={`${verdict} - ${passed}/${outcome.results.length} (${outcome.runMs} ms)`} />
        {isAcceptedReport(report) && (
          <button
            type="button"
            className="icon-button icon-button-sm"
            aria-label={isSaved ? 'Saved to your solutions' : 'Save as my solution'}
            title={isSaved ? 'Saved to your solutions' : 'Save as my solution'}
            disabled={isSaved}
            onClick={onSaveSolution}
          >
            {isSaved ? <Check size={16} aria-hidden="true" /> : <BookmarkPlus size={16} aria-hidden="true" />}
          </button>
        )}
      </div>
      <ol className="run-cases">
        {outcome.results.map((result, index) => (
          <li key={index} className={`run-case is-${result.status}`}>
            <div className="run-case-head">
              Case {index + 1}: {result.status} <span>{result.ms} ms</span>
            </div>
            <pre>
              Input: {truncate(formatArgs(tests[index].args))}
              {'\n'}Expected: {truncate(JSON.stringify(tests[index].expected))}
              {result.status !== 'error' && `\nOutput: ${truncate(JSON.stringify(result.got))}`}
            </pre>
            {result.stdout && <pre className="run-stdout">{result.stdout}</pre>}
            {result.error && <pre className="run-traceback">{result.error}</pre>}
          </li>
        ))}
      </ol>
    </>
  )
}
