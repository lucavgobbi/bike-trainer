import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type JSX } from 'react'
import { placePopover } from './placePopover'
import { CloseIcon, PlusIcon, TrashIcon, UndoIcon, UploadIcon } from './icons'
import './IconButton.css'

export type IconAction = 'add' | 'remove' | 'close' | 'cancel' | 'upload'

const ICONS: Record<IconAction, () => JSX.Element> = {
  add: PlusIcon,
  remove: TrashIcon,
  close: CloseIcon,
  cancel: UndoIcon,
  upload: UploadIcon,
}

/** Fired when a confirm popover opens, so any other open one closes (one at a time). */
const OPENED = 'iconbutton-confirm-opened'

export interface IconButtonProps {
  action: IconAction
  label: string
  onClick(): void
  /** `action="remove"` always asks first; this is the confirming button's text ("Delete" by default). */
  confirmText?: string
  disabled?: boolean
  className?: string
}

export default function IconButton({ action, label, onClick, confirmText = 'Delete', disabled, className }: IconButtonProps) {
  const asks = action === 'remove'
  const id = useId()
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const wrap = useRef<HTMLSpanElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const cancelBtn = useRef<HTMLButtonElement>(null)

  const close = useCallback((refocus: boolean) => {
    setOpen(false)
    if (refocus) trigger.current?.focus()
  }, [])

  // Fixed position from the trigger's rect, so scrolling ancestors cannot clip it.
  useLayoutEffect(() => {
    if (!open || !pop.current || !trigger.current) return
    const size = pop.current.getBoundingClientRect()
    const { top, left } = placePopover(trigger.current.getBoundingClientRect(), size, { width: window.innerWidth, height: window.innerHeight })
    setPos({ top, left })
    cancelBtn.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Only the popover closes: keep the Esc from reaching the parent dialog.
      e.preventDefault()
      e.stopPropagation()
      close(true)
    }
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) close(false)
    }
    const onOther = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== id) close(false)
    }
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('mousedown', onDown)
    document.addEventListener(OPENED, onOther)
    const onMove = () => close(false)
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener(OPENED, onOther)
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
    }
  }, [open, close, id])

  const handleClick = () => {
    if (!asks) {
      onClick()
      return
    }
    if (open) return close(false)
    document.dispatchEvent(new CustomEvent(OPENED, { detail: id }))
    setPos(null)
    setOpen(true)
  }

  const Icon = ICONS[action]
  const button = (
    <button
      ref={trigger}
      type="button"
      className={`icon-btn icon-btn--${action}${className ? ` ${className}` : ''}`}
      aria-label={label}
      title={label}
      aria-haspopup={asks ? 'dialog' : undefined}
      aria-expanded={asks ? open : undefined}
      disabled={disabled}
      onClick={handleClick}
    >
      <Icon />
    </button>
  )
  if (!asks) return button

  const question = `${label}?`
  return (
    <span className="confirm-anchor" ref={wrap}>
      {button}
      {open && (
        <div
          ref={pop}
          role="alertdialog"
          aria-label={question}
          aria-describedby={`${id}-text`}
          className="confirm-pop"
          style={pos ?? { top: 0, left: 0, visibility: 'hidden' }}
        >
          <p id={`${id}-text`}>{question}</p>
          <div className="confirm-actions">
            <button type="button" ref={cancelBtn} onClick={() => close(true)}>Cancel</button>
            <button
              type="button"
              className="danger"
              onClick={() => {
                close(false)
                onClick()
              }}
            >
              {confirmText}
            </button>
          </div>
        </div>
      )}
    </span>
  )
}
