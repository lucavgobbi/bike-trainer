import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type JSX } from 'react'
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
  const [flip, setFlip] = useState({ up: false, left: false })
  const wrap = useRef<HTMLSpanElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const cancelBtn = useRef<HTMLButtonElement>(null)

  const close = useCallback((refocus: boolean) => {
    setOpen(false)
    if (refocus) trigger.current?.focus()
  }, [])

  // Keep the popover inside the modal (or viewport) by flipping it up and/or to the right edge.
  useLayoutEffect(() => {
    if (!open || !pop.current) return
    const r = pop.current.getBoundingClientRect()
    const bounds = wrap.current?.closest('dialog')?.getBoundingClientRect()
    const right = Math.min(window.innerWidth, bounds?.right ?? Infinity)
    const bottom = Math.min(window.innerHeight, bounds?.bottom ?? Infinity)
    setFlip({ up: r.bottom > bottom, left: r.right > right })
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
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener(OPENED, onOther)
    }
  }, [open, close, id])

  const handleClick = () => {
    if (!asks) {
      onClick()
      return
    }
    if (open) return close(false)
    document.dispatchEvent(new CustomEvent(OPENED, { detail: id }))
    setFlip({ up: false, left: false })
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
          className={`confirm-pop${flip.up ? ' confirm-pop--up' : ''}${flip.left ? ' confirm-pop--left' : ''}`}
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
