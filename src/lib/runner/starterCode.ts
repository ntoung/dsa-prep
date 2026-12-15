// Derives an empty starter template from a problem's reference solution, so
// the function name and signature always match what the test suite calls -
// no separately authored starter to drift out of sync with solutionCode.
//
// Per top-level block of the reference solution:
// - import lines are dropped (the harness pre-imports collections, heapq,
//   etc., like LeetCode does - keeping them would hint at the approach)
// - ListNode/TreeNode/Node definitions are kept verbatim (LeetCode provides
//   these too; the user shouldn't have to write them)
// - any other class keeps its header and method signatures, bodies -> pass
// - top-level functions keep their signature, body -> pass
// - anything else (module constants, etc.) is dropped
const PROVIDED_CLASSES = /^class (ListNode|TreeNode|Node)\b/
const METHOD_SIGNATURE = /^ {4}def \w+\(.*:\s*$/
const TOP_LEVEL_SIGNATURE = /^def \w+\(.*:\s*$/

function splitTopLevelBlocks(code: string): string[][] {
  const blocks: string[][] = []
  for (const line of code.split('\n')) {
    const startsBlock = line.length > 0 && !/^\s/.test(line)
    if (startsBlock || blocks.length === 0) blocks.push([])
    blocks[blocks.length - 1].push(line)
  }
  return blocks.map(trimTrailingBlankLines).filter((block) => block.length > 0)
}

function trimTrailingBlankLines(block: string[]): string[] {
  let end = block.length
  while (end > 0 && block[end - 1].trim() === '') end--
  return block.slice(0, end)
}

function stubBlock(block: string[]): string | null {
  const [header] = block
  if (header.startsWith('import ') || header.startsWith('from ')) return null
  if (PROVIDED_CLASSES.test(header)) return block.join('\n')
  if (header.startsWith('class ')) {
    const methods = block.filter((line) => METHOD_SIGNATURE.test(line)).map((line) => `${line}\n        pass`)
    return [header, ...(methods.length > 0 ? [methods.join('\n\n')] : ['    pass'])].join('\n')
  }
  if (TOP_LEVEL_SIGNATURE.test(header)) return `${header}\n    pass`
  return null
}

export function starterCode(solutionCode: string): string {
  const stubs = splitTopLevelBlocks(solutionCode)
    .map(stubBlock)
    .filter((stub): stub is string => stub !== null)
  return stubs.length > 0 ? `${stubs.join('\n\n\n')}\n` : '\n'
}
