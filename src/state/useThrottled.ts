import { useEffect, useRef, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { useLiveStore, type LiveState } from './liveStore'

/**
 * Reads the store on an interval (default 4 Hz) instead of on every change, so a stream of
 * Bluetooth packets never re-renders React per packet. Re-renders only if the value changed
 * (shallow comparison). The selector may use `Date.now()` for staleness.
 */
export function useThrottled<T>(selector: (s: LiveState) => T, hz = 4): T {
  const [value, setValue] = useState(() => selector(useLiveStore.getState()))
  const selectorRef = useRef(selector)
  useEffect(() => {
    selectorRef.current = selector
  })
  useEffect(() => {
    const id = setInterval(() => {
      const next = selectorRef.current(useLiveStore.getState())
      setValue((prev) => (shallow(prev, next) ? prev : next))
    }, 1000 / hz)
    return () => clearInterval(id)
  }, [hz])
  return value
}
