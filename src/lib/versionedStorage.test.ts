import { beforeEach, describe, expect, it } from 'vitest'
import { loadVersioned, saveVersioned, type Migration } from './versionedStorage'

const KEY = 'test-key'

beforeEach(() => {
  localStorage.clear()
})

describe('saveVersioned / loadVersioned round trip', () => {
  it('saves data wrapped in an envelope and loads it back unchanged', () => {
    saveVersioned(KEY, 1, { foo: 'bar' })
    const loaded = loadVersioned(KEY, 1, [], () => ({ foo: 'fallback' }))
    expect(loaded).toEqual({ foo: 'bar' })
  })

  it('stores the envelope shape directly under the key', () => {
    saveVersioned(KEY, 3, [1, 2, 3])
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ version: 3, data: [1, 2, 3] })
  })
})

describe('loadVersioned with no existing data', () => {
  it('returns the fallback when the key is missing', () => {
    const fallback = { empty: true }
    expect(loadVersioned(KEY, 1, [], () => fallback)).toEqual(fallback)
  })
})

describe('loadVersioned with corrupt JSON', () => {
  it('backs up the raw string instead of discarding it, and returns the fallback', () => {
    localStorage.setItem(KEY, 'not json{{{')
    const result = loadVersioned(KEY, 1, [], () => ({ safe: true }))
    expect(result).toEqual({ safe: true })
    expect(localStorage.getItem(`${KEY}:backup`)).toBe('not json{{{')
  })
})

describe('loadVersioned migrations', () => {
  it('treats pre-versioning raw payloads as version 0 and runs migrations forward', () => {
    // Data written before the envelope existed - just the raw payload.
    localStorage.setItem(KEY, JSON.stringify({ name: 'old-shape' }))
    const migrations: Migration<{ name: string; addedField: boolean }>[] = [
      { version: 1, migrate: (data) => ({ ...(data as { name: string }), addedField: true }) },
    ]
    const result = loadVersioned(KEY, 1, migrations, () => ({ name: '', addedField: false }))
    expect(result).toEqual({ name: 'old-shape', addedField: true })
  })

  it('chains multiple migrations in version order', () => {
    saveVersioned(KEY, 1, { a: 1 })
    const migrations: Migration<unknown>[] = [
      { version: 1, migrate: (data) => data },
      { version: 2, migrate: (data) => ({ ...(data as { a: number }), b: 2 }) },
      { version: 3, migrate: (data) => ({ ...(data as { a: number; b: number }), c: 3 }) },
    ]
    const result = loadVersioned(KEY, 3, migrations, () => ({}))
    expect(result).toEqual({ a: 1, b: 2, c: 3 })
  })

  it('skips migrations whose version is not newer than the stored envelope', () => {
    saveVersioned(KEY, 2, { a: 1 })
    let ranV1 = false
    const migrations: Migration<unknown>[] = [
      { version: 1, migrate: (data) => { ranV1 = true; return data } },
      { version: 2, migrate: (data) => data },
    ]
    loadVersioned(KEY, 2, migrations, () => ({}))
    expect(ranV1).toBe(false)
  })
})

describe('loadVersioned when no migration reaches the current version', () => {
  it('preserves the original data under a backup key and returns the fallback rather than guessing', () => {
    saveVersioned(KEY, 1, { a: 1 })
    const fallback = { safe: true }
    // currentVersion is 5 but no migration in the list gets there.
    const result = loadVersioned(KEY, 5, [{ version: 2, migrate: (d) => d }], () => fallback)
    expect(result).toEqual(fallback)
    expect(JSON.parse(localStorage.getItem(`${KEY}:backup`)!)).toEqual({ version: 1, data: { a: 1 } })
  })
})
