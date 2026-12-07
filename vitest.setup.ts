// Node 22+ ships a `globalThis.localStorage` that's a broken stub unless
// started with `--localstorage-file <path>` (see the `--localstorage-file`
// warning it prints otherwise) - and it shadows jsdom's working
// implementation since the property already exists on the global before
// jsdom's environment installs its own. Replace it with a plain in-memory
// Storage so versionedStorage's localStorage calls behave like a real
// browser in every test worker.
class MemoryStorage implements Storage {
  private store = new Map<string, string>()

  get length(): number {
    return this.store.size
  }

  clear(): void {
    this.store.clear()
  }

  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null
  }

  removeItem(key: string): void {
    this.store.delete(key)
  }

  setItem(key: string, value: string): void {
    this.store.set(key, String(value))
  }
}

Object.defineProperty(globalThis, 'localStorage', {
  value: new MemoryStorage(),
  writable: true,
  configurable: true,
})
