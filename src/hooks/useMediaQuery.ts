import { useEffect, useState } from 'react'

// Tracks a CSS media query's match state in JS, e.g. to switch a
// component's interaction model (not just its styling) at a breakpoint -
// plain CSS can't do that on its own.
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)

  useEffect(() => {
    const mql = window.matchMedia(query)
    const onChange = () => setMatches(mql.matches)
    onChange()
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [query])

  return matches
}
