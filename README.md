# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## localStorage schema

This app is client-side only. `localStorage` is the single copy of a user's data, with no server or sync.
Every key is wrapped as `{ version, data }` by `src/lib/versionedStorage.ts` and loaded through a list of `Migration`s.
Unrecognized or corrupt data is preserved under `<key>:backup` instead of being overwritten with defaults.
Whenever one of these shapes changes, bump its version constant and add a migration (see the rule in `CLAUDE.md`).

`dsa-prep:activity-log` is the one raw event log.
Everything about when a review happened (streaks, the daily-activity heatmap, today's progress toward the goal) is derived from it at read time rather than persisted as its own counter, so those views stay in sync with the log.
See `dailyCountsFromLog` in `src/lib/streak.ts`.

### `dsa-prep:settings` - owned by `useSettings.ts`

```json
{
  "version": 6,
  "data": {
    "codeFontSize": 14,
    "enabledDifficulties": ["Easy", "Medium", "Hard"],
    "dailyGoal": 10,
    "practiceMode": "random",
    "revealSolutionOnFlip": true,
    "progressiveReveal": true,
    "enabledLists": ["neetcode150"],
    "enableMcq": true,
    "enablePatternCards": true,
    "codeLanguage": "python"
  }
}
```

### `dsa-prep:review-state` - owned by `useReviewState.ts` (record shape in `src/lib/spacedRepetition.ts`)

`Record<problemId, ReviewRecord>`. A Leitner `stage` (0-5), one entry per reviewed problem:

```json
{
  "version": 1,
  "data": {
    "two-sum": {
      "stage": 3,
      "dueAt": "2026-08-02T14:30:00.000Z",
      "lastReviewedAt": "2026-07-26T14:30:00.000Z",
      "reviewCount": 4
    }
  }
}
```

### `dsa-prep:activity-log` - owned by `useReviewState.ts`

`ActivityLogEntry[]`, one entry per review action, unbounded.
Each entry is tiny, and this is the sole source for daily and streak history, so it is never trimmed.

```json
{
  "version": 1,
  "data": [
    {
      "problemId": "two-sum",
      "outcome": "reviewed-easy",
      "timestamp": "2026-07-28T14:32:10.000Z"
    }
  ]
}
```

`dailyActivity` (`Record<YYYY-MM-DD, count>`, for the streak and the calendar heatmap) and `todayCount` (today's progress toward the daily goal) are not separate localStorage keys.
They are computed from this log on every render via `useMemo` in `useReviewState.ts`.

### `dsa-prep:notes` - owned by `useNotes.ts`

`Record<problemId, string>`. Free-text scratchpad notes, independent of review state:

```json
{
  "version": 1,
  "data": {
    "two-sum": "Hashmap of value -> index; check for the complement before inserting."
  }
}
```

### `dsa-prep:global-note` - owned by `useGlobalNote.ts`

One free-text scratchpad, not tied to a problem:

```json
{
  "version": 1,
  "data": "Patterns to revisit: monotonic stack, interval merge."
}
```

### `dsa-prep:topic-notes` - owned by `useTopicNotes.ts`

`Record<category, string>`. A pattern-level scratchpad for a Learn topic, separate from per-problem notes:

```json
{
  "version": 1,
  "data": {
    "Stack": "Reach for a monotonic stack when the answer depends on the next greater element."
  }
}
```

### `dsa-prep:user-solutions` - owned by `useUserSolutions.ts`

`Record<problemId, UserSolution[]>`. Solutions the user writes for a problem, shown beside the authored ones.
`default` pins which one the card opens on. Version 2 added that field.

```json
{
  "version": 2,
  "data": {
    "two-sum": [
      {
        "id": "8c1a",
        "label": "My attempt",
        "code": "def twoSum(nums, target):\n    pass",
        "default": true
      }
    ]
  }
}
```

### `dsa-prep:solution-annotations` - owned by `useSolutionAnnotations.ts`

Line notes scoped by problem, then by solution variant.
The primary solution's key includes the language (`primary:python`). Alternate and user solutions use their own id, since their code does not change with the language toggle.

```json
{
  "version": 1,
  "data": {
    "two-sum": {
      "primary:python": {
        "4": "Check the complement before inserting this value."
      }
    }
  }
}
```

### `dsa-prep:excluded-problems` - owned by `useExcludedProblems.ts`

`string[]` of problem ids permanently skipped by the Swipe queue:

```json
{
  "version": 1,
  "data": ["reverse-linked-list"]
}
```
