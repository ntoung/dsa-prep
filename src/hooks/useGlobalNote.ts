import { useCallback } from 'react'
import { type Migration } from '../lib/versionedStorage'
import { useVersionedState } from './useVersionedState'

const GLOBAL_NOTE_KEY = 'dsa-prep:global-note'
const GLOBAL_NOTE_VERSION = 1

function normalizeGlobalNote(data: unknown): string {
  return typeof data === 'string' ? data : ''
}

const GLOBAL_NOTE_MIGRATIONS: Migration<string>[] = [{ version: 1, migrate: normalizeGlobalNote }]

// A single free-text scratchpad independent of any problem - unlike
// useNotes.ts's per-problem map, there's exactly one value here.
export function useGlobalNote() {
  const [value, setValueState] = useVersionedState(GLOBAL_NOTE_KEY, GLOBAL_NOTE_VERSION, GLOBAL_NOTE_MIGRATIONS, () => '')

  const setValue = useCallback((text: string) => {
    setValueState(text)
  }, [setValueState])

  return { value, setValue }
}
