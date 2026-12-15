// Fills in every `expected` value in src/data/tests/<problem-id>.json by
// running that problem's reference solution (problems.json solutionCode)
// through the real harness in Pyodide - the same code path the app grades
// with. Test inputs are authored; expected outputs are always derived, never
// hand-written. Format reference: src/data/tests/README.md.
//
//   node scripts/build-test-suites.mjs              # every suite file
//   node scripts/build-test-suites.mjs two-sum ...  # just these problems
//
// Exits non-zero if any reference solution fails on its inputs.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadPyodide } from 'pyodide'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const testsDir = join(root, 'src', 'data', 'tests')
const runnerDir = join(root, 'src', 'lib', 'runner')

const SPEC_KEYS = ['kind', 'entryPoint', 'compare', 'validator', 'argTypes', 'returnType', 'inPlaceArg']

// One test case per line keeps the files reviewable in diffs, instead of
// JSON.stringify's one-number-per-line layout for nested arrays.
function formatSuite(suite) {
  const specEntries = SPEC_KEYS.filter((key) => suite[key] !== undefined).map((key) => `  ${JSON.stringify(key)}: ${JSON.stringify(suite[key])}`)
  const caseBlock = (key) => {
    const cases = suite[key].map((testCase) => `    ${JSON.stringify(testCase)}`)
    return `  ${JSON.stringify(key)}: [\n${cases.join(',\n')}\n  ]`
  }
  return `{\n${[...specEntries, caseBlock('examples'), caseBlock('tests')].join(',\n')}\n}\n`
}

function validateShape(id, suite) {
  const problems = []
  if (!suite.entryPoint) problems.push('missing entryPoint')
  for (const key of ['examples', 'tests']) {
    if (!Array.isArray(suite[key])) problems.push(`missing ${key} array`)
    else if (suite[key].some((testCase) => !Array.isArray(testCase?.args))) problems.push(`every ${key} entry needs an args array`)
  }
  if (suite.compare === 'validator' && !suite.validator) problems.push('compare "validator" needs a validator name')
  const unknown = Object.keys(suite).filter((key) => !SPEC_KEYS.includes(key) && key !== 'examples' && key !== 'tests')
  if (unknown.length > 0) problems.push(`unknown keys: ${unknown.join(', ')}`)
  if (problems.length > 0) throw new Error(`${id}: ${problems.join('; ')}`)
}

const problems = JSON.parse(readFileSync(join(root, 'src', 'data', 'problems.json'), 'utf8'))
const solutionById = new Map(problems.map((problem) => [problem.id, problem.solutionCode]))

const requested = process.argv.slice(2)
const ids = requested.length > 0 ? requested : readdirSync(testsDir).filter((file) => file.endsWith('.json')).map((file) => file.slice(0, -5))

const pyodide = await loadPyodide()
pyodide.runPython(readFileSync(join(runnerDir, 'harness_types.py'), 'utf8'))
pyodide.runPython(readFileSync(join(runnerDir, 'harness.py'), 'utf8'))
const computeExpected = pyodide.globals.get('compute_expected')

let failures = 0
for (const id of ids) {
  const file = join(testsDir, `${id}.json`)
  try {
    const solutionCode = solutionById.get(id)
    if (!solutionCode) throw new Error(`${id}: no problem with this id in problems.json`)
    const suite = JSON.parse(readFileSync(file, 'utf8'))
    validateShape(id, suite)
    const spec = Object.fromEntries(SPEC_KEYS.filter((key) => suite[key] !== undefined).map((key) => [key, suite[key]]))
    const cases = [...suite.examples, ...suite.tests]
    const expected = JSON.parse(computeExpected(solutionCode, JSON.stringify(spec), JSON.stringify(cases.map(({ args }) => ({ args })))))
    const withExpected = (list, offset) => list.map(({ args }, index) => ({ args, expected: expected[offset + index] }))
    const built = { ...spec, examples: withExpected(suite.examples, 0), tests: withExpected(suite.tests, suite.examples.length) }
    writeFileSync(file, formatSuite(built))
    console.log(`ok    ${id} (${cases.length} cases)`)
  } catch (error) {
    failures++
    const message = String(error?.message ?? error).split('\n').filter((line) => line.trim()).slice(-3).join(' | ')
    console.error(`FAIL  ${id}: ${message}`)
  }
}

console.log(`\n${ids.length - failures}/${ids.length} suites built`)
process.exit(failures > 0 ? 1 : 0)
