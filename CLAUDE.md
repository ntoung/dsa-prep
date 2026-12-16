# dsa-prep

A mobile-first, gesture-driven NeetCode 150 review app.
Swipe left to mark a problem reviewed, swipe right to revisit it later, tap to flip the card and see the explanation.

## Stack

- React 19 + TypeScript + Vite.
- `framer-motion` for the swipe/drag card gestures.
- `lucide-react` for all icons.
No emoji in the UI — this was deliberately replaced early on for cross-platform rendering consistency.
- Single `src/App.css` with CSS custom properties for theming (light/dark via `prefers-color-scheme`).
No CSS framework.
- Deployed to Cloudflare Pages, git-integrated (Cloudflare builds and deploys automatically on push to `main`; no local deploy script or `wrangler`). Build command `npm run build`, output directory `dist`. `npm run preview` runs `vite preview` for a local look at the production build. Client-side env vars for Production/Preview must be set in the Cloudflare Pages dashboard, not just a local `.env` — see `FEEDBACK_ENDPOINT`/`FEEDBACK_SECRET` in `.env.example`.

## Architecture

Five bottom-nav tabs:

- **Swipe** — the core review loop.
`ProblemCard.tsx` + `SwipeReview.tsx`, driven by a `framer-motion` drag gesture.
Backed by a lightweight Leitner spaced-repetition scheduler (`src/lib/spacedRepetition.ts`), persisted via `src/hooks/useReviewState.ts` to `localStorage`.
A swipe past `SWIPE_THRESHOLD_EASY` (further than a plain pass) grades the card "easy" — `promote()` takes an optional `stages` argument to jump two Leitner stages instead of one — with a MASTERED stamp crossfading in as the visual cue for the tier during the drag itself.
When recall mode (`revealSolutionOnFlip`) and the "Progressive reveal" setting are both on, a problem with `revealStages` in `problems.json` shows a skeleton-to-solution build-up across taps instead of jumping straight from prompt to full solution — falls back to a single reveal when a problem has none authored yet or when progressive reveal is off.
Occasional already-reviewed due cards become a multiple-choice quiz (`MCQCard.tsx` + `src/lib/mcqGenerator.ts`) instead of a flip card, at a fixed cadence (`MCQ_INTERVAL` in `SwipeReview.tsx`) — pattern-recognition or complexity-recall questions, generated from the same `problems.json` content, gated behind the "Multiple choice cards" Settings toggle.
- **Learn** — 18 pattern-level lessons, one per problem category (`src/data/lessons.ts`).
Each is written so that reading it equips you to solve *any* problem in that category, not just describe one.
`LearnView.tsx` has a search box (filters by category name or a substring match inside the lesson text) above the topic list.
Tapping a topic opens a full-screen detail overlay (Recognize/Template/Tips plus every problem in that category); tapping a problem opens a second full-screen overlay with a flip card.
Both overlays are `position: fixed` (z-index 400/500, above `.goal-toast`'s 300) so they cover `BottomNav` with no changes to `App.tsx`.
Browser/hardware back button closes one overlay level at a time via `useOverlayHistory` (`src/hooks/useOverlayHistory.ts`, mirroring `useEscapeToClose`'s shared-stack shape) — read its comments before touching that logic, it's there specifically to avoid double-closing or over-popping.
The flip card (`LearnFlipCard.tsx`) deliberately duplicates `ProblemCard.tsx`'s front/back JSX rather than sharing a component — see "Gesture & scroll constraints" below for why `ProblemCard.tsx` itself should stay untouched.
This tab is read-only reference and never writes to the spaced-repetition review state.
Both cards render a solution switcher (`SolutionTabs.tsx`) letting you pick between the primary solution, any authored `alternateSolutions`, and any solutions you've added yourself (`useUserSolutions.ts`, a separate `localStorage` entity, editable via `SolutionEditor.tsx`) — see `src/data/CONTENT_SCHEMA.md`'s "Alternate solutions" section.
`SolutionTabs.tsx` is a shared leaf component (like `UndoButton.tsx`), not an exception to the no-shared-JSX rule above — its buttons are built capture-phase-safe unconditionally, so reusing it in `ProblemCard.tsx` doesn't reopen the fragility that rule exists to avoid.
- **Solve** — write and run your own Python solution, LeetCode-style, as a separate practice mode alongside Swipe (not a replacement for it).
`SolveView.tsx` is a problem picker (grouped by category, filtered by the same problem-list/difficulty settings as Swipe, with solved/attempted marks); picking a problem opens `SolveWorkspace.tsx` as a full-viewport overlay (description left, CodeMirror 6 editor top-right, results bottom-right; Description/Code/Result tabs plus a symbol-key row on narrow screens), closed by the back button via `useOverlayHistory`.
`SolveWorkspace` is `React.lazy`-loaded so CodeMirror stays out of the main bundle.
Its left pane has Description | Solution | Notes tabs (five top-level tabs on narrow screens, with Code and Result) carrying the card's per-problem features: `SolveNotes.tsx` (the same `useNotes` per-problem note as the card's note button, edited inline; Description's note icon switches to this tab), `SolveDescription.tsx` (statement, examples, hint, pattern tags that jump to Learn, review count, LeetCode link) and `SolveSolution.tsx` (`SolutionTabs` switcher incl. your own solutions, progressive reveal, line annotations, copy, then approach/walkthrough/complexity/pitfalls) — composed from the same shared leaf components as `LearnFlipCard.tsx`, never from `ProblemCard.tsx`.
The open problem id lives in `App.tsx` (not `SolveView`) so a pattern-tag jump to Learn and back reopens it. The workspace itself remounts on that round trip: the saved draft restores the code, and the last run report plus the selected tabs come back from `src/lib/solveSessionCache.ts` (a module-level, in-memory cache keyed by problem id — deliberately not `localStorage`, so it's gone on reload; "Reset to starter code" clears a problem's entry), but editor undo history still resets.
Swipe's header has an "Open in Solve" button for the top card (never on the card itself, never on MCQ/pattern cards); App remembers the launching tab (`src/lib/solveLaunch.ts`) so closing the workspace returns to Swipe, and picking a tab by hand drops that return target.
After an Accepted submit, the top bar offers "Next problem" (`nextUnsolvedProblemId` in `src/lib/solveProgress.ts`, the same rule as the picker's "Next unsolved").
Code runs in-browser only: self-hosted Pyodide (`scripts/copy-pyodide.mjs` copies the pinned `pyodide` package into gitignored `public/pyodide/` on `postinstall`) inside a Web Worker (`src/lib/runner/pythonWorker.ts`), driven by one app-wide `PythonRunner` (`pythonRunner.ts`) whose watchdog terminates and respawns the worker when a run exceeds the time limit — that's how infinite loops are stopped.
Workers have no DOM/`localStorage`, so user code can't reach app state; output is always rendered as text.
The Python side is `src/lib/runner/harness.py` (fresh namespace per run, LeetCode-style pre-imports, tracebacks trimmed to the user's own `solution.py` lines, accepts a `class Solution` and LeetCode camelCase names too) plus `harness_types.py` (LeetCode-notation adapters — `ListNode`/`TreeNode`/graph `Node` etc. — and validators for problems with several correct answers).
Browser stack gotcha: recursion that passes *through C code* overflows a Web Worker's small JS stack and kills Pyodide outright ("memory access out of bounds" / "Maximum call stack size exceeded") at only a few hundred levels — so `harness.py` swaps `functools.cache`/`lru_cache` for a pure-Python version (Python-to-Python recursion is fine 100k+ deep on 3.14) and doubles every recursion limit to compensate for its extra frame. The same stack limit hits *freeing* a deep structure (CPython frees a 5,000-node linked list recursively), so `dismantle()` in `harness_types.py` unlinks node args/results, design instances (e.g. a Trie) and the user's globals one object at a time after each case/run — a long chain the user's code builds and drops mid-call is the one case it can't reach.
Remaining C-path recursion (e.g. `max(dfs(x) for x in ...)`) can still crash; the worker reports that as a `crash` outcome and `PythonRunner` replaces the worker automatically — a Pyodide fatal error is never recoverable in place.
Starter code is derived from each problem's `solutionCode` (`starterCode.ts`), never authored separately.
Test suites live in `src/data/tests/<problem-id>.json` (format: `src/data/tests/README.md`) and load per problem via `import.meta.glob` (`testSuites.ts`); a problem without one still opens, and Run just executes the file and shows its prints.
Only test *inputs* are authored — `npm run tests:build -- <ids>` (`scripts/build-test-suites.mjs`) fills every `expected` by running the reference `solutionCode` through the same harness code path (`compute_expected`); never hand-edit `expected`.
Drafts and Submit history persist via `useCodeDrafts.ts` / `useSubmissions.ts` (versioned, like every other entity). This tab never writes the spaced-repetition review state.
Instead, each submission records whether the solution had been opened in the workspace that page session (`solutionViewed`), and an Accepted submit without it — newer than the card's last review — makes Swipe show an "Easy?" chip in its header (`suggestedEasyGrade` in `src/lib/solveProgress.ts`): a suggestion only, graded on tap or overridden by swiping as usual. The chip lives in `SwipeReview.tsx`, never on the card itself.
- **Stats** — streak, daily goal progress, and a per-category coverage heatmap (a grid of small cells, one per problem, shaded by spaced-repetition mastery stage) in `StatsView.tsx`.
A "Focus areas" card surfaces the weakest categories you've actually started (via `averageStageByCategory` in `src/lib/categoryStats.ts`, shared with the practice queue's weakness-weighted category ordering so "weak" means the same thing in both places) — untouched categories are excluded so they don't all tie for weakest.
- **Settings** — code font size (including an XS 10px option), daily goal, difficulty filter, problem list selection, practice mode, solution-reveal timing, progressive reveal (skeleton-to-solution stage stepping vs. full solution upfront), and multiple-choice card frequency, via `src/hooks/useSettings.ts`.
Also a bug/feature feedback form (`FeedbackForm.tsx`) that POSTs straight to a Google Apps Script Web App, which appends a row to a Sheet — see `google-apps-script/README.md`.
This is the one deliberate exception to "no backend": no server we host or maintain, just a `fetch` to Google's infrastructure, and it degrades to rendering nothing if `FEEDBACK_ENDPOINT` isn't set.
`FEEDBACK_ENDPOINT`/`FEEDBACK_SECRET` are read via `import.meta.env` without Vite's default `VITE_` prefix — `vite.config.ts` sets `envPrefix: 'FEEDBACK_'` instead, since these are the only two client-exposed env vars this app has.

**Data:** `src/data/problems.json` holds all 150 problems, each with a full write-up — summary, approach, walkthrough, complexity, pitfalls, and a Python solution.
Each problem's `id` is a short slug matching its LeetCode URL (e.g. `"two-sum"`), never a uuid — it's the stable key into `ReviewState` (`src/hooks/useReviewState.ts`) and into every list in `src/data/problemLists.ts`.
App code never imports `problems.json` directly: `vite-plugin-problem-data.ts` splits it at build time into a light index (`ALL_PROBLEMS`/`PROBLEMS_BY_ID` in `src/data/problems.ts`, typed `ProblemSummary`, fields listed in `src/data/problemIndexFields.ts`) and one lazy chunk per problem for everything else, loaded via `loadProblem()` / `useProblemDetails()` with a `ProblemLoading` placeholder while in flight. Anything that renders the write-up or solution needs the full `Problem` from those; keep the index fields minimal, since they ship in the main bundle. Tests and `scripts/build-test-suites.mjs` read the full JSON directly.

**Problem lists:** `src/data/problemLists.ts` defines named curated subsets (NeetCode 150, Blind 75, ...) as arrays of *existing* problem ids, never duplicated content — a list with `problemIds` omitted means "every problem" (NeetCode 150, the full authored set). Because both lists reference the same `id` for a shared problem, review history (`ReviewRecord.reviewCount`, Leitner stage) is automatically shared across lists with no extra bookkeeping. Adding a new list only works today if every one of its problems already exists in `problems.json`; a list needing new problems is a content-authoring task first.

**Persistence:** fully client-side, `localStorage` only.
No backend, no auth, no database, single-device by design.
See "Foundational stances" below before adding anything server-backed.
Because there's no server copy, `localStorage` has to be treated as the only copy of a user's data — see the versioned-schema rule below.

### Versioned schema for localStorage

Every persisted entity (`src/hooks/useSettings.ts`, `src/hooks/useReviewState.ts`) is loaded/saved through `src/lib/versionedStorage.ts`, which wraps the value as `{ version, data }` and never silently resets to defaults on a shape mismatch — unrecognized or corrupt data is preserved under a `<key>:backup` key instead of being overwritten.
**Whenever a persisted shape changes (renamed/removed/re-typed field, new required field, changed enum values), bump that entity's `*_VERSION` constant and add a `Migration` entry that transforms the old shape into the new one.**
Do not just add the field with an in-place default in the load function — that's what silently wiped data before this existed.

## Code style for solutions

All 150 Python solutions in `problems.json` follow a consistent style.
Match it when adding or editing solutions:

- Use `collections.Counter` / `collections.defaultdict` where they'd replace manual dict bookkeeping.
- `i`, `j` for generic loop indices; `n`, `m` for lengths/dimensions.
Keep semantic names like `left`/`right`/`slow`/`fast` where they're clearer than generic indices — don't force those into `i`/`j`.
- `result` as the name for the answer-accumulator variable, not `best`/ad hoc names.
- Cache `len()` into `n`/`m` instead of calling it repeatedly.
- Prefer `enumerate()` and `zip()` over manual index bookkeeping.
- Never use a bare `l` as a variable name (looks like `1`/`I`).
- PEP 585 lowercase generics (`list[int]`, `dict[str, int]`) — never `List`/`Dict` from `typing`.

`Problem.solutionCode` (the primary, default-shown solution) stays comment-free per the above. `Problem.alternateSolutions` entries (see `src/data/CONTENT_SCHEMA.md`) are the one exception — brief explanatory comments are welcome there since their whole point is pedagogical, while still following the naming conventions above.

## Gesture & scroll constraints — read before touching `ProblemCard.tsx`

The Swipe card has **no internal scrollable regions**, and that's deliberate, not an oversight.

It was tried once: the code block got its own `overflow-x: auto` plus `stopPropagation()` on pointerdown to keep its horizontal scroll independent of the card's `drag="x"` gesture.
This passed thorough CDP-based testing (chrome-devtools-axi) at the time, shipped, and then broke swiping on a real phone — `stopPropagation()` silently swallowed any swipe gesture that started with a finger over the code text, which is the largest touchable area on the card.
CDP-simulated drags never revealed this; only real touch input did.

The fix, and the standing rule: the card's height budget grows instead (`min(760px, 100%)` on `.problem-card`), and a smaller font option (XS, 10px) gives another lever for long lines.
Lines that still don't fit are clipped (`overflow-x: hidden`), not scrolled.
**Do not re-add scroll inside `.problem-card` along the drag axis without re-litigating this tradeoff.**

This fragility is also why `LearnFlipCard.tsx` (the Learn tab's problem detail view) duplicates `ProblemCard.tsx`'s front/back JSX instead of extracting a shared component — real-device testing isn't available in every environment that touches this code, so the lower-risk tradeoff is a small amount of duplicated static JSX over introducing a shared abstraction into gesture-critical code.
`LearnFlipCard.tsx` has no `drag`, so it doesn't need the capture-phase `stopPropagation` workaround below — a plain bubble-phase `onClick` is correct there.

**Framer Motion + nested interactive elements gotcha**, hit while building the card's icon buttons (link, undo):

1. Framer Motion's drag/tap listeners are native listeners on the draggable DOM node, firing during native event bubbling — *before* React's own delegated root listener dispatches synthetic events.
A bubble-phase `stopPropagation()` on a nested element fires too late to stop it.
Use capture-phase handlers (`onPointerDownCapture` / `onClickCapture`) instead.
2. Calling `stopPropagation()` inside a capture-phase handler prevents the event from ever completing its round-trip to fire a *separate* bubble-phase `onClick` on that same element.
The actual action must be invoked directly inside the capture handler — a separate `onClick` alongside a capture-phase `stopPropagation()` will silently never fire.
This exact bug ("the undo button isn't working") shipped once before being caught.

## Testing

- `src/lib/runner/harness.test.ts` runs the real `harness.py` in real Pyodide (Node) and checks that **every problem's own `solutionCode` passes its own test suite** — the integrity gate for authored test data. A new or edited `src/data/tests/*.json` that fails it is wrong data (or a harness bug), never something to skip.
- Running `npm install` in this repo prunes the `npm link`-ed `lavish-axi` (it isn't in `package.json`); re-run `npm link lavish-axi` afterwards or the dev annotation overlay is silently skipped. `vite.config.ts` loads it optionally — never turn that back into a static import: Cloudflare Pages' clean install doesn't have the package, and a static import broke every deploy from `408e8f6` until PR #12.

- Real-device testing is required for anything touching drag/swipe/touch behavior.
CDP simulation is necessary but not sufficient sign-off — see the gesture gotcha above for why.
- `e2e/run.js` drives a Browserbase cloud browser through a `localtunnel` tunnel.
This has been unreliable due to tunnel connectivity, confirmed via direct testing to be infrastructure flakiness, not app bugs.
Don't sink excessive time re-diagnosing tunnel timeouts — a couple of retries is reasonable, then fall back to manual verification via chrome-devtools-axi (mobile viewport emulation, screenshots, real click/drag testing).

## Backlog

Open, non-urgent work (known limitations, deferred features) lives in `docs/BACKLOG.md`, prioritized P1–P3. Check it before starting related work, and remove an item in the same PR that resolves it.

## Review tooling

Lavish (`lavish-axi`) is used in this project for HTML review artifacts (e.g. mocking up a UI change for sign-off before implementing it). On this machine, `lavish-axi` is globally `npm link`-ed to a local fork at `C:\Users\bish\Developer\lavish-axi` (fork: `github.com/ntoung/lavish-axi`, upstream: `github.com/kunchenguid/lavish-axi`) instead of the published npm package — so editing that fork and running `pnpm run build` there changes what every `lavish-axi` invocation does, on any project, immediately (no republish needed).

`npm run dev:lavish` and the `lavishLive` plugin in `vite.config.ts` additionally wire this app's own dev server into a live, in-app annotation overlay (see the fork's `docs/adr/0001-live-app-annotation-overlay.md`) instead of Lavish's usual static-HTML-artifact mode — dev-only (`apply: 'serve'`) and fails soft if the Lavish server isn't running, so plain `npm run dev` and `npm run build` are unaffected either way.

## Foundational stances

- **Swipe is the product.**
New features should fit the gesture-driven card paradigm, not regress toward desktop list/search patterns.
- **Spaced repetition, not a checkbox.**
Review state is a Leitner-style scheduler, not a boolean "reviewed" flag.
Extend that model rather than adding a parallel simpler tracking mechanism.
- **Icon-first UI.**
Prefer icon-only buttons with `aria-label`s over visible text buttons, consistent with the rest of the app.
- **Review parameters are user-configurable, not hardcoded.**
Daily goal, font size, and difficulty filter all became Settings rather than constants — apply the same instinct to future tunable behavior.
- **Client-side only, single device.**
No backend, no sync, no accounts.
Treat any server-backed feature (e.g. cross-device sync) as a real architecture change worth confirming explicitly, not an incremental add-on.
- **Learn teaches patterns, not solutions.**
Each lesson should generalize to every problem in its category, not describe one specific problem.
