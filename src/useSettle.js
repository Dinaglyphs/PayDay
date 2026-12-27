import { useLayoutEffect, useMemo, useRef } from 'react'

/** Covers a double tap (Android allows 300ms) and a slow double-click (Windows allows 500ms by default). */
export const SETTLE_MS = 500

/**
 * When what's on screen changes (a new bill, a new step), the buttons now in
 * place ignore taps for a moment. A quick second tap then lands on nothing,
 * instead of deciding something the person hasn't seen yet. A held-down Enter
 * key is ignored too, so it can't run through a list.
 *
 * Spread the result onto the element that holds the buttons.
 */
export function useSettle(key, ms = SETTLE_MS) {
  const shown = useRef(-Infinity)
  useLayoutEffect(() => { shown.current = performance.now() }, [key])
  return useMemo(() => ({
    onClickCapture: e => {
      if (performance.now() - shown.current >= ms || !e.target.closest('button')) return
      e.preventDefault(); e.stopPropagation()
    },
    onKeyDownCapture: e => {
      if (e.repeat && e.key === 'Enter' && e.target.closest('button')) { e.preventDefault(); e.stopPropagation() }
    },
  }), [ms])
}
