// Splits src/data/problems.json at build time so the main bundle only carries
// a light index, and each problem's heavy write-up/solution fields ship as
// their own small chunk loaded on demand. problems.json stays the single
// authored source (scripts/build-test-suites.mjs and the tests still read it
// whole) - nothing generated is checked in.
//
//   virtual:problem-index    -> default export: Pick<Problem, index fields>[]
//                               in problems.json order
//   virtual:problem-details  -> default export: { [id]: () => import(detail) }
//   virtual:problem-detail/<id> -> default export: every other field of <id>
//
// Types for these ids live in src/data/virtualProblemData.d.ts.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { PROBLEM_INDEX_FIELDS } from './src/data/problemIndexFields.ts'

const INDEX_ID = 'virtual:problem-index'
const DETAILS_ID = 'virtual:problem-details'
const DETAIL_PREFIX = 'virtual:problem-detail/'
const RESOLVED_PREFIX = '\0'

type RawProblem = Record<string, unknown> & { id: string }

const INDEX_FIELD_SET: ReadonlySet<string> = new Set(PROBLEM_INDEX_FIELDS)

function pick(problem: RawProblem, keep: (field: string) => boolean): Record<string, unknown> {
  return Object.fromEntries(Object.entries(problem).filter(([field]) => keep(field)))
}

export function problemData(): Plugin {
  let problemsPath = ''
  let cached: { list: RawProblem[]; byId: Map<string, RawProblem> } | null = null

  const readProblems = () => {
    if (!cached) {
      const list = JSON.parse(readFileSync(problemsPath, 'utf8')) as RawProblem[]
      cached = { list, byId: new Map(list.map((problem) => [problem.id, problem])) }
    }
    return cached
  }

  return {
    name: 'dsa-prep:problem-data',
    configResolved(config) {
      problemsPath = resolve(config.root, 'src/data/problems.json')
    },
    resolveId(id) {
      if (id === INDEX_ID || id === DETAILS_ID || id.startsWith(DETAIL_PREFIX)) return RESOLVED_PREFIX + id
      return null
    },
    load(resolvedId) {
      if (!resolvedId.startsWith(RESOLVED_PREFIX)) return null
      const id = resolvedId.slice(RESOLVED_PREFIX.length)
      if (id !== INDEX_ID && id !== DETAILS_ID && !id.startsWith(DETAIL_PREFIX)) return null

      this.addWatchFile(problemsPath)
      const { list, byId } = readProblems()

      if (id === INDEX_ID) {
        const index = list.map((problem) => pick(problem, (field) => INDEX_FIELD_SET.has(field)))
        return `export default ${JSON.stringify(index)}`
      }
      if (id === DETAILS_ID) {
        const entries = list.map(
          (problem) => `  ${JSON.stringify(problem.id)}: () => import(${JSON.stringify(DETAIL_PREFIX + problem.id)}),`,
        )
        return `export default {\n${entries.join('\n')}\n}`
      }

      const problemId = id.slice(DETAIL_PREFIX.length)
      const problem = byId.get(problemId)
      if (!problem) this.error(`No problem with id "${problemId}" in ${problemsPath}`)
      return `export default ${JSON.stringify(pick(problem, (field) => !INDEX_FIELD_SET.has(field)))}`
    },
    // Detail chunks would otherwise be named just "<id>", the same as that
    // problem's test-suite chunk - prefix them so dist/ stays readable.
    outputOptions(options) {
      const fallback = options.chunkFileNames ?? 'assets/[name]-[hash].js'
      return {
        ...options,
        chunkFileNames: (chunk) => {
          if (chunk.facadeModuleId?.startsWith(RESOLVED_PREFIX + DETAIL_PREFIX)) return 'assets/problem-[name]-[hash].js'
          return typeof fallback === 'function' ? fallback(chunk) : fallback
        },
      }
    },
    // problems.json isn't imported by app code any more, so Vite's own HMR
    // doesn't know these virtual modules depend on it.
    handleHotUpdate({ file, server }) {
      if (resolve(file) !== problemsPath) return
      cached = null
      for (const module of server.moduleGraph.idToModuleMap.values()) {
        if (module.id?.startsWith(RESOLVED_PREFIX + 'virtual:problem-')) server.moduleGraph.invalidateModule(module)
      }
      server.ws.send({ type: 'full-reload' })
      return []
    },
    watchChange(file) {
      if (resolve(file) === problemsPath) cached = null
    },
  }
}
