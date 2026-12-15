// Web Worker that owns the Pyodide runtime. User code runs here, never on the
// main thread: workers have no DOM and no localStorage, so code under test
// can't touch app state, and an infinite loop only freezes this worker -
// which the main thread's watchdog (pythonRunner.ts) terminates and respawns.
import harnessSource from './harness.py?raw'
import harnessTypesSource from './harness_types.py?raw'
import type { SuiteSpec } from './testSuites'

interface PyodideApi {
  runPython: (code: string) => unknown
  globals: { get: (name: string) => (...args: unknown[]) => string }
}

export type WorkerRunRequest =
  | { id: number; kind: 'tests'; code: string; spec: SuiteSpec; tests: unknown[] }
  | { id: number; kind: 'script'; code: string }

export type WorkerMessage =
  | { type: 'ready'; loadMs: number }
  | { type: 'loadError'; message: string }
  | { type: 'result'; id: number; payload: string; runMs: number }
  // Pyodide itself died mid-run (a "fatal error": the JS/WASM stack overflowed
  // or memory was corrupted, e.g. by recursion deeper than the browser stack
  // allows). The runtime is unusable afterwards - the main thread must replace
  // this worker, not reuse it.
  | { type: 'crashed'; id: number; message: string }

const ctx = self as unknown as {
  postMessage: (message: WorkerMessage) => void
  onmessage: ((event: MessageEvent<WorkerRunRequest>) => void) | null
}

// Self-hosted runtime copied to public/pyodide/ by scripts/copy-pyodide.mjs.
// Resolved at runtime (not bundled) so Vite never tries to process Pyodide.
const PYODIDE_BASE = '/pyodide/'

async function boot(): Promise<PyodideApi> {
  const started = performance.now()
  // Absolute (origin-qualified) URL on purpose: in dev, Vite rewrites
  // root-relative dynamic imports to add `?import`, which it then refuses to
  // serve for public/ files. A full URL is left untouched.
  const moduleUrl = new URL(`${PYODIDE_BASE}pyodide.mjs`, self.location.href).href
  const { loadPyodide } = await import(/* @vite-ignore */ moduleUrl)
  const pyodide: PyodideApi = await loadPyodide({ indexURL: PYODIDE_BASE })
  // Same globals, types first: harness.py uses its adapters and validators.
  pyodide.runPython(harnessTypesSource)
  pyodide.runPython(harnessSource)
  ctx.postMessage({ type: 'ready', loadMs: Math.round(performance.now() - started) })
  return pyodide
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

interface HarnessEntryPoints {
  runScript: (code: string) => string
  runSuite: (code: string, specJson: string, testsJson: string) => string
}

// Looked up once after boot: globals.get returns a fresh PyProxy on every
// call, which would leak one per run if fetched inside onmessage.
const harnessReady: Promise<HarnessEntryPoints> = boot().then(
  (pyodide) => ({
    runScript: pyodide.globals.get('run_script'),
    runSuite: pyodide.globals.get('run_suite'),
  }),
  (error: unknown) => {
    ctx.postMessage({ type: 'loadError', message: errorMessage(error) })
    throw error
  },
)

ctx.onmessage = async (event) => {
  const request = event.data
  const started = performance.now()
  // Every request gets a reply - anything escaping here would otherwise
  // leave the main thread waiting until its watchdog misreports a timeout.
  // harness.py catches every Python exception itself and always returns a
  // JSON string, so an exception (or a non-string result) reaching this
  // level means Pyodide's runtime itself is broken - reported as a crash so
  // the worker gets replaced, instead of every later run returning garbage.
  try {
    const harness = await harnessReady
    const payload: unknown =
      request.kind === 'script'
        ? harness.runScript(request.code)
        : harness.runSuite(request.code, JSON.stringify(request.spec), JSON.stringify(request.tests))
    if (typeof payload !== 'string') throw new Error('Python returned no result')
    ctx.postMessage({ type: 'result', id: request.id, payload, runMs: Math.round(performance.now() - started) })
  } catch (error) {
    ctx.postMessage({ type: 'crashed', id: request.id, message: errorMessage(error) })
  }
}
