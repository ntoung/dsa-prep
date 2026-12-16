// Types for the virtual modules vite-plugin-problem-data.ts generates from
// problems.json - see that file for what each one contains.
declare module 'virtual:problem-index' {
  const index: import('../types').ProblemSummary[]
  export default index
}

declare module 'virtual:problem-details' {
  const loaders: Record<string, () => Promise<{ default: import('../types').ProblemDetails }>>
  export default loaders
}
