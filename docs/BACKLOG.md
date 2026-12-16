# Backlog

Open work that isn't urgent. None of it is P0 (nothing here is broken for users today).

- **P1** — should be done soon.
- **P2** — known limitation; fix when it bites.
- **P3** — nice-to-have.

When you pick an item up, delete it here in the same PR that resolves it.

## P1

### Real-device check of Solve, history and lazy-loaded cards
Everything below was verified in desktop Chrome (CDP) only. Check on a phone (Android Chrome and iOS Safari):
- Hardware/gesture back closes overlays one level at a time, including the Solve → pattern tag → Learn → back round trip and closing that jumped topic with X. `useOverlayHistory` now holds pushes until an in-flight `back()` lands; the ordering was measured in Chrome only, and iOS Safari's is the least certain.
- After that round trip, the problem's last run results come back (`solveSessionCache`).
- Swipe header "Open in Solve" → back returns to Swipe with the same card; swiping still works afterwards.
- Problem write-ups now lazy-load per problem. On a slow connection, the non-draggable "Loading problem..." placeholder in the Swipe stack must not break swiping the cards around it. The load-failure fallback ("Couldn't load this problem" + Reload) has never been seen in a browser.
- The Swipe card's copy button still shows feedback. Only its promise chain changed, in PR #13.

Per CLAUDE.md, CDP simulation isn't sign-off for anything touch-related.

## P2

### Pyodide harness tests crash intermittently
Roughly 1 in 8 full `npx vitest run`s, a Pyodide test in `src/lib/runner/harness.test.ts` dies with "memory access out of bounds" / "Maximum call stack size exceeded" or the worker exits. It hits a different problem each time (e.g. find-minimum-in-rotated-sorted-array, validate-binary-search-tree, merge-two-sorted-lists) and predates the harness-isolation work. A fixed `PYTHONHASHSEED` lowers but doesn't remove it. The unproven hypothesis is something running near V8's stack limit, with JIT timing deciding the outcome. Re-run once before assuming a real failure; fix so the integrity gate is deterministic.

### A chain dropped mid-call still crashes Python
`dismantle()` (`src/lib/runner/harness_types.py`) unlinks deep structures after each case and run. A long linked structure that the user's code builds **and drops inside a single call** is still freed recursively. That overflows the Web Worker's stack and kills Pyodide. `PythonRunner` replaces the worker and the user sees "Python crashed - restarted".

Investigated and deliberately not shipped. The sound approach is to wrap user classes during a run so instances register themselves, keep them alive to case end, then unlink only the ones the registry alone still references. Measured cost:
- Instance creation is about 5x slower (+383 ns via an `__init__` wrapper; +938 ns via `__new__`).
- Every instance stays alive to case end, so a million temporaries means 100 MB or more, a new out-of-memory risk on phones.
- It still misses nested lists/tuples, `copy`-made objects, metaclass classes and cycles.

Revisit only if this crash shows up in real use. If it does, cap the registry at about 200k instances.

### Recursion through C code crashes Python
Recursion that passes through C code, e.g. `max(dfs(x) for x in ...)`, crashes the same way at about 1,200–1,600 levels in Node, and lower in browsers. Investigated; there's no viable fix:
- Pyodide/Web Workers expose no stack-size setting.
- CPython 3.14's stack protection watches Pyodide's 10 MB Emscripten stack, not V8's ~1 MB stack that actually overflows.
- Lowering CPython's budget (`PyUnstable_ThreadState_SetStackProtection`) can't find one safe value. Stack use per level differs more than 20x across C paths, so a budget safe for freeing long chains limits `max(dfs)` to about 100 levels.

The crash-and-restart message is the best available. Pure-Python recursion is fine. See the "Browser stack gotcha" in CLAUDE.md.

## Out of scope here

- The **lavish-axi live-overlay browser extension** is a separate project in the lavish-axi fork. See that repo's `docs/adr/0001-live-app-annotation-overlay.md`.
