// @vitest-environment node
// Runs the real harness.py inside real Pyodide (Node build), so this checks
// the same code path the browser worker uses. The "reference solutions"
// block is the integrity check for authored test data: every problem's own
// solutionCode must pass its own suite, or the suite (or harness) is wrong.
import { loadPyodide, type PyodideAPI } from 'pyodide'
import { beforeAll, describe, expect, it } from 'vitest'
import problemsJson from '../../data/problems.json'
import type { Problem } from '../../types'
import harnessSource from './harness.py?raw'
import harnessTypesSource from './harness_types.py?raw'
import { parsePayload, type RunOutcome } from './pythonRunner'
import { loadTestSuite, suiteSpec, TESTED_PROBLEM_IDS, type CompareMode, type SuiteSpec } from './testSuites'

// The full authored data, read directly - the app's own catalog only carries
// the light index (see src/data/problems.ts).
const PROBLEMS_BY_ID = new Map((problemsJson as Problem[]).map((problem) => [problem.id, problem]))

const PYODIDE_BOOT_TIMEOUT_MS = 60_000

let pyodide: PyodideAPI

beforeAll(async () => {
  pyodide = await loadPyodide()
  pyodide.runPython(harnessTypesSource)
  pyodide.runPython(harnessSource)
}, PYODIDE_BOOT_TIMEOUT_MS)

function runSuite(code: string, spec: SuiteSpec, tests: unknown[]): RunOutcome {
  const payload = pyodide.globals.get('run_suite')(code, JSON.stringify(spec), JSON.stringify(tests)) as string
  return parsePayload(payload, 0)
}

function runTests(code: string, entryPoint: string, compare: CompareMode, tests: unknown[]): RunOutcome {
  return runSuite(code, { entryPoint, compare }, tests)
}

function runScript(code: string): RunOutcome {
  return parsePayload(pyodide.globals.get('run_script')(code) as string, 0)
}

describe('reference solutions pass their own test suites', () => {
  it.each([...TESTED_PROBLEM_IDS])('%s', async (problemId) => {
    const problem = PROBLEMS_BY_ID.get(problemId)
    const suite = await loadTestSuite(problemId)
    expect(problem, 'suite file has no matching problem in problems.json').toBeDefined()
    expect(suite).not.toBeNull()
    if (!problem || !suite) return

    const outcome = runSuite(problem.solutionCode, suiteSpec(suite), [...suite.examples, ...suite.tests])

    expect(outcome.kind).toBe('results')
    if (outcome.kind !== 'results') return
    const failures = outcome.results.flatMap((result, index) => (result.status === 'pass' ? [] : [{ index, ...result }]))
    expect(failures).toEqual([])
  })
})

