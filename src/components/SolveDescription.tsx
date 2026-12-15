// The Solve workspace's "Description" tab: what the problem asks, without
// giving the approach away - plus the card's per-problem affordances (pattern
// tags that jump to Learn, review history, note, LeetCode link). The
// approach/walkthrough/solution live on the separate Solution tab.
import { ExternalLink, History, NotebookPen } from 'lucide-react'
import type { SuiteState } from '../hooks/useTestSuite'
import { formatArgs } from '../lib/runner/runReport'
import type { Problem } from '../types'

interface SolveDescriptionProps {
  problem: Problem
  suiteState: SuiteState
  reviewCount: number
  lastReviewedAt: string | null
  hasNote: boolean
  onOpenNotes: () => void
  onOpenTopic: (category: string) => void
}

export function SolveDescription({
  problem,
  suiteState,
  reviewCount,
  lastReviewedAt,
  hasNote,
  onOpenNotes,
  onOpenTopic,
}: SolveDescriptionProps) {
  const suite = suiteState.state === 'loaded' ? suiteState.suite : null
  const reviewTitle = `Reviewed ${reviewCount} time${reviewCount === 1 ? '' : 's'}${
    lastReviewedAt ? `, last on ${new Date(lastReviewedAt).toLocaleDateString()}` : ''
  }`

  return (
    <article className="solve-panel-body">
      <div className="solve-meta">
        <span className={`difficulty-badge difficulty-${problem.difficulty.toLowerCase()}`}>{problem.difficulty}</span>
        {problem.patterns.map((pattern) => (
          <button
            key={pattern}
            type="button"
            className="pattern-tag pattern-tag-button"
            aria-label={`Open ${pattern} in Learn`}
            title={`Open ${pattern} in Learn`}
            onClick={() => onOpenTopic(pattern)}
          >
            {pattern}
          </button>
        ))}
        {reviewCount > 0 && (
          <span className="review-count-badge" title={reviewTitle}>
            <History size={12} strokeWidth={2} aria-hidden="true" />
            {reviewCount}
          </span>
        )}
        <span className="solve-meta-actions">
          <button
            type="button"
            className={`icon-button icon-button-sm${hasNote ? ' icon-button-active' : ''}`}
            aria-label={hasNote ? 'Edit note' : 'Add note'}
            title={hasNote ? 'Edit note' : 'Add note'}
            onClick={onOpenNotes}
          >
            <NotebookPen size={16} strokeWidth={2} aria-hidden="true" />
          </button>
          <a
            className="icon-button icon-button-sm"
            href={problem.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="View original problem on LeetCode"
            title="View original problem on LeetCode"
          >
            <ExternalLink size={16} strokeWidth={2} aria-hidden="true" />
          </a>
        </span>
      </div>

      <p>{problem.summary}</p>

      {suiteState.state === 'failed' && (
        <p className="solve-no-tests" role="alert">
          Couldn't load this problem's tests - check your connection and reopen the problem (or reload the page if the app was just updated).
        </p>
      )}
      {suiteState.state === 'loaded' && suite === null && (
        <p className="solve-no-tests">
          No tests for this problem yet - Run executes your file and shows what it prints. The full problem statement is on LeetCode.
        </p>
      )}
      {suite?.examples.map((example, index) => (
        <div key={index} className="solve-example">
          <h2>Example {index + 1}</h2>
          <pre>
            Input: {formatArgs(example.args)}
            {'\n'}Output: {JSON.stringify(example.expected)}
          </pre>
        </div>
      ))}

      <details className="solve-hint">
        <summary>Hint</summary>
        <p>{problem.approachSummary}</p>
      </details>
    </article>
  )
}
