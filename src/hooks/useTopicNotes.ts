import { usePersistedStringMap } from './usePersistedStringMap'

const TOPIC_NOTES_KEY = 'dsa-prep:topic-notes'

// Personal free-text notes per Learn topic/category - a pattern-level
// scratchpad (e.g. "when do I reach for monotonic stack vs. two pointers"),
// separate from useNotes.ts's per-problem notes since a topic note applies
// to the whole category rather than any one problem in it.
export function useTopicNotes() {
  const notes = usePersistedStringMap(TOPIC_NOTES_KEY)
  return { getNote: notes.get, hasNote: notes.has, setNote: notes.set }
}