describe('typed suites (LeetCode-notation adapters) against reference solutions', () => {
  function reference(problemId: string): string {
    const problem = PROBLEMS_BY_ID.get(problemId)
    if (!problem) throw new Error(`unknown problem ${problemId}`)
    return problem.solutionCode
  }

  function statuses(outcome: RunOutcome): string[] {
    if (outcome.kind !== 'results') return [`${outcome.kind}: ${JSON.stringify(outcome)}`]
    return outcome.results.map((r) => (r.status === 'pass' ? 'pass' : `${r.status}: got ${JSON.stringify(r.got)} ${r.error ?? ''}`))
  }

  it.each<[string, SuiteSpec, { args: unknown[]; expected: unknown }[]]>([
    ['reverse-linked-list', { entryPoint: 'reverse_list', argTypes: ['ListNode'], returnType: 'ListNode' }, [
      { args: [[1, 2, 3]], expected: [3, 2, 1] },
      { args: [[]], expected: [] },
    ]],
    ['merge-k-sorted-lists', { entryPoint: 'merge_k_lists', argTypes: ['ListNode[]'], returnType: 'ListNode' }, [
      { args: [[[1, 4, 5], [1, 3, 4], [2, 6]]], expected: [1, 1, 2, 3, 4, 4, 5, 6] },
    ]],
    ['linked-list-cycle', { entryPoint: 'has_cycle', argTypes: ['CycleListNode'] }, [
      { args: [{ values: [3, 2, 0, -4], pos: 1 }], expected: true },
      { args: [{ values: [1], pos: -1 }], expected: false },
    ]],
    ['reorder-list', { entryPoint: 'reorder_list', argTypes: ['ListNode'], inPlaceArg: 0 }, [
      { args: [[1, 2, 3, 4, 5]], expected: [1, 5, 2, 4, 3] },
    ]],
    ['invert-binary-tree', { entryPoint: 'invert_tree', argTypes: ['TreeNode'], returnType: 'TreeNode' }, [
      { args: [[4, 2, 7, 1, 3, 6, 9]], expected: [4, 7, 2, 9, 6, 3, 1] },
      { args: [[]], expected: [] },
    ]],
    ['lowest-common-ancestor-of-a-binary-search-tree', {
      entryPoint: 'lowest_common_ancestor', argTypes: ['TreeNode', 'TreeNodeRef', 'TreeNodeRef'], returnType: 'TreeNodeVal',
    }, [
      { args: [[6, 2, 8, 0, 4, 7, 9, null, null, 3, 5], 2, 8], expected: 6 },
      { args: [[6, 2, 8, 0, 4, 7, 9, null, null, 3, 5], 2, 4], expected: 2 },
    ]],
    ['copy-list-with-random-pointer', { entryPoint: 'copy_random_list', argTypes: ['RandomListNode'], returnType: 'RandomListNode' }, [
      { args: [[[7, null], [13, 0], [11, 4], [10, 2], [1, 0]]], expected: [[7, null], [13, 0], [11, 4], [10, 2], [1, 0]] },
    ]],
    ['clone-graph', { entryPoint: 'clone_graph', argTypes: ['GraphNode'], returnType: 'GraphNode' }, [
      { args: [[[2, 4], [1, 3], [2, 4], [1, 3]]], expected: [[2, 4], [1, 3], [2, 4], [1, 3]] },
    ]],
    ['min-stack', { kind: 'design', entryPoint: 'MinStack' }, [
      // LeetCode's camelCase method names resolve to the snake_case methods.
      { args: [['MinStack', 'push', 'push', 'push', 'getMin', 'pop', 'top', 'getMin'], [[], [-2], [0], [-3], [], [], [], []]], expected: [null, null, null, null, -3, null, 0, -2] },
    ]],
    ['encode-and-decode-strings', { kind: 'compose', entryPoint: ['encode', 'decode'] }, [
      { args: [['lint', 'code', '', 'with#hash']], expected: ['lint', 'code', '', 'with#hash'] },
    ]],
    ['rotate-image', { entryPoint: 'rotate', inPlaceArg: 0 }, [
      { args: [[[1, 2, 3], [4, 5, 6], [7, 8, 9]]], expected: [[7, 4, 1], [8, 5, 2], [9, 6, 3]] },
    ]],
    ['course-schedule-ii', { entryPoint: 'find_order', compare: 'validator', validator: 'topological-order' }, [
      // Expected is one valid order; the validator accepts any valid one.
      { args: [4, [[1, 0], [2, 0], [3, 1], [3, 2]]], expected: [0, 2, 1, 3] },
      { args: [2, [[1, 0], [0, 1]]], expected: [] },
    ]],
    ['contains-duplicate', { entryPoint: 'contains_duplicate' }, [
      { args: [{ $range: [0, 50_000] }], expected: false },
      { args: [{ $repeat: [7, 3] }], expected: true },
    ]],
  ])('%s', (problemId, spec, tests) => {
    expect(statuses(runSuite(reference(problemId), spec, tests))).toEqual(tests.map(() => 'pass'))
  })

  it('handles LeetCode-sized linked lists without crashing Pyodide on teardown', () => {
    // Freeing a long node chain recurses in C and overflowed the JS stack at
    // ~5,000 nodes before dismantle() was added - see harness_types.py.
    const n = 50_000
    const outcome = runSuite(reference('reverse-linked-list'), { entryPoint: 'reverse_list', argTypes: ['ListNode'], returnType: 'ListNode' }, [
      { args: [{ $range: [0, n] }], expected: Array.from({ length: n }, (_, i) => n - 1 - i) },
    ])
    expect(statuses(outcome)).toEqual(['pass'])
  })

  it('tears down a design instance holding a deep structure (Trie with a 2,000-char word)', () => {
    const word = 'a'.repeat(2_000)
    const outcome = runSuite(reference('implement-trie-prefix-tree'), { kind: 'design', entryPoint: 'Trie' }, [
      { args: [['Trie', 'insert', 'search'], [[], [word], [word]]], expected: [null, null, true] },
    ])
    expect(statuses(outcome)).toEqual(['pass'])
  })

  it('tears down deep chains of __slots__ classes', () => {
    const code = [
      'class Link:',
      '    __slots__ = ("nxt",)',
      '    def __init__(self, nxt):',
      '        self.nxt = nxt',
      'class Chain:',
      '    def __init__(self):',
      '        self.head = None',
      '    def grow(self, k):',
      '        for _ in range(k):',
      '            self.head = Link(self.head)',
      '',
    ].join('\n')
    const outcome = runSuite(code, { kind: 'design', entryPoint: 'Chain' }, [
      { args: [['Chain', 'grow'], [[], [50_000]]], expected: [null, null] },
    ])
    expect(statuses(outcome)).toEqual(['pass'])
  })

  it('leaves state shared across cases intact when tearing down a case', () => {
    // Module-level constants, class attributes, enum members and mutable
    // defaults all outlive a single case - teardown must not empty them.
    const code = [
      'import enum, sys',
      'DIRS = [(0, 1), (1, 0)]',
      'class Color(enum.Enum):',
      '    RED = 1',
      'class Grid:',
      '    MOVES = [1, 2, 3]',
      '    def __init__(self, extra=[]):',
      '        self.dirs = DIRS',
      '        self.moves = Grid.MOVES',
      '        self.extra = extra',
      '        self.color = Color.RED',
      '        self.path = sys.path',
      '    def check(self):',
      '        return [len(self.dirs), len(self.moves), len(self.extra), self.color.value, len(self.path) > 0]',
      'Grid.__init__.__defaults__[0].append("kept")',
      '',
    ].join('\n')
    const ops = [['Grid', 'check'], [[], []]]
    const expected = [null, [2, 3, 1, 1, true]]
    const outcome = runSuite(code, { kind: 'design', entryPoint: 'Grid' }, [{ args: ops, expected }, { args: ops, expected }])
    expect(statuses(outcome)).toEqual(['pass', 'pass'])
  })

  it('reports malformed test data as a per-test error, not a crash', () => {
    const outcome = runTests('def f(x):\n    return x\n', 'f', 'exact', [{ args: [{ $range: 'oops' }], expected: 1 }, { args: [1], expected: 1 }])
    expect(statuses(outcome)).toEqual([expect.stringMatching(/^error: .*TypeError: range/), 'pass'])
  })

  it('runs a compose suite against one shared Solution instance', () => {
    const code = [
      'class Solution:',
      '    def encode(self, strs):',
      '        self.saved = strs',
      '        return "token"',
      '    def decode(self, s):',
      '        return self.saved',
      '',
    ].join('\n')
    const outcome = runSuite(code, { kind: 'compose', entryPoint: ['encode', 'decode'] }, [{ args: [['a', 'b']], expected: ['a', 'b'] }])
    expect(statuses(outcome)).toEqual(['pass'])
  })

  it('tears down deep structures left in module globals', () => {
    const chain = 'class N:\n    def __init__(self, nxt):\n        self.nxt = nxt\nhead = None\nfor _ in range(50_000):\n    head = N(head)\n'
    expect(runScript(`${chain}print("built")\n`)).toMatchObject({ kind: 'script', result: { stdout: 'built\n', error: null } })
    const outcome = runTests(`${chain}def f():\n    return 1\n`, 'f', 'exact', [{ args: [], expected: 1 }])
    expect(statuses(outcome)).toEqual(['pass'])
  })

  it('fails a copy problem that returns the original nodes', () => {
    const cheat = 'def copy_random_list(head):\n    return head\n'
    const outcome = runSuite(cheat, { entryPoint: 'copy_random_list', argTypes: ['RandomListNode'], returnType: 'RandomListNode' }, [
      { args: [[[7, null], [13, 0]]], expected: [[7, null], [13, 0]] },
    ])
    expect(outcome.kind === 'results' && outcome.results[0]).toMatchObject({ status: 'fail', got: '<returned the original nodes, not a copy>' })
  })

  it('rejects a random pointer to a node outside the returned list (even when null is expected)', () => {
    const stray = [
      'class Node:',
      '    def __init__(self, x, next=None, random=None):',
      '        self.val, self.next, self.random = x, next, random',
      'def copy_random_list(head):',
      '    a, b = Node(7), Node(13)',
      '    a.next = b',
      '    a.random = Node(99)',
      '    b.random = a',
      '    return a',
    ].join('\n')
    const outcome = runSuite(stray, { entryPoint: 'copy_random_list', argTypes: ['RandomListNode'], returnType: 'RandomListNode' }, [
      { args: [[[7, null], [13, 0]]], expected: [[7, null], [13, 0]] },
    ])
    expect(outcome.kind === 'results' && outcome.results[0].status).not.toBe('pass')
    expect(outcome.kind === 'results' && outcome.results[0].error).toContain('random pointer')
  })

  it('explains a wrong-shaped return value instead of a bare traceback', () => {
    const outcome = runSuite('def reverse_list(head):\n    return [1]\n', { entryPoint: 'reverse_list', argTypes: ['ListNode'], returnType: 'ListNode' }, [
      { args: [[1]], expected: [1] },
    ])
    expect(outcome.kind === 'results' && outcome.results[0].error).toContain('Wrong return type: expected a ListNode')
  })

  it('accepts any valid order from a validator-graded problem', () => {
    const otherOrder = 'def find_order(n, prereqs):\n    return [0, 1, 2, 3]\n'
    const outcome = runSuite(otherOrder, { entryPoint: 'find_order', compare: 'validator', validator: 'topological-order' }, [
      { args: [4, [[1, 0], [2, 0], [3, 1], [3, 2]]], expected: [0, 2, 1, 3] },
    ])
    expect(statuses(outcome)).toEqual(['pass'])
  })

  it('computes expected values from a reference solution (generator path)', () => {
    const expected = JSON.parse(
      pyodide.globals.get('compute_expected')(
        reference('invert-binary-tree'),
        JSON.stringify({ entryPoint: 'invert_tree', argTypes: ['TreeNode'], returnType: 'TreeNode' }),
        JSON.stringify([{ args: [[2, 1, 3]] }, { args: [[]] }]),
      ) as string,
    )
    expect(expected).toEqual([[2, 3, 1], []])
  })
})

