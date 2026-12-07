import type { useSolutionAnnotations } from '../hooks/useSolutionAnnotations'
import { NotesPanel } from './NotesPanel'

// Which line, in which problem/solution variant, an annotate-mode line tap
// is editing - problemId + solutionKey (see getAnnotationSolutionKey) +
// lineIndex is exactly the same coordinate useSolutionAnnotations itself
// keys by; lineText rides along purely for display, so the panel can show
// what you're annotating without the host having to re-split the code.
export interface AnnotationEditorTarget {
  problemId: string
  solutionKey: string
  lineIndex: number
  lineText: string
}

interface AnnotationEditorHostProps {
  target: AnnotationEditorTarget | null
  solutionAnnotations: ReturnType<typeof useSolutionAnnotations>
  onClose: () => void
}

// Shared by SwipeReview and LearnView, mirroring NotesPanelHost.tsx's shape.
// Reuses NotesPanel's bottom-sheet overlay as-is (writing on every keystroke,
// same as the per-problem note) rather than a popover anchored to the line -
// ProblemCard's card stack sits inside Framer Motion's transformed
// motion.div wrappers, which become the containing block for any
// position: fixed/absolute descendant, so an overlay nested in there can't
// actually cover the screen. Rendering it here, a sibling of the card stack
// instead of a descendant of it, sidesteps that entirely - the same reason
// NotesPanelHost/SolutionEditorHost already live at this level rather than
// inside ProblemCard itself.
export function AnnotationEditorHost({ target, solutionAnnotations, onClose }: AnnotationEditorHostProps) {
  if (!target) return null
  const { problemId, solutionKey, lineIndex, lineText } = target
  const value = solutionAnnotations.getAnnotations(problemId, solutionKey)[lineIndex] ?? ''

  return (
    <NotesPanel
      title="Annotate this line"
      context={
        <pre className="annotation-editor-line-preview">
          <code>{lineText}</code>
        </pre>
      }
      placeholder="Add a note for this line..."
      value={value}
      onChange={(text) => solutionAnnotations.setAnnotation(problemId, solutionKey, lineIndex, text)}
      onClose={onClose}
    />
  )
}
