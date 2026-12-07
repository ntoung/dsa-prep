import { usePersistedStringMap } from './usePersistedStringMap'

const NOTES_KEY = 'dsa-prep:notes'

// Personal free-text notes per problem - a scratchpad for a mnemonic or
// gotcha, independent of the Leitner review state (useReviewState.ts), which
// only ever tracks graded outcomes, never arbitrary text.
export function useNotes() {
  const notes = usePersistedStringMap(NOTES_KEY)
  return { getNote: notes.get, hasNote: notes.has, setNote: notes.set }
}
