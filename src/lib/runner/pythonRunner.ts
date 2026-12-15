// Main-thread side of the Python runner: owns the worker, and a watchdog that
// terminates and respawns it when a run exceeds the time limit (infinite
// loops, runaway recursion/memory). Killing the worker is the only reliable
// way to stop synchronous Python without cross-origin-isolation headers.
//
// One runner for the whole app (getPythonRunner), created lazily the first
// time the Solve tab mounts and never disposed - so the ~1s Pyodide boot is
// paid once per page load, not on every problem or tab switch.
import type { WorkerMessage, WorkerRunRequest } from './pythonWorker'

export interface TestCase {
  args: unknown[]
  expected: unknown
}

export interface TestResult {
  status: 'pass' | 'fail' | 'error'
  got: unknown
  stdout: string
  error: string | null
  errorLine: number | null
  ms: number
}

export interface ScriptResult {
  stdout: string
  error: string | null
  errorLine: number | null
  ms: number
}

export type RunOutcome =
  | { kind: 'results'; results: TestResult[]; runMs: number }
  | { kind: 'script'; result: ScriptResult }
  // stdout: what the file printed while loading, before the error stopped it.
  | { kind: 'setupError'; message: string; errorLine: number | null; stdout: string }
  | { kind: 'timeout'; limitMs: number }
  // Pyodide's runtime died during the run (see WorkerMessage 'crashed') -
  // the worker has already been replaced by the time this is reported.
  | { kind: 'crash'; message: string }
  | { kind: 'loadError'; message: string }

export type RunnerStatus = { state: 'loading' } | { state: 'ready'; loadMs: number } | { state: 'failed'; message: string }

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
export type RunRequest = DistributiveOmit<WorkerRunRequest, 'id'>

interface PendingRun {
  resolve: (outcome: RunOutcome) => void
  timer: ReturnType<typeof setTimeout>
}

export class PythonRunner {
  private worker: Worker | null = null
  private nextId = 1
  private runTicket = 0
  private pending = new Map<number, PendingRun>()
  private status: RunnerStatus = { state: 'loading' }
  private listeners = new Set<() => void>()

  constructor() {
    this.spawn()
  }

  // useSyncExternalStore contract: stable subscribe + snapshot getter.
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getStatus = (): RunnerStatus => this.status

  private setStatus(status: RunnerStatus): void {
    this.status = status
    for (const listener of this.listeners) listener()
  }

