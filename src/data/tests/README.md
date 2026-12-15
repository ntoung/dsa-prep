# Test suites

One file per problem: `<problem-id>.json`, where the id matches `src/data/problems.json`.
The Solve tab loads these on demand via `src/lib/runner/testSuites.ts`.

**You write inputs only.**
`npm run tests:build -- <id> ...` (`scripts/build-test-suites.mjs`) runs that problem's reference `solutionCode` through the real harness and writes every `expected` value.
Never hand-write or hand-edit `expected` — rerun the script.
`src/lib/runner/harness.test.ts` then checks every reference solution passes its own suite.

## Shape

```jsonc
{
  "entryPoint": "two_sum",          // name of the function in solutionCode (or see "kind")
  "compare": "unordered",           // optional, default "exact" — see below
  "argTypes": ["ListNode", null],   // optional, one per argument; null = plain JSON
  "returnType": "ListNode",         // optional
  "inPlaceArg": 0,                  // optional — see "In-place problems"
  "examples": [{ "args": [[2, 7, 11, 15], 9] }],   // shown in the description; run by Run
  "tests": [{ "args": [[3, 3], 6] }]               // added on Submit
}
```

`args` is always an array of the function's positional arguments.

## Values: LeetCode notation

| Type (`argTypes` / `returnType`) | JSON | Notes |
|---|---|---|
| *(none)* | plain JSON | ints, strings, lists, nested lists, booleans |
| `ListNode` | `[1, 2, 3]` | `[]` is `None` |
| `ListNode[]` | `[[1, 4], [2]]` | a list of linked lists |
| `CycleListNode` | `{"values": [3, 2, 0, -4], "pos": 1}` | tail links to index `pos`; `-1` = no cycle |
| `TreeNode` | `[3, 9, 20, null, null, 15, 7]` | LeetCode level order; `[]` is `None` |
| `TreeNodeRef` | `5` | the node with that value in the first `TreeNode` argument (e.g. LCA's `p`, `q`) — values must be unique |
| `TreeNodeVal` *(return only)* | `5` | a returned node is reported as its `val` |
| `RandomListNode` | `[[7, null], [13, 0]]` | `[val, random_index]`; the result must be a deep copy |
| `GraphNode` | `[[2, 4], [1, 3], [2, 4], [1, 3]]` | adjacency list; node `i+1`'s neighbors are row `i`; result must be a deep copy |

Large inputs without huge files: `{"$range": [0, 100000]}` (= `list(range(0, 100000))`, optional step) and `{"$repeat": [value, count]}`, usable anywhere inside `args`.

## `kind`

- `"function"` *(default)* — `entryPoint(*args)`.
- `"design"` — LeetCode's operations format for classes. `entryPoint` is the class name; each case is
  `{"args": [["MinStack", "push", "getMin"], [[], [-2], []]]}` — operation names, then one argument list per operation (the first is the constructor's).
  Use the **Python method names from `solutionCode`** (`get_min`); LeetCode's camelCase also resolves.
- `"compose"` — `entryPoint` is a list, chained: `["encode", "decode"]` grades `decode(encode(*args))`. For round-trip problems (encode/decode strings, serialize/deserialize tree).

## `compare`

- `"exact"` *(default)* — equality.
- `"unordered"` — top-level list order doesn't matter (e.g. Two Sum indices, Top K Frequent).
- `"unordered-deep"` — neither the outer list's nor each inner list's order matters (Group Anagrams, 3Sum, Subsets).
- `"float"` — numbers within 1e-5 (relative).
- `"validator"` + `"validator": "<name>"` — for problems with several correct answers; checks the answer's validity instead of equality. Available: `topological-order` (Course Schedule II), `alien-order` (Alien Dictionary), `longest-palindrome` (Longest Palindromic Substring). New ones live in `VALIDATORS` in `src/lib/runner/harness_types.py`.

Pick inputs so the problem's answer is **unique under the chosen compare mode** (e.g. no frequency ties for Top K Frequent, no distance ties for K Closest Points) — otherwise a correct solution can fail.

## In-place problems

Functions that return `None` and modify an argument (Rotate Image, Set Matrix Zeroes, Reorder List, Surrounded Regions, Walls and Gates): set `"inPlaceArg"` to that argument's index; the graded result is the argument after the call (converted back with its `argTypes` entry).

## What makes a good suite

- `examples`: LeetCode's own examples for the problem (2–3).
- `tests`: 6–12 more — edge cases (empty / single element / duplicates / negatives / already-sorted / all-same / boundary values), cases that break common wrong approaches, and 1–2 larger inputs (via `$range`/`$repeat` or a generated literal) where an inefficient solution would hit the 5-second limit.
- Respect the problem's constraints (inputs a correct LeetCode submission would never see aren't fair tests).
