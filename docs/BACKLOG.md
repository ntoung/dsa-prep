# Backlog

Open work that isn't urgent. None of it is P0 (nothing here is broken for users today).

- **P1** — should be done soon.
- **P2** — known limitation; fix when it bites.
- **P3** — nice-to-have.

When you pick an item up, delete it here in the same PR that resolves it.

## P1

### Real-device check of the Solve flows
Everything in the Solve tab and the Swipe "Easy?" chip was verified in desktop Chrome only. Check on a phone:
- The back button closes the workspace one level at a time.
- A Solve → pattern tag → Learn → back round trip lands on the same problem with its results. A review flagged a possible off-by-one in the history stack here: `history.back()` from Solve's cleanup is queued before Learn's `pushState`.
- The Swipe card's copy button still shows feedback. Only its promise chain changed, in PR #13.

Per CLAUDE.md, CDP simulation isn't sign-off for anything touch-related.

## P2

### A chain dropped mid-call still crashes Python
`dismantle()` (`src/lib/runner/harness_types.py`) unlinks deep structures after each case and run. A long linked structure that the user's code builds **and drops inside a single call** is still freed recursively. That overflows the Web Worker's small stack and kills Pyodide. `PythonRunner` replaces the worker and the user sees "Python crashed - restarted".

A fix would need a hook at dealloc time, e.g. tracking instances of user classes created through `__build_class__`. Weigh the memory cost of keeping them alive until the case ends.

### Recursion through C code crashes Python
Recursion that passes through C code, e.g. `max(dfs(x) for x in ...)`, overflows the worker's stack a few hundred levels deep. It crashes and recovers the same way. Pure-Python recursion is fine, since `harness.py` swaps in a pure-Python `functools.cache`. See the "Browser stack gotcha" in CLAUDE.md.

### No large invalid-BST test cases
The 10^4-node validate-BST cases use `{"$bst": ...}`, which only produces valid trees. Invalid trees are covered only at small sizes. Add a way to build a large tree with one misplaced node, e.g. a `$bst` option that swaps two values.

### The main bundle is ~1.1 MB
The `index` chunk is about 1.1 MB minified (~250 KB gzipped), mostly `src/data/problems.json`, and Vite warns about it on every build. Options:
- Lazy-load the write-up fields so the queue only needs ids and metadata.
- Split the problem data into its own chunk.

## P3

### "Open in Solve" from the Swipe card
This was deferred from the code-editor plan. Any change must keep `ProblemCard.tsx`'s gesture constraints: capture-phase handlers, no new scroll regions.

### Compact macro for long string inputs
Test inputs have `$range`, `$repeat` and `$bst`, but nothing for long strings, so string suites stay below LeetCode's sizes. Add something like `{"$text": ["ab", 25000]}` and raise those suites.

### Harness isolation beyond builtins
`builtins` is restored after every run. Changes user code makes to other modules (`json`, `copy`, `sys.stdout`, `gc.disable()`) still persist until the worker restarts. Low risk: it needs deliberate user code.

### Module-level prints are lost on a setup error
In suite mode, a module-level `print` is shown with the first test's output. It's dropped when loading fails with a setup error, e.g. a missing entry point.

## Out of scope here

- The **lavish-axi live-overlay browser extension** is a separate project in the lavish-axi fork. See that repo's `docs/adr/0001-live-app-annotation-overlay.md`.