  private spawn(): void {
    this.setStatus({ state: 'loading' })
    const worker = new Worker(new URL('./pythonWorker.ts', import.meta.url), { type: 'module' })
    // Events from a worker already replaced (terminated after a crash or
    // cancel) are ignored, so a late error from it can't mark the new,
    // still-loading worker as failed.
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      if (worker === this.worker) this.handleMessage(event.data)
    }
    // While loading, an uncaught worker error means Python never started
    // (show "failed" + Retry). Once ready, it means the runtime died - e.g. a
    // WebAssembly "memory access out of bounds" trap - so treat it like a
    // reported crash: end any run in progress and start a fresh worker.
    worker.onerror = (event) => {
      if (worker !== this.worker) return
      const message = event.message || 'Python worker error'
      if (this.status.state === 'ready') this.crash(message)
      else this.fail(message)
    }
    this.worker = worker
  }

  private crash(message: string): void {
    this.worker?.terminate()
    this.settleAll({ kind: 'crash', message })
    this.spawn()
  }

  private fail(message: string): void {
    this.setStatus({ state: 'failed', message })
    this.settleAll({ kind: 'loadError', message })
    this.notifyReadyWaiters(false)
  }

  private handleMessage(message: WorkerMessage): void {
    if (message.type === 'ready') {
      this.setStatus({ state: 'ready', loadMs: message.loadMs })
      this.notifyReadyWaiters(true)
      return
    }
    if (message.type === 'loadError') {
      this.fail(message.message)
      return
    }
    if (message.type === 'crashed') {
      this.crash(message.message)
      return
    }
    const run = this.pending.get(message.id)
    if (!run) return
    clearTimeout(run.timer)
    this.pending.delete(message.id)
    // Never let a malformed payload leave the promise unsettled - that would
    // strand the UI on "Running..." with no timer left to rescue it.
    try {
      run.resolve(parsePayload(message.payload, message.runMs))
    } catch (error) {
      run.resolve({ kind: 'setupError', message: `Could not read the result: ${String(error)}`, errorLine: null, stdout: '' })
    }
  }

  private settleAll(outcome: RunOutcome): void {
    for (const run of this.pending.values()) {
      clearTimeout(run.timer)
      run.resolve(outcome)
    }
    this.pending.clear()
  }

  private readyWaiters: ((isReady: boolean) => void)[] = []

  private notifyReadyWaiters(isReady: boolean): void {
    const waiters = this.readyWaiters
    this.readyWaiters = []
    for (const waiter of waiters) waiter(isReady)
  }

  private whenReady(): Promise<boolean> {
    if (this.status.state === 'ready') return Promise.resolve(true)
    if (this.status.state === 'failed') return Promise.resolve(false)
    return new Promise((resolve) => this.readyWaiters.push(resolve))
  }

  // One run at a time: a new run cancels any still in flight (e.g. one left
  // running by a workspace that has since closed), so it can never queue
  // behind - and then be killed by - a stale run's watchdog. The time limit
  // only starts once Python is ready, so it measures the user's code, never a
  // cold start or a post-timeout respawn.
  async run(request: RunRequest, limitMs: number): Promise<RunOutcome> {
    if (this.status.state === 'failed') this.retry()
    this.cancel()
    // A run still waiting for Python isn't in `pending` yet, so cancel()
    // can't kill it - the ticket lets a newer run() or cancel() supersede it
    // before it ever posts to the worker.
    const ticket = ++this.runTicket
    const isReady = await this.whenReady()
    if (ticket !== this.runTicket) return { kind: 'loadError', message: 'Run cancelled' }
    if (!isReady) {
      return { kind: 'loadError', message: this.status.state === 'failed' ? this.status.message : 'Python is not available' }
    }
    const id = this.nextId++
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        this.restart()
        resolve({ kind: 'timeout', limitMs })
      }, limitMs)
      this.pending.set(id, { resolve, timer })
      this.worker?.postMessage({ ...request, id })
    })
  }

  // Abandons any in-flight run by replacing the worker - the only way to stop
  // synchronous Python - and any run still waiting for Python to be ready.
  cancel(): void {
    this.runTicket++
    if (this.pending.size > 0) this.restart()
  }

  // Starts a fresh worker after a failed load (e.g. a flaky network while
  // downloading Pyodide), without needing a page reload.
  retry(): void {
    if (this.status.state === 'failed') this.restart()
  }

  private restart(): void {
    this.worker?.terminate()
    this.settleAll({ kind: 'loadError', message: 'Run cancelled' })
    this.spawn()
  }
}

let sharedRunner: PythonRunner | null = null

export function getPythonRunner(): PythonRunner {
  sharedRunner ??= new PythonRunner()
  return sharedRunner
}

interface RawPayload {
  results?: TestResult[]
  script?: ScriptResult
  setupError?: string
  errorLine?: number | null
  stdout?: string
}

export function parsePayload(payload: string, runMs: number): RunOutcome {
  const parsed = JSON.parse(payload) as RawPayload
  if (parsed.setupError !== undefined) {
    return { kind: 'setupError', message: parsed.setupError, errorLine: parsed.errorLine ?? null, stdout: parsed.stdout ?? '' }
  }
  if (parsed.script) return { kind: 'script', result: parsed.script }
  return { kind: 'results', results: parsed.results ?? [], runMs }
}
