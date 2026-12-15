import type { ProblemSummary } from '../types'
import type { useUserSolutions } from '../hooks/useUserSolutions'
import type { useSolutionAnnotations } from '../hooks/useSolutionAnnotations'
import { SolutionEditor } from './SolutionEditor'

// null editingId means "adding a new solution"; a string means editing the
// user solution with that id.
export interface SolutionEditorTarget {
  problemId: string
  editingId: string | null
}

interface SolutionEditorHostProps {
  target: SolutionEditorTarget | null
  problems: ReadonlyMap<string, ProblemSummary>
  userSolutions: ReturnType<typeof useUserSolutions>
  solutionAnnotations: ReturnType<typeof useSolutionAnnotations>
  onClose: () => void
}

// Shared by SwipeReview and LearnView, both of which open the same
// SolutionEditor for whichever problem's "add/edit solution" affordance was
// tapped - mirrors NotesPanelHost.tsx's shape.
export function SolutionEditorHost({ target, problems, userSolutions, solutionAnnotations, onClose }: SolutionEditorHostProps) {
  if (!target) return null
  const problem = problems.get(target.problemId)
  if (!problem) return null

  const editing = target.editingId ? userSolutions.getSolutions(problem.id).find((s) => s.id === target.editingId) : undefined

  return (
    <SolutionEditor
      initialLabel={editing?.label}
      initialCode={editing?.code}
      initialIsDefault={editing?.default}
      onSave={(label, code, isDefault) => {
        if (editing) {
          userSolutions.updateSolution(problem.id, editing.id, label, code, isDefault)
          // Line annotations anchor into the old code text - an edit can
          // shift every line below the change, so there's no reliable way to
          // carry them forward. A user solution's id doubles as its
          // annotation key (see getAnnotationSolutionKey), so this is exact.
          if (code !== editing.code) {
            solutionAnnotations.clearSolutionAnnotations(problem.id, editing.id)
          }
        } else {
          userSolutions.addSolution(problem.id, label, code, isDefault)
        }
      }}
      onDelete={editing ? () => userSolutions.removeSolution(problem.id, editing.id) : undefined}
      onClose={onClose}
    />
  )
}
