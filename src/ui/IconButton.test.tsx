import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import IconButton, { type IconAction } from './IconButton'
import Modal from './Modal'

afterEach(cleanup)

test.each<IconAction>(['add', 'remove', 'close', 'cancel', 'upload'])('%s renders its class, aria-label and title', (action) => {
  render(<IconButton action={action} label="Do it" onClick={() => {}} />)
  const btn = screen.getByRole('button', { name: 'Do it' })
  expect(btn).toHaveClass('icon-btn', `icon-btn--${action}`)
  expect(btn).toHaveAttribute('title', 'Do it')
  expect(btn.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
})

test('click calls onClick', () => {
  const onClick = vi.fn<() => void>()
  render(<IconButton action="add" label="Add" onClick={onClick} />)
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(onClick).toHaveBeenCalledOnce()
})

test('remove opens a confirm popover instead of calling onClick', () => {
  const onClick = vi.fn<() => void>()
  render(<IconButton action="remove" label="Delete x" onClick={onClick} />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete x' }))
  expect(onClick).not.toHaveBeenCalled()
  const pop = screen.getByRole('alertdialog', { name: 'Delete x?' })
  expect(pop).toHaveTextContent('Delete x?')
  expect(pop).toHaveAttribute('aria-describedby')
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
})

test('confirm runs onClick once and closes; confirmText customises the button', () => {
  const onClick = vi.fn<() => void>()
  render(<IconButton action="remove" label="Clear log" confirmText="Clear" onClick={onClick} />)
  fireEvent.click(screen.getByRole('button', { name: 'Clear log' }))
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
  expect(onClick).toHaveBeenCalledOnce()
  expect(screen.queryByRole('alertdialog')).toBeNull()
})

test('the default confirm button says Delete', () => {
  render(<IconButton action="remove" label="Delete x" onClick={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete x' }))
  expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('danger')
})

test('Cancel closes the popover without calling onClick', () => {
  const onClick = vi.fn<() => void>()
  render(<IconButton action="remove" label="Delete x" onClick={onClick} />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete x' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('alertdialog')).toBeNull()
  expect(onClick).not.toHaveBeenCalled()
})

test('Esc closes only the popover: the parent dialog never sees it', () => {
  const onClick = vi.fn<() => void>()
  const parentKey = vi.fn<() => void>()
  render(
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- stands in for the parent dialog
    <div onKeyDown={parentKey}>
      <IconButton action="remove" label="Delete x" onClick={onClick} />
    </div>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Delete x' }))
  fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: 'Escape' })
  expect(screen.queryByRole('alertdialog')).toBeNull()
  expect(onClick).not.toHaveBeenCalled()
  expect(parentKey).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Delete x' })).toHaveFocus()
})

test('Esc inside a modal leaves the modal open', () => {
  const onClose = vi.fn<() => void>()
  render(
    <Modal label="Rides" open onClose={onClose}>
      <IconButton action="remove" label="Delete x" onClick={() => {}} />
    </Modal>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Delete x' }))
  fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: 'Escape' })
  expect(screen.queryByRole('alertdialog')).toBeNull()
  expect(onClose).not.toHaveBeenCalled()
})

test('a click outside closes the popover', () => {
  const onClick = vi.fn<() => void>()
  render(<IconButton action="remove" label="Delete x" onClick={onClick} />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete x' }))
  fireEvent.mouseDown(document.body)
  expect(screen.queryByRole('alertdialog')).toBeNull()
  expect(onClick).not.toHaveBeenCalled()
})

test('only one popover is open at a time', () => {
  const a = vi.fn<() => void>()
  const b = vi.fn<() => void>()
  render(
    <>
      <IconButton action="remove" label="Delete a" onClick={a} />
      <IconButton action="remove" label="Delete b" onClick={b} />
    </>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Delete a' }))
  fireEvent.click(screen.getByRole('button', { name: 'Delete b' }))
  expect(screen.getAllByRole('alertdialog')).toHaveLength(1)
  expect(screen.getByRole('alertdialog', { name: 'Delete b?' })).toBeInTheDocument()
  expect(a).not.toHaveBeenCalled()
  expect(b).not.toHaveBeenCalled()
})

test('disabled blocks clicks', () => {
  const onClick = vi.fn<() => void>()
  render(<IconButton action="add" label="Add" disabled onClick={onClick} />)
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(onClick).not.toHaveBeenCalled()
})
