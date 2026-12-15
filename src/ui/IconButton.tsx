import { useEffect, useRef, useState, type JSX } from 'react'
import { CloseIcon, PlusIcon, TrashIcon, UndoIcon, UploadIcon } from './icons'
import './IconButton.css'

export type IconAction = 'add' | 'remove' | 'close' | 'cancel' | 'upload'

const ARM_MS = 3000

const ICONS: Record<IconAction, () => JSX.Element> = {
  add: PlusIcon,
  remove: TrashIcon,
  close: CloseIcon,
  cancel: UndoIcon,
  upload: UploadIcon,
}

export interface IconButtonProps {
  action: IconAction
  label: string
  onClick(): void
  /** Two-step: the first click arms the button, a second click within 3 s runs onClick. */
  confirm?: boolean
  disabled?: boolean
  className?: string
}

export default function IconButton({ action, label, onClick, confirm, disabled, className }: IconButtonProps) {
  const [armed, setArmed] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const disarm = () => {
    clearTimeout(timer.current)
    setArmed(false)
  }

  useEffect(() => () => clearTimeout(timer.current), [])

  const handleClick = () => {
    if (!confirm) {
      onClick()
      return
    }
    if (armed) {
      disarm()
      onClick()
      return
    }
    setArmed(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setArmed(false), ARM_MS)
  }

  const name = armed ? `${label} (click again to confirm)` : label
  const Icon = ICONS[action]
  return (
    <button
      type="button"
      className={`icon-btn icon-btn--${action}${className ? ` ${className}` : ''}`}
      aria-label={name}
      title={name}
      data-armed={armed ? 'true' : undefined}
      disabled={disabled}
      onClick={handleClick}
      onBlur={confirm ? disarm : undefined}
    >
      <Icon />
    </button>
  )
}
