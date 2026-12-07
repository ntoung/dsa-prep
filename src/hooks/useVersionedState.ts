import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { loadVersioned, saveVersioned, type Migration } from '../lib/versionedStorage'

// Every persisted hook loads once and writes the value back whenever it
// changes. The storage key and migrations stay with the caller, so each
// entity keeps its own localStorage record.
export function useVersionedState<T>(
  key: string,
  version: number,
  migrations: Migration<T>[],
  fallback: () => NoInfer<T>,
): [T, Dispatch<SetStateAction<T>>] {
  const [state, setState] = useState<T>(() => loadVersioned(key, version, migrations, fallback))

  useEffect(() => {
    saveVersioned(key, version, state)
  }, [key, version, state])

  return [state, setState]
}
