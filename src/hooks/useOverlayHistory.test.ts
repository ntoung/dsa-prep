import { createElement, StrictMode, useState, act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Session history that behaves like Chrome rather than jsdom: history.back()
// is async (popstate fires on a later task), and the entry it lands on is
// fixed when back() is *called* - a pushState made before it lands does not
// change the target, it just strands the pushed entry forward of where back()
// ends up. Measured in Chrome: back(); pushState() leaves the current entry one
// below where it was before either call. jsdom instead resolves the delta when
// the traversal runs, which would hide exactly the bug these tests guard.
function installChromeLikeHistory() {
  let index = 0
  const travelBack = () => {
    const target = index - 1
    setTimeout(() => {
      if (target < 0) return
      index = target
      window.dispatchEvent(new PopStateEvent('popstate'))
    }, 0)
  }
  vi.spyOn(window.history, 'pushState').mockImplementation(() => {
    index++
  })
  vi.spyOn(window.history, 'back').mockImplementation(travelBack)
  return {
    // How many entries above the page's own entry the user currently is -
    // must always equal the number of open overlays.
    depth: () => index,
    pressBack: travelBack,
  }
}

const IS_ACT_ENV = 'IS_REACT_ACT_ENVIRONMENT'
let root: Root
let container: HTMLElement
let useOverlayHistory: typeof import('./useOverlayHistory').useOverlayHistory
let fakeHistory: ReturnType<typeof installChromeLikeHistory>

// Lets every queued back() land and its popstate be handled.
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

function render(node: ReactNode) {
  act(() => root.render(node))
}

function Overlay({ value, onClose }: { value: string | null; onClose: () => void }) {
  useOverlayHistory(value, onClose)
  return null
}

beforeEach(async () => {
  // The hook keeps its stack and listener at module level - a fresh module
  // per test keeps one test's leftovers out of the next.
  vi.resetModules()
  ;({ useOverlayHistory } = await import('./useOverlayHistory'))
  ;(globalThis as Record<string, unknown>)[IS_ACT_ENV] = true
  fakeHistory = installChromeLikeHistory()
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(async () => {
  act(() => root.unmount())
  await settle()
  vi.restoreAllMocks()
})

describe('useOverlayHistory', () => {
  it('gives an overlay that opens as another closes in the same commit its own entry', async () => {
    // The Solve -> pattern tag -> Learn jump and its reverse (closing the
    // jumped topic with X returns to the still-open Solve problem): one
    // overlay's cleanup pops its entry while the next overlay pushes one.
    const closed: string[] = []
    let swap: () => void = () => {}
    function Handoff() {
      const [which, setWhich] = useState<'solve' | 'learn'>('solve')
      swap = () => setWhich((w) => (w === 'solve' ? 'learn' : 'solve'))
      return createElement(Overlay, { key: which, value: which, onClose: () => closed.push(which) })
    }
    render(createElement(Handoff))
    await settle()
    expect(fakeHistory.depth()).toBe(1)

    act(() => swap())
    await settle()
    expect(fakeHistory.depth()).toBe(1)

    act(() => swap())
    await settle()
    expect(fakeHistory.depth()).toBe(1)

    fakeHistory.pressBack()
    await settle()
    expect(closed).toEqual(['solve'])
    expect(fakeHistory.depth()).toBe(0)
  })

  it('gives an overlay opened a render after another closed its own entry', async () => {
    // LearnView opens the jumped topic from an effect, so its push can come a
    // render after SolveView's cleanup - still before that back() has landed.
    const closed: string[] = []
    let jump: () => void = () => {}
    function DelayedHandoff() {
      const [solveOpen, setSolveOpen] = useState(true)
      const [learnTopic, setLearnTopic] = useState<string | null>(null)
      jump = () => {
        setSolveOpen(false)
        setTimeout(() => setLearnTopic('arrays'), 0)
      }
      return [
        createElement(Overlay, { key: 's', value: solveOpen ? 'open' : null, onClose: () => closed.push('solve') }),
        createElement(Overlay, { key: 'l', value: learnTopic, onClose: () => closed.push('learn') }),
      ]
    }
    render(createElement(DelayedHandoff))
    await settle()

    await act(async () => {
      jump()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await settle()
    expect(fakeHistory.depth()).toBe(1)

    fakeHistory.pressBack()
    await settle()
    expect(closed).toEqual(['learn'])
    expect(fakeHistory.depth()).toBe(0)
  })

  it('keeps exactly one entry under StrictMode effect double-run', async () => {
    const onClose = vi.fn()
    render(createElement(StrictMode, null, createElement(Overlay, { value: 'open', onClose })))
    await settle()
    expect(fakeHistory.depth()).toBe(1)

    fakeHistory.pressBack()
    await settle()
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(fakeHistory.depth()).toBe(0)
  })

  it('closes stacked overlays one level per back press', async () => {
    const closed: string[] = []
    function Stacked() {
      const [topic, setTopic] = useState<string | null>('arrays')
      const [problem, setProblem] = useState<string | null>('two-sum')
      return [
        createElement(Overlay, { key: 't', value: topic, onClose: () => (closed.push('topic'), setTopic(null)) }),
        createElement(Overlay, { key: 'p', value: problem, onClose: () => (closed.push('problem'), setProblem(null)) }),
      ]
    }
    render(createElement(Stacked))
    await settle()
    expect(fakeHistory.depth()).toBe(2)

    fakeHistory.pressBack()
    await settle()
    expect(closed).toEqual(['problem'])
    expect(fakeHistory.depth()).toBe(1)

    fakeHistory.pressBack()
    await settle()
    expect(closed).toEqual(['problem', 'topic'])
    expect(fakeHistory.depth()).toBe(0)
  })

  it('pops the entry of an overlay closed some other way without closing the one below', async () => {
    const closed: string[] = []
    let closeProblemWithX: () => void = () => {}
    function Stacked() {
      const [problem, setProblem] = useState<string | null>('two-sum')
      closeProblemWithX = () => setProblem(null)
      return [
        createElement(Overlay, { key: 't', value: 'arrays', onClose: () => closed.push('topic') }),
        createElement(Overlay, { key: 'p', value: problem, onClose: () => closed.push('problem') }),
      ]
    }
    render(createElement(Stacked))
    await settle()

    act(() => closeProblemWithX())
    await settle()
    expect(closed).toEqual([])
    expect(fakeHistory.depth()).toBe(1)

    fakeHistory.pressBack()
    await settle()
    expect(closed).toEqual(['topic'])
  })
})
