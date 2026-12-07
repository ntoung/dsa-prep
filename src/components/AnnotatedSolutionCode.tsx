import type { LineAnnotations } from '../hooks/useSolutionAnnotations'

interface AnnotatedSolutionCodeProps {
  code: string
  annotations: LineAnnotations
  annotateMode: boolean
  // Only called while annotateMode is on - the actual editor lives outside
  // the card entirely (see AnnotationEditorHost.tsx's comment for why),
  // so a line tap just reports which line, handing off to whichever parent
  // (ProblemCard/LearnFlipCard) knows this problem's id and solution key.
  onOpenLine: (lineIndex: number, lineText: string) => void
}

// Shared by ProblemCard and LearnFlipCard - safe to share despite CLAUDE.md's
// no-shared-JSX rule for the same reason SolutionTabs.tsx is: it has no drag
// interaction of its own. ProblemCard disables its whole drag/tap gesture
// while annotateMode is on (see its annotateMode-gated onPan/onTap props), so
// the line click handler here can be a plain bubble-phase stopPropagation -
// there's no native Framer listener left to race against, and the same
// handler works unchanged in LearnFlipCard, which never had that race to
// begin with (its flip is a single onClick on the outer card, also stopped
// by this same handler).
export function AnnotatedSolutionCode({ code, annotations, annotateMode, onOpenLine }: AnnotatedSolutionCodeProps) {
  const lines = code.split('\n')

  return (
    <pre className={`solution-code card-solution${annotateMode ? ' solution-code-annotating' : ''}`}>
      <code>
        {lines.map((line, index) => {
          const note = annotations[index]
          return (
            <div className="solution-line-row" key={index}>
              <div
                className={`solution-line${note ? ' solution-line-annotated' : ''}`}
                onClick={
                  annotateMode
                    ? (e) => {
                        e.stopPropagation()
                        onOpenLine(index, line)
                      }
                    : undefined
                }
              >
                {line || ' '}
              </div>
              {/* Hover-only preview (desktop) of an already-saved note, so
                  reading one back doesn't require re-entering annotate mode -
                  pure CSS via .solution-line-row:hover, no JS state. */}
              {note && <div className="solution-line-tooltip">{note}</div>}
            </div>
          )
        })}
      </code>
    </pre>
  )
}
