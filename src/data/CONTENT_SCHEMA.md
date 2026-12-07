# Problem content schema

The contract for everything that goes into `problems.json` — what the
generation pipeline must produce and what the app's components read. This is
the source of truth for the shape of a `Problem`; `src/types.ts` is the
enforced version of it. If you change one, change the other.

Two additions on top of today's (Python-only, no-quiz-content) shape, both
designed to be **purely additive** — every existing field, every existing
`problems.json` entry, and every existing component keeps working
untouched. Nothing here requires a migration.

## Language: `translations`, not a restructure

```ts
export type Language = 'python' | 'javascript'
```

`Problem.solutionCode` and `Problem.revealStages` stay exactly as they are
today - implicitly Python, unchanged. A new sibling field carries anything
else:

```ts
export interface LanguageSolution {
  code: string
  revealStages?: RevealStage[] // same RevealStage shape as today
}

// Absent for every problem until a translation is authored for it. No
// needsReview flag here on purpose - "not present yet" already is the
// review gate (nothing publishes until it's ready), and needsReview is
// barely used elsewhere in this schema in practice (1 of 150 problems
// today, and nothing in the app reads it at runtime) - not worth a second
// review mechanism for one more content type.
translations?: Partial<Record<Exclude<Language, 'python'>, LanguageSolution>>
```

A single helper is the only thing that needs to know both fields exist:

```ts
export function getSolution(problem: Problem, language: Language): LanguageSolution {
  if (language === 'python') {
    return { code: problem.solutionCode, revealStages: problem.revealStages }
  }
  return problem.translations?.[language] ?? { code: problem.solutionCode, revealStages: problem.revealStages }
}
```

Falls back to Python when a problem doesn't have the selected language yet -
so a language switcher is safe to ship before every problem is translated;
untranslated problems just quietly show Python.

Why not couple a translation's `revealStages` to Python's (same stage count/
labels, only `code` differs per language)? Considered it - rejected for now.
It'd force every translation to match a stage structure decided independently
for Python, for a conceptual-parity benefit that's speculative before a
second language's content actually exists. Self-contained is simpler; revisit
only if drift between languages turns out to be a real problem once
JavaScript content exists to look at.

## Alternate solutions: tagged, additive

```ts
export type SolutionTag = 'optimal' | 'intuitive' | 'brute-force' | 'recursive' | 'iterative' | 'dp'

export interface TaggedSolution {
  tag: SolutionTag
  label: string // e.g. "Intuitive (two-pass)", "DP (bottom-up)"
  code: string
  complexity?: { time: string; space: string } // only when it differs from Problem.complexity
}

alternateSolutions?: TaggedSolution[]
```

