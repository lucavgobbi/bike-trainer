import { useEffect, useRef, useState } from 'react'
import { useRideStore } from '../ride/rideStore'
import RideControls from './RideControls'
import { useIdleVisible } from './useIdleVisible'
import './RideControlsOverlay.css'

export const CONTROLS_HIDE_MS = 3000

/**
 * The ride controls centred over the world. They fade out after a few idle seconds while riding, and are `inert`
 * while hidden, so a key press can only bring them back, never press a hidden button. They stay up before the
 * ride starts, while paused, and while keyboard focus is inside them.
 *
 * Focus only holds them up when it arrived by keyboard: a mouse click focuses the button too, and clicking Start
 * unmounts that very button (it becomes Pause), so no blur ever arrives and the controls would stay up forever.
 * The focus flag is also cleared whenever the ride status changes, for the same reason.
 */
export default function RideControlsOverlay() {
  const status = useRideStore((s) => s.snapshot.status)
  const [focused, setFocused] = useState(false)
  const [prevStatus, setPrevStatus] = useState(status)
  if (prevStatus !== status) {
    setPrevStatus(status)
    setFocused(false)
  }
  // true while the last input was a key press (a pointer press sets it back): that is when focus is "visible"
  const byKeyboard = useRef(false)
  useEffect(() => {
    const onKey = () => (byKeyboard.current = true)
    const onPointer = () => (byKeyboard.current = false)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPointer, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPointer, true)
    }
  }, [])
  const visible = useIdleVisible({
    hideAfterMs: CONTROLS_HIDE_MS,
    forceVisible: status === 'idle' || status === 'paused' || focused,
  })
  return (
    <div
      className={visible ? 'ride-controls-overlay' : 'ride-controls-overlay ride-controls-overlay--hidden'}
      inert={!visible}
      onFocus={() => setFocused(byKeyboard.current)}
      onBlur={() => setFocused(false)}
    >
      <RideControls />
    </div>
  )
}