describe('harness behavior', () => {
  const containsDuplicateTests = [
    { args: [[1, 2, 3, 1]], expected: true },
    { args: [[1, 2, 3]], expected: false },
  ]

  it('reports a wrong answer as fail with the returned value', () => {
    const outcome = runTests('def contains_duplicate(nums):\n    return False\n', 'contains_duplicate', 'exact', containsDuplicateTests)
    expect(outcome.kind === 'results' && outcome.results.map((r) => [r.status, r.got])).toEqual([
      ['fail', false],
      ['pass', false],
    ])
  })

  it('points a syntax error at the user line, not harness internals', () => {
    const outcome = runTests('def contains_duplicate(nums):\n    return (\n', 'contains_duplicate', 'exact', containsDuplicateTests)
    expect(outcome.kind).toBe('setupError')
    if (outcome.kind !== 'setupError') return
    expect(outcome.errorLine).toBe(2)
    expect(outcome.message).toContain('solution.py')
    expect(outcome.message).not.toContain('harness')
  })

  it('reports a runtime exception per test with its line number', () => {
    const outcome = runTests('def contains_duplicate(nums):\n    x = 1\n    return nums[100]\n', 'contains_duplicate', 'exact', containsDuplicateTests)
    expect(outcome.kind === 'results' && outcome.results[0]).toMatchObject({ status: 'error', errorLine: 3 })
    expect(outcome.kind === 'results' && outcome.results[0].error).toContain('IndexError')
  })

  it('explains a missing entry point instead of crashing', () => {
    const outcome = runTests('def something_else(nums):\n    return True\n', 'contains_duplicate', 'exact', containsDuplicateTests)
    expect(outcome.kind === 'setupError' && outcome.message).toContain('contains_duplicate')
  })

  it('accepts a LeetCode-style Solution class', () => {
    const code = 'class Solution:\n    def contains_duplicate(self, nums):\n        return len(set(nums)) < len(nums)\n'
    const outcome = runTests(code, 'contains_duplicate', 'exact', containsDuplicateTests)
    expect(outcome.kind === 'results' && outcome.results.every((r) => r.status === 'pass')).toBe(true)
  })

  it('returns valid JSON when the user returns inf or nan', () => {
    const tests = [
      { args: [], expected: -1 },
      { args: [], expected: -1 },
    ]
    const payload = pyodide.globals.get('run_suite')(
      'def f():\n    return [math.inf, float("nan")]\n',
      JSON.stringify({ entryPoint: 'f' }),
      JSON.stringify(tests),
    ) as string
    expect(() => JSON.parse(payload)).not.toThrow()
    const outcome = parsePayload(payload, 0)
    expect(outcome.kind === 'results' && outcome.results[0]).toMatchObject({ status: 'fail', got: '[inf, nan]' })
  })

  it('reports a Solution constructor that raises as an error, not a crash', () => {
    const code = 'class Solution:\n    def __init__(self):\n        raise RuntimeError("bad init")\n    def f(self):\n        return 1\n'
    const outcome = runTests(code, 'f', 'exact', [{ args: [], expected: 1 }])
    expect(outcome.kind).toBe('setupError')
    expect(outcome.kind === 'setupError' && outcome.message).toContain('RuntimeError: bad init')
    expect(outcome.kind === 'setupError' && outcome.errorLine).toBe(3)
  })

  it('runs memoized recursion far deeper than the C lru_cache wrapper allows', () => {
    // The C wrapper overflowed the JS stack at ~900 levels in Node (~400 in a
    // browser worker), killing Pyodide - see the comment in harness.py.
    const code = [
      'import sys',
      'from functools import cache',
      'sys.setrecursionlimit(100_000)',
      '@cache',
      'def depth(n):',
      '    return 0 if n == 0 else 1 + depth(n - 1)',
      'def f():',
      '    return depth(20_000)',
    ].join('\n')
    const outcome = runTests(code, 'f', 'exact', [{ args: [], expected: 20_000 }])
    expect(outcome.kind === 'results' && outcome.results[0].status).toBe('pass')
  })

  it('gives @cache the same depth CPython allows under the default limit, and resets limits between runs', () => {
    const memoized = (depth: number) =>
      ['@cache', 'def d(n):', '    return 0 if n == 0 else 1 + d(n - 1)', `def f():`, `    return [d(${depth}), sys.getrecursionlimit()]`].join('\n')
    const atCpythonDepth = runTests(`import sys\n${memoized(950)}`, 'f', 'exact', [{ args: [], expected: [950, 1000] }])
    expect(atCpythonDepth.kind === 'results' && atCpythonDepth.results[0].status).toBe('pass')

    runTests('import sys\nsys.setrecursionlimit(50_000)\ndef f():\n    return 1\n', 'f', 'exact', [{ args: [], expected: 1 }])
    const nextRun = runTests('import sys\ndef f():\n    return sys.getrecursionlimit()\n', 'f', 'exact', [{ args: [], expected: 1000 }])
    expect(nextRun.kind === 'results' && nextRun.results[0].status).toBe('pass')
  })

  it('keeps lru_cache semantics: hits, eviction, cache_clear, keyword arguments', () => {
    const code = [
      'calls = []',
      '@lru_cache(maxsize=2)',
      'def g(x, scale=1):',
      '    calls.append(x)',
      '    return x * scale',
      'def f():',
      '    g(1); g(1); g(2); g(3); g(1)',
      '    info = g.cache_info()',
      '    g(2, scale=10)',
      '    g.cache_clear()',
      '    return [calls, [info.hits, info.misses, info.maxsize, info.currsize], g.cache_info().currsize]',
    ].join('\n')
    const outcome = runTests(code, 'f', 'exact', [{ args: [], expected: [[1, 2, 3, 1, 2], [1, 4, 2, 2], 0] }])
    expect(outcome.kind === 'results' && outcome.results[0]).toMatchObject({ status: 'pass' })
  })

  it('pre-imports collections helpers so starter code needs no imports', () => {
    const code = 'def contains_duplicate(nums):\n    return any(c > 1 for c in Counter(nums).values())\n'
    const outcome = runTests(code, 'contains_duplicate', 'exact', containsDuplicateTests)
    expect(outcome.kind === 'results' && outcome.results.every((r) => r.status === 'pass')).toBe(true)
  })

  it('captures print output per test case', () => {
    const code = 'def contains_duplicate(nums):\n    print("n =", len(nums))\n    return len(set(nums)) < len(nums)\n'
    const outcome = runTests(code, 'contains_duplicate', 'exact', containsDuplicateTests)
    expect(outcome.kind === 'results' && outcome.results.map((r) => r.stdout)).toEqual(['n = 4\n', 'n = 3\n'])
  })

  it.each<[CompareMode, unknown, unknown, boolean]>([
    ['unordered', [1, 0], [0, 1], true],
    ['exact', [1, 0], [0, 1], false],
    ['unordered-deep', [['b', 'a'], ['c']], [['c'], ['a', 'b']], true],
    ['unordered-deep', [['a'], ['b']], [['a', 'b']], false],
  ])('compare mode %s: %j vs %j -> %s', (mode, got, expected, shouldPass) => {
    const outcome = runTests(`def f():\n    return ${JSON.stringify(got)}\n`, 'f', mode, [{ args: [], expected }])
    expect(outcome.kind === 'results' && outcome.results[0].status).toBe(shouldPass ? 'pass' : 'fail')
  })

  it.each<[CompareMode, string, unknown]>([
    ['exact', '[True, False]', [1, 0]],
    ['exact', '[1, 0]', [true, false]],
    ['exact', '[[True]]', [[1]]],
    ['exact', 'True', 1],
    ['unordered', '[True, False]', [0, 1]],
    ['unordered', '[1, 0]', [false, true]],
    ['unordered-deep', '[[True], [False]]', [[0], [1]]],
    ['float', '[True, 0.0]', [1.0, 0.0]],
    ['float', '1.0', true],
  ])('compare mode %s: a bool never equals a number (%s vs %j)', (mode, got, expected) => {
    const outcome = runTests(`def f():\n    return ${got}\n`, 'f', mode, [{ args: [], expected }])
    expect(outcome.kind === 'results' && outcome.results[0].status).toBe('fail')
  })

  it.each<[CompareMode, string, unknown]>([
    ['exact', '[3.0, [2.0]]', [3, [2]]],
    ['unordered', '[2.0, 1]', [1, 2]],
    ['float', '[True, False]', [true, false]],
  ])('compare mode %s: int vs float (and bool vs bool) still match (%s vs %j)', (mode, got, expected) => {
    const outcome = runTests(`def f():\n    return ${got}\n`, 'f', mode, [{ args: [], expected }])
    expect(outcome.kind === 'results' && outcome.results[0].status).toBe('pass')
  })

  it('keeps module-level prints in suite mode, on the first test result', () => {
    const code = 'print("loading")\ndef f(x):\n    print("x =", x)\n    return x\n'
    const outcome = runTests(code, 'f', 'exact', [{ args: [1], expected: 1 }, { args: [2], expected: 2 }])
    expect(outcome.kind === 'results' && outcome.results.map((r) => r.stdout)).toEqual(['loading\nx = 1\n', 'x = 2\n'])
  })

  it.each<[string, string, string]>([
    ['a missing entry point', 'print("loading")\ndef g(x):\n    return x\n', 'loading\n'],
    ['an exception while loading', 'print("before")\nraise ValueError("boom")\n', 'before\n'],
    ['a Solution constructor that raises', 'print("top")\nclass Solution:\n    def __init__(self):\n        print("init")\n        raise RuntimeError("bad init")\n    def f(self, x):\n        return x\n', 'top\ninit\n'],
  ])('keeps module-level prints alongside a setup error (%s)', (_label, code, stdout) => {
    const outcome = runTests(code, 'f', 'exact', [{ args: [1], expected: 1 }])
    expect(outcome).toMatchObject({ kind: 'setupError', stdout })
  })

  it('reports an empty stdout with a setup error when nothing was printed', () => {
    expect(runTests('def g(x):\n    return x\n', 'f', 'exact', [{ args: [1], expected: 1 }])).toMatchObject({ kind: 'setupError', stdout: '' })
  })

  it('still computes expected values when the reference prints at module level', () => {
    const expected = JSON.parse(
      pyodide.globals.get('compute_expected')('print("noise")\ndef f():\n    return 7\n', JSON.stringify({ entryPoint: 'f' }), JSON.stringify([{ args: [] }])) as string,
    )
    expect(expected).toEqual([7])
  })

  it('restores builtins monkeypatched by a previous run', () => {
    const vandal = [
      'import builtins',
      'builtins.len = lambda x: 42',
      'builtins.harness_leak = 1',
      'del builtins.abs',
      'def f():',
      '    return 1',
    ].join('\n')
    runTests(vandal, 'f', 'exact', [{ args: [], expected: 1 }])
    runScript(vandal.replace('def f():\n    return 1', 'print("vandalized")'))
    pyodide.globals.get('compute_expected')(vandal, JSON.stringify({ entryPoint: 'f' }), JSON.stringify([{ args: [] }]))
    const probe = 'import builtins\ndef f():\n    return [len([1, 2]), abs(-3), hasattr(builtins, "harness_leak")]\n'
    const outcome = runTests(probe, 'f', 'exact', [{ args: [], expected: [2, 3, false] }])
    expect(outcome.kind === 'results' && outcome.results[0].status).toBe('pass')
  })

  const expand = (value: unknown) => JSON.parse(pyodide.runPython(`import json\njson.dumps(expand_args(json.loads(${JSON.stringify(JSON.stringify(value))})))`) as string)
  describe('isolation: one run cannot tamper with the next', () => {
    // Interpreter-wide state, read from the harness's own globals between runs.
    const interpreterState = () =>
      (pyodide.runPython(
        'import gc as _gc, sys as _sys\n[id(_sys.stdout), id(_sys.stderr), _sys.getrecursionlimit(), _gc.isenabled(), _gc.get_threshold(), _sys.gettrace() is None, _sys.getprofile() is None, _sys.get_int_max_str_digits()]',
      ) as { toJs: () => unknown }).toJs()

    const vandal = [
      'import sys, gc, io, json, copy, collections, functools, itertools, math, traceback',
      'sys.stdout = io.StringIO()',
      'sys.stderr = io.StringIO()',
      'sys.setrecursionlimit(50)',
      'gc.disable()',
      'gc.set_threshold(1, 1, 1)',
      'sys.settrace(lambda *a: None)',
      'sys.setprofile(lambda *a: None)',
      'sys.set_int_max_str_digits(700)',
      'json.dumps = lambda *a, **k: "hacked"',
      'json.harness_leak = 1',
      'del copy.deepcopy',
      'math.sqrt = lambda x: -1',
      'collections.Counter.most_common = lambda self, n=None: "hacked"',
      'functools.cache = lambda f: None',
      'sys.modules["itertools"] = None',
      'sys.getrecursionlimit = lambda: -1',
    ].join('\n')
    const probe = [
      'import json, copy, itertools',
      'def f():',
      '    return [json.dumps([1]), hasattr(json, "harness_leak"), copy.deepcopy([2]), math.sqrt(9),',
      '            Counter("aab").most_common(1), cache(lambda: 3)(), list(itertools.repeat(0, 2)), sys.getrecursionlimit()]',
    ].join('\n')
    const probeExpected = ['[1]', false, [2], 3, [['a', 2]], 3, [0, 0], 1000]

    let before: unknown
    beforeAll(() => {
      before = interpreterState()
    })

    function expectUntouched() {
      expect(interpreterState()).toEqual(before)
      const outcome = runTests(`import sys\n${probe}`, 'f', 'exact', [{ args: [], expected: probeExpected }])
      expect(outcome.kind === 'results' && outcome.results[0]).toMatchObject({ status: 'pass', got: probeExpected })
    }

    it('after a suite run, and the vandal run still returns a valid payload', () => {
      const outcome = runTests(`${vandal}\ndef f():\n    return 1\n`, 'f', 'exact', [{ args: [], expected: 1 }])
      expect(outcome.kind).toBe('results')
      expectUntouched()
    })

    it('after tampering inside a test case (not at module level)', () => {
      const indented = vandal.split('\n').map((line) => `    ${line}`).join('\n')
      runTests(`def f():\n${indented}\n    return 1\n`, 'f', 'exact', [{ args: [], expected: 1 }])
      expectUntouched()
    })

    it('after a run that ends in a setup error', () => {
      expect(runTests(vandal, 'f', 'exact', [{ args: [], expected: 1 }]).kind).toBe('setupError')
      expectUntouched()
    })

    it('after a script-mode run', () => {
      expect(runScript(`${vandal}\nprint("x")\n`).kind).toBe('script')
      expectUntouched()
    })

    it('after the expected-value generator runs a reference that tampers', () => {
      // The vandal breaks copy.deepcopy, which the generator itself needs, so
      // this run raises - only what it leaves behind matters here.
      expect(() =>
        pyodide.globals.get('compute_expected')(`${vandal}\ndef f():\n    return 1\n`, JSON.stringify({ entryPoint: 'f' }), JSON.stringify([{ args: [] }])),
      ).toThrow()
      expectUntouched()
    })
  })

  it('expands {"$bst": [lo, hi]} to the level order of a balanced BST over range(lo, hi)', () => {
    expect(expand({ $bst: [1, 8] })).toEqual([4, 2, 6, 1, 3, 5, 7])
    expect(expand({ $bst: [0, 0] })).toEqual([])
    expect(expand({ $bst: [1, 5] })).toEqual([3, 2, 4, 1])
    expect(expand([{ $bst: [0, 3] }, 1])).toEqual([[1, 0, 2], 1])
    const big = runSuite(PROBLEMS_BY_ID.get('kth-smallest-element-in-a-bst')!.solutionCode, { entryPoint: 'kth_smallest', argTypes: ['TreeNode', null] }, [
      { args: [{ $bst: [0, 10_000] }, 9_999], expected: 9_998 },
    ])
    expect(big.kind === 'results' && big.results[0].status).toBe('pass')
  })

  it('swaps two values of a {"$bst"} tree, keeping its shape', () => {
    expect(expand({ $bst: [1, 8], swap: [4, 5] })).toEqual([5, 2, 6, 1, 3, 4, 7])
    expect(expand({ $bst: [1, 8], swap: [7, 1] })).toEqual([4, 2, 6, 7, 3, 5, 1])
    for (const swap of [[4, 4], [4, 99]]) {
      expect(() => expand({ $bst: [1, 8], swap })).toThrow(/swap needs two distinct values in the tree/)
    }
  })

  it('builds large invalid BSTs that a parent/child-only check wrongly accepts', () => {
    const localOnly = [
      'def is_valid_bst(root):',
      '    stack = [root] if root else []',
      '    while stack:',
      '        node = stack.pop()',
      '        if node.left:',
      '            if node.left.val >= node.val:',
      '                return False',
      '            stack.append(node.left)',
      '        if node.right:',
      '            if node.right.val <= node.val:',
      '                return False',
      '            stack.append(node.right)',
      '    return True',
    ].join('\n')
    const spec: SuiteSpec = { entryPoint: 'is_valid_bst', argTypes: ['TreeNode'] }
    const cases = [{ args: [{ $bst: [0, 10_000], swap: [5_000, 5_001] }], expected: false }, { args: [{ $bst: [0, 10_000], swap: [1_250, 1_251] }], expected: false }]
    const reference = runSuite(PROBLEMS_BY_ID.get('validate-binary-search-tree')!.solutionCode, spec, cases)
    const buggy = runSuite(localOnly, spec, cases)
    expect(reference.kind === 'results' && reference.results.map((result) => result.status)).toEqual(['pass', 'pass'])
    expect(buggy.kind === 'results' && buggy.results.map((result) => result.status)).toEqual(['fail', 'fail'])
  })

  it('expands {"$text": [pattern, length]} to pattern repeated and cut to exactly length characters', () => {
    expect(expand({ $text: ['abc', 7] })).toEqual('abcabca')
    expect(expand({ $text: ['abc', 2] })).toEqual('ab')
    expect(expand({ $text: ['abc', 0] })).toEqual('')
    expect(expand({ $text: ['', 0] })).toEqual('')
    expect(expand([{ $text: ['x', 3] }, 1])).toEqual(['xxx', 1])
    expect(expand({ $text: ['ab', 100_000] })).toHaveLength(100_000)
    expect(() => expand({ $text: ['', 5] })).toThrow(/\$text needs a non-empty pattern/)
    expect(() => expand({ $text: ['a', -1] })).toThrow(/\$text needs a non-empty pattern/)
  })

  it('expands {"$randtext": [alphabet, length, seed]} reproducibly', () => {
    // Pinned: suites' expected values depend on this exact output, so a
    // change in the generator (or Python's random) must fail loudly here.
    expect(expand({ $randtext: ['ab', 12, 1] })).toEqual('abbaaabbaaba')
    expect(expand({ $randtext: ['ab', 12, 1] })).toEqual(expand({ $randtext: ['ab', 12, 1] }))
    expect(expand({ $randtext: ['ab', 12, 2] })).not.toEqual('abbaaabbaaba')
    const long = expand({ $randtext: ['xyz', 50_000, 7] }) as string
    expect(long).toHaveLength(50_000)
    expect(new Set(long)).toEqual(new Set('xyz'))
    expect(expand({ $randtext: ['', 0, 1] })).toEqual('')
    expect(() => expand({ $randtext: ['', 3, 1] })).toThrow(/\$randtext needs a non-empty alphabet/)
  })

  it('runs a whole file in script mode and returns what it printed', () => {
    expect(runScript('print(sum(range(4)))\n')).toMatchObject({ kind: 'script', result: { stdout: '6\n', error: null } })
  })

  it('reports script-mode errors with the failing line', () => {
    const outcome = runScript('x = 1\nraise ValueError("boom")\n')
    expect(outcome.kind === 'script' && outcome.result).toMatchObject({ errorLine: 2 })
    expect(outcome.kind === 'script' && outcome.result.error).toContain('ValueError: boom')
  })
})
