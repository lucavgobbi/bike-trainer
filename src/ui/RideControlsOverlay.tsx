import { useState } from 'react'
import { useRideStore } from '../ride/rideStore'
import RideControls from './RideControls'
import { useIdleVisible } from './useIdleVisible'
import './RideControlsOverlay.css'

export const CONTROLS_HIDE_MS = 3000

/**
 * The ride controls centred over the world. They fade out after a few idle seconds while riding, and are `inert`
 * while hidden, so a key press can only bring them back, never press a hidden button. They stay up before the
 * ride starts, while paused, and while focus is inside them.
 */
export default function RideControlsOverlay() {
  const status = useRideStore((s) => s.snapshot.status)
  const [focused, setFocused] = useState(false)
  const visible = useIdleVisible({
    hideAfterMs: CONTROLS_HIDE_MS,
    forceVisible: status === 'idle' || status === 'paused' || focused,
  })
  return (
    <div
      className={visible ? 'ride-controls-overlay' : 'ride-controls-overlay ride-controls-overlay--hidden'}
      inert={!visible}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <RideControls />
    </div>
  )
}