`solutionCode`/`revealStages` stay exactly as they are - the single default
shown solution, conventionally the most optimal one. `alternateSolutions`
holds everything else: a second genuinely-standard technique (DP vs
recursive, heap vs bucket sort - the same "more than one well-known
approach" signal `patterns` having 2+ entries already flags), or a
less-efficient-but-more-intuitive version worth seeing before the optimal
trick (e.g. `balanced-binary-tree`'s two-pass height check, next to the
optimal single-pass sentinel version).

Surfaced in both `ProblemCard.tsx` and `LearnFlipCard.tsx` via a shared
`SolutionTabs` pill row (`src/components/SolutionTabs.tsx`) and a merge
helper, `buildSolutionOptions` (`src/lib/solutionOptions.ts`), that combines
the primary solution + `alternateSolutions` + any solutions the user has
added themselves (see below) into one ordered list. The tab row only
renders once a problem has more than one solution, so the ~149 problems
without an authored alternate or a user-added one get no layout change.
`SolutionTabs`'s buttons are built capture-phase-safe unconditionally (see
CLAUDE.md's "Framer Motion + nested interactive elements gotcha"), which is
what makes it safe to share between the two cards despite `ProblemCard.tsx`
being flagged as high-risk elsewhere in that same doc - the risk there is
specifically about `ProblemCard.tsx`'s own front/back JSX and drag math,
neither of which this touches.

On `ProblemCard.tsx`, selecting anything other than the primary solution
falls back to the plain "no revealStages authored" behavior - progressive
reveal (skeleton-to-solution stepping) only ever applies to the primary
solution, since `revealStages` isn't part of `TaggedSolution`.

## User-added solutions

Alongside authored `alternateSolutions`, a user can add their own labeled
solution(s) to any problem from either card (an always-present "add your
own solution" icon button, `position: absolute` so it costs no layout space
on cards that don't use it). Stored client-side only, separate from
`problems.json` - `src/hooks/useUserSolutions.ts`, versioned via
`src/lib/versionedStorage.ts` exactly like `useNotes.ts`. `buildSolutionOptions`
folds them into the same tab row as authored alternates, distinguished only
by an edit (pencil) affordance on the active tab - `removable: true` in
`SolutionOption` is what drives that. Editing/adding opens
`SolutionEditor.tsx` (reusing `NotesPanel.tsx`'s overlay chrome), and delete
lives inside that editor rather than as a separate card icon.

**Comments**: `solutionCode` stays comment-free, matching the existing 150
solutions. `alternateSolutions` entries may include brief explanatory
comments - their whole point is pedagogical - while still following the
naming conventions in CLAUDE.md's "Code style for solutions."

## Crux questions: authored from what's already there

```ts
export interface CruxQuestion {
  id: string
  language: Language
  // The solution split at exactly one blank - not a single string with an
  // embedded marker token. This makes "exactly one blank" true by
  // construction: no parsing required to render it, no way for a
  // generation pass to accidentally emit zero or two blanks.
  codeBefore: string
  codeAfter: string
  // The correct entry is the exact text that fills the gap between
  // codeBefore and codeAfter. Distractors should be plausible - same
  // register as this problem's own `pitfalls` (an off-by-one, a wrong
  // comparison direction, a missing edge-case guard) - not a random
  // unrelated line. 4 options total, matching the existing pattern/
  // complexity MCQs.
  options: string[]
  correctIndex: number
  needsReview: boolean
  reviewReason: string
}
```

Attached as `cruxQuestions?: CruxQuestion[]`, optional and absent by default.

**Authoring guidance, not a structural rule**: every problem's `revealStages`
already ends in a `# TODO: <description>` / `pass` placeholder marking
exactly the hard part still missing at that stage - e.g. for
`contains-duplicate`, stage 2's gap is "remember this value for future
checks," which *is* the crux (the set-membership trick the whole problem
hinges on). The generation pipeline should default to turning each problem's
final-stage gap into its first `CruxQuestion` - `codeBefore`/`codeAfter` are
already sitting right there in the stage's code, split at the `pass`. This is
guidance, not a hard link in the schema: `cruxQuestions` stays a plain array
so a problem can later get a second, different crux question without being
tied to stage structure.

## Relationship to the existing MCQ system

`src/lib/mcqGenerator.ts` stays exactly as it is for `'pattern'` and
`'complexity'` - both are, and should remain, synthesized at runtime from
fields every problem already has, no authoring required. Crux becomes a
third kind, only offered when authored content exists for the current
problem + selected language:

```ts
export interface McqQuestion {
  problemId: string
  kind: 'pattern' | 'complexity' | 'crux'
  prompt: string
  options: string[]
  correctIndex: number
}
```

`MCQCard.tsx` renders `'crux'` differently from the other two: `codeBefore`
+ a visually distinct blank + `codeAfter` in a code block (reusing
`.solution-code` styling), with each option rendered as a code snippet
rather than plain text.

## Implementation checklist

1. Done. `src/types.ts` has `Language`, `LanguageSolution`, `translations?`,
   `CruxQuestion`, `cruxQuestions?`, and `getSolution` lives in `src/lib/getSolution.ts`.
2. Done. `useSettings.ts` has `codeLanguage: Language` (default `'python'`),
   and `SettingsView.tsx` has the language picker.
3. Done. `ProblemCard.tsx`, `LearnFlipCard.tsx`, and `LearnView.tsx` all read
   through `getSolution(problem, settings.codeLanguage)`.
4. Not started. `mcqGenerator.ts` + `MCQCard.tsx` still need the `'crux'` kind
   described above.
5. `translations.javascript` is authored for all 150 problems (code +
   revealStages, mirroring each problem's Python structure). `cruxQuestions`
   has not been started for any problem - still needs item 4 above to be
   useful, since nothing reads `cruxQuestions` yet.
6. `alternateSolutions` is authored for `balanced-binary-tree` and
   `min-cost-climbing-stairs` so far. Two candidate pools identified for the
   next batch: the 11 problems whose `patterns` already has 2+ entries (a
   second approach is already asserted, just not coded yet), and 9 problems
   whose `pitfalls`/`approachSummary`/`walkthrough` prose already describes
   an alternate approach in words. UI surfacing is done (see above); no
   `translations` equivalent exists for `alternateSolutions` yet, so its code
   always displays as authored (Python) regardless of the language toggle.
