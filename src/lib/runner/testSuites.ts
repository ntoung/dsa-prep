// Per-problem test suites live in src/data/tests/<problem-id>.json. Loaded via
// import.meta.glob (not fetched from public/) so Vite emits each file as its
// own hashed chunk, downloaded only when that problem is opened - and so the
// set of problems that have tests is known at build time, with no separate
// manifest to keep in sync.
import type { TestCase } from './pythonRunner'

// How a returned value is compared to `expected` (see harness.py _matches):
// exact - plain equality; unordered - top-level list order doesn't matter;
// unordered-deep - neither the outer list's nor each inner list's order does;
// float - numbers within a 1e-5 relative tolerance; validator - a named check
// in harness_types.py VALIDATORS, for problems with several correct answers.
export type CompareMode = 'exact' | 'unordered' | 'unordered-deep' | 'float' | 'validator'

// LeetCode-notation adapters in harness_types.py (build_args / serialize_value).
export type ValueType =
  | 'ListNode'
  | 'ListNode[]'
  | 'CycleListNode'
  | 'TreeNode'
  | 'TreeNodeRef'
  | 'TreeNodeVal'
  | 'RandomListNode'
  | 'GraphNode'

// Everything about a suite except its test cases - what the harness needs to
// know to call the code and grade a result. Full format: src/data/tests/README.md.
export interface SuiteSpec {
  // function: call entryPoint(*args). design: LeetCode's operations format,
  // entryPoint is the class. compose: entryPoint is a list of functions,
  // chained (e.g. decode(encode(x))).
  kind?: 'function' | 'design' | 'compose'
  entryPoint: string | string[]
  compare?: CompareMode
  validator?: string
  // One entry per argument; null (or missing) = plain JSON value.
  argTypes?: (ValueType | null)[]
  returnType?: ValueType | null
  // For in-place problems: the result is this argument after the call.
  inPlaceArg?: number
}

export interface TestSuite extends SuiteSpec {
  // Shown in the description and run by Run; Submit runs examples + tests.
  examples: TestCase[]
  tests: TestCase[]
}

export function suiteSpec({ examples: _examples, tests: _tests, ...spec }: TestSuite): SuiteSpec {
  return spec
}

const suiteLoaders = import.meta.glob<TestSuite>('../../data/tests/*.json', { import: 'default' })

function problemIdFromPath(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1, -'.json'.length)
}

const loadersById = new Map(Object.entries(suiteLoaders).map(([path, load]) => [problemIdFromPath(path), load]))

export const TESTED_PROBLEM_IDS: ReadonlySet<string> = new Set(loadersById.keys())

export async function loadTestSuite(problemId: string): Promise<TestSuite | null> {
  const load = loadersById.get(problemId)
  return load ? load() : null
}
