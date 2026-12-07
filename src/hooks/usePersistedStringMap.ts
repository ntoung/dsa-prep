import { useCallback } from 'react'
import { type Migration } from '../lib/versionedStorage'
import { useVersionedState } from './useVersionedState'

const STRING_MAP_VERSION = 1

type StringMap = Record<string, string>

function normalizeStringMap(data: unknown): StringMap {
  if (!data || typeof data !== 'object') return {}
  const result: StringMap = {}
  for (const [id, value] of Object.entries(data as Record<string, unknown>)) {
    if (typeof value === 'string') result[id] = value
  }
  return result
}

const STRING_MAP_MIGRATIONS: Migration<StringMap>[] = [{ version: STRING_MAP_VERSION, migrate: normalizeStringMap }]

// Load/save/edit mechanics for a localStorage map of id -> free text.
// Callers keep their own storage key, so per-problem notes and per-topic
// notes stay separate records. An empty string deletes the entry instead
// of persisting a blank.
export function usePersistedStringMap(storageKey: string) {
  const [entries, setEntries] = useVersionedState(storageKey, STRING_MAP_VERSION, STRING_MAP_MIGRATIONS, () => ({}))

  const get = useCallback((id: string) => entries[id] ?? '', [entries])

  const has = useCallback((id: string) => Boolean(entries[id]), [entries])

  const set = useCallback((id: string, text: string) => {
    setEntries((prev) => {
      if (text === '') {
        if (!(id in prev)) return prev
        const next = { ...prev }
        delete next[id]
        return next
      }
      if (prev[id] === text) return prev
      return { ...prev, [id]: text }
    })
  }, [setEntries])

  return { get, has, set }
}
