// Error boundary for a React.lazy chunk: if the chunk can't be fetched
// (offline, or a stale tab after a deploy changed the chunk hashes), the
// rejected import throws during render - without this, React unmounts the
// whole app to a blank page. React.lazy caches the rejection, so the useful
// recovery is a page reload, not an in-place retry. Class component because
// React has no hook equivalent for catching render errors.
import { Component, type ReactNode } from 'react'

interface LazyLoadBoundaryProps {
  children: ReactNode
  fallback: ReactNode
}

interface LazyLoadBoundaryState {
  hasFailed: boolean
}

export class LazyLoadBoundary extends Component<LazyLoadBoundaryProps, LazyLoadBoundaryState> {
  state: LazyLoadBoundaryState = { hasFailed: false }

  static getDerivedStateFromError(): LazyLoadBoundaryState {
    return { hasFailed: true }
  }

  componentDidCatch(error: unknown): void {
    console.error('Failed to load a lazy chunk', error)
  }

  render() {
    return this.state.hasFailed ? this.props.fallback : this.props.children
  }
}
