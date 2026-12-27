import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

const still = () => typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Run a change as a View Transition, so named parts (a bill card, list rows)
 * can slide or close up. With reduced motion, or in a browser without View
 * Transitions, the change simply happens.
 */
export function morph(update) {
  if (!document.startViewTransition || still()) return update()
  document.startViewTransition(() => flushSync(update))
}

/**
 * A number that rolls from its old value to a new one, but only when it
 * changes while on screen. On first show it is the real figure straight away,
 * never counting up from zero. Crossing zero jumps, so "short by" and
 * "safe to spend" never show a figure that isn't true.
 */
export function useRolled(value, ms = 400) {
  const [shown, setShown] = useState(value)
  const now = useRef(value)
  useEffect(() => {
    const from = now.current
    if (from === value) return
    if (still() || Math.sign(from) !== Math.sign(value)) { now.current = value; setShown(value); return }
    const start = performance.now()
    let raf
    const tick = t => {
      const k = Math.min(1, Math.max(0, (t - start) / ms))
      now.current = k < 1 ? from + (value - from) * (1 - (1 - k) ** 4) : value
      setShown(now.current)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, ms])
  return shown
}
