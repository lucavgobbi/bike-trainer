import { useEffect, useState } from 'react'

const ACTIVITY_EVENTS = ['pointermove', 'pointerdown', 'touchstart', 'keydown'] as const

/**
 * True at first and after any pointer, touch or key activity on the window; false once `hideAfterMs` pass without
 * any, unless `forceVisible`. When `forceVisible` ends, the countdown starts again from that moment.
 */
export function useIdleVisible(opts: { hideAfterMs: number; forceVisible: boolean }): boolean {
  const { hideAfterMs, forceVisible } = opts
  const [visible, setVisible] = useState(true)
  // When the force starts or ends, the controls are shown afresh (derived during render, not in an effect).
  const [prevForce, setPrevForce] = useState(forceVisible)
  if (prevForce !== forceVisible) {
    setPrevForce(forceVisible)
    setVisible(true)
  }

  useEffect(() => {
    if (forceVisible) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const arm = () => {
      clearTimeout(timer)
      timer = setTimeout(() => setVisible(false), hideAfterMs)
    }
    const onActivity = () => {
      setVisible(true)
      arm()
    }
    arm()
    for (const type of ACTIVITY_EVENTS) window.addEventListener(type, onActivity, { passive: true })
    return () => {
      clearTimeout(timer)
      for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, onActivity)
    }
  }, [hideAfterMs, forceVisible])

  return forceVisible || visible
}
