import { useCallback } from 'react'
import { loadVersioned, saveVersioned, type Migration } from '../lib/versionedStorage'
import { normalizeDrafts, type CodeDraft } from '../lib/solveProgress'
import { useVersionedState } from './useVersionedState'

const CODE_DRAFTS_KEY = 'dsa-prep:code-drafts'
const CODE_DRAFTS_VERSION = 1

type CodeDraftsState = Record<string, CodeDraft>

// v1 is the first version - this migration only runs for data written
// without an envelope (version 0), and validates rather than trusts it.
const CODE_DRAFTS_MIGRATIONS: Migration<CodeDraftsState>[] = [{ version: 1, migrate: normalizeDrafts }]

// The Solve tab's in-progress code, one draft per problem (Python only for
// now). Separate from useUserSolutions: a draft is scratch work that's
// autosaved on every pause in typing, a user solution is something the user
// deliberately kept.
export function useCodeDrafts() {
  const [state, setState] = useVersionedState(CODE_DRAFTS_KEY, CODE_DRAFTS_VERSION, CODE_DRAFTS_MIGRATIONS, () => ({}))

  const getDraft = useCallback((problemId: string): CodeDraft | undefined => state[problemId], [state])

  const saveDraft = useCallback(
    (problemId: string, code: string) => {
      const draft: CodeDraft = { code, updatedAt: new Date().toISOString() }
      // Also written to localStorage synchronously, not only via
      // useVersionedState's post-render effect: SolveWorkspace flushes the
      // last edit on pagehide, while the page is unloading and no further
      // render (so no effect) will ever run.
      const stored = loadVersioned<CodeDraftsState>(CODE_DRAFTS_KEY, CODE_DRAFTS_VERSION, CODE_DRAFTS_MIGRATIONS, () => ({}))
      if (stored[problemId]?.code !== code) {
        saveVersioned(CODE_DRAFTS_KEY, CODE_DRAFTS_VERSION, { ...stored, [problemId]: draft })
      }
      setState((prev) => (prev[problemId]?.code === code ? prev : { ...prev, [problemId]: draft }))
    },
    [setState],
  )

  const clearDraft = useCallback(
    (problemId: string) => {
      setState((prev) => {
        if (!(problemId in prev)) return prev
        return Object.fromEntries(Object.entries(prev).filter(([id]) => id !== problemId))
      })
    },
    [setState],
  )

  return { getDraft, saveDraft, clearDraft }
}
