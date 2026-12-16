export interface Box { top: number; left: number; right: number; bottom: number }

const GAP = 8

/** Fixed-position coordinates for a popover under `anchor`, flipped above when it won't fit, clamped to the viewport. */
export function placePopover(anchor: Box, size: { width: number; height: number }, view: { width: number; height: number }) {
  const below = anchor.bottom + GAP
  const above = anchor.top - GAP - size.height
  const top = below + size.height <= view.height || above < 0 ? below : above
  const left = Math.max(GAP, Math.min(anchor.left, view.width - size.width - GAP))
  return { top, left }
}
