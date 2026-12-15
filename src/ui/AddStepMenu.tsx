import { useEffect, useRef, useState } from 'react'
import IconButton from './IconButton'

export type StepKind = 'steady' | 'ramp' | 'free' | 'repeat'

const KIND_LABELS: Record<StepKind, string> = {
  steady: 'Steady',
  ramp: 'Ramp',
  free: 'Free',
  repeat: 'Repeat block',
}

interface Props {
  label: string
  kinds: readonly StepKind[]
  onAdd(kind: StepKind): void
  disabled?: boolean
}

/** A green add button that opens a small menu of step kinds. */
export default function AddStepMenu({ label, kinds, onAdd, disabled }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Esc closes the menu only, not a dialog around it.
      e.stopPropagation()
      setOpen(false)
    }
    const onPointer = (e: PointerEvent | MouseEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('mousedown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [open])

  return (
    <div className="add-step-menu" ref={root}>
      <IconButton action="add" label={label} disabled={disabled} onClick={() => setOpen((o) => !o)} />
      {open && (
        <div role="menu" aria-label={label} className="add-step-menu__list">
          {kinds.map((kind) => (
            <button
              key={kind}
              type="button"
              role="menuitem"
              onClick={() => {
                onAdd(kind)
                setOpen(false)
              }}
            >
              {KIND_LABELS[kind]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
