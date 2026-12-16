import type { CSSProperties } from 'react'
import { RotateCw, X } from 'lucide-react'

interface ProblemLoadingProps {
  hasFailed: boolean
  className?: string
  style?: CSSProperties
  onClose?: () => void
}

// Shown wherever a problem's write-up/solution chunk (see loadProblem in
// src/data/problems.ts) hasn't arrived yet. A failed load is almost always a
// stale tab after a deploy changed the chunk hashes, or being offline - a
// reload is the useful recovery, same as LazyLoadBoundary's fallback.
export function ProblemLoading({ hasFailed, className, style, onClose }: ProblemLoadingProps) {
  return (
    <div className={`problem-loading${className ? ` ${className}` : ''}`} style={style} role={hasFailed ? 'alert' : 'status'}>
      {hasFailed ? (
        <>
          <p>Couldn't load this problem. Check your connection, then reload.</p>
          <div className="solve-load-error-actions">
            <button type="button" className="solve-load-error-button" onClick={() => window.location.reload()}>
              <RotateCw size={16} aria-hidden="true" /> Reload
            </button>
            {onClose && (
              <button type="button" className="solve-load-error-button" onClick={onClose}>
                <X size={16} aria-hidden="true" /> Close
              </button>
            )}
          </div>
        </>
      ) : (
        <p>Loading problem...</p>
      )}
    </div>
  )
}
