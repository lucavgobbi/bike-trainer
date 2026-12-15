import { useEffect, useRef, type ReactNode } from 'react'
import IconButton from './IconButton'
import './Modal.css'

interface Props {
  label: string
  open: boolean
  onClose(): void
  children: ReactNode
}

/**
 * A native modal `<dialog>` kept in sync with `open`. Esc and a backdrop click call `onClose`; the dialog closes
 * only when the owner flips `open`. Esc stops at the topmost dialog, so a modal over another leaves its parent open.
 * The content is mounted only while open.
 */
export default function Modal({ label, open, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the backdrop click is a mouse shortcut; Esc and the close button are the keyboard path
    <dialog
      ref={ref}
      className="modal"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      {open && (
        <>
          <header className="modal-header">
            <h2>{label}</h2>
            <IconButton action="close" label={`Close ${label}`} onClick={onClose} />
          </header>
          <div className="modal-body">{children}</div>
        </>
      )}
    </dialog>
  )
}
