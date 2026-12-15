import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import IconButton, { type IconAction } from './IconButton'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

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

test('confirm: the first click arms, the second calls onClick once', () => {
  const onClick = vi.fn<() => void>()
  render(<IconButton action="remove" label="Delete x" confirm onClick={onClick} />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete x' }))
  expect(onClick).not.toHaveBeenCalled()
  const armed = screen.getByRole('button', { name: 'Delete x (click again to confirm)' })
  expect(armed).toHaveAttribute('data-armed', 'true')
  expect(armed).toHaveAttribute('title', 'Delete x (click again to confirm)')
  fireEvent.click(armed)
  expect(onClick).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', { name: 'Delete x' })).not.toHaveAttribute('data-armed')
})

test('confirm: the arm clears after 3 s and the next click only re-arms', () => {
  const onClick = vi.fn<() => void>()
  render(<IconButton action="remove" label="Delete x" confirm onClick={onClick} />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete x' }))
  act(() => {
    vi.advanceTimersByTime(3000)
  })
  const btn = screen.getByRole('button', { name: 'Delete x' })
  expect(btn).not.toHaveAttribute('data-armed')
  fireEvent.click(btn)
  expect(onClick).not.toHaveBeenCalled()
  expect(btn).toHaveAttribute('data-armed', 'true')
})

test('confirm: blur disarms', () => {
  const onClick = vi.fn<() => void>()
  render(<IconButton action="remove" label="Delete x" confirm onClick={onClick} />)
  const btn = screen.getByRole('button', { name: 'Delete x' })
  fireEvent.click(btn)
  expect(btn).toHaveAttribute('data-armed', 'true')
  fireEvent.blur(btn)
  expect(btn).not.toHaveAttribute('data-armed')
})

test('confirm: arming one button then clicking another arms the second and runs neither', () => {
  const a = vi.fn<() => void>()
  const b = vi.fn<() => void>()
  render(
    <>
      <IconButton action="remove" label="Delete a" confirm onClick={a} />
      <IconButton action="remove" label="Delete b" confirm onClick={b} />
    </>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Delete a' }))
  const second = screen.getByRole('button', { name: 'Delete b' })
  // A real click moves focus, so the first button blurs before the second one receives the click.
  fireEvent.blur(screen.getByRole('button', { name: 'Delete a (click again to confirm)' }))
  fireEvent.click(second)
  expect(a).not.toHaveBeenCalled()
  expect(b).not.toHaveBeenCalled()
  expect(second).toHaveAttribute('data-armed', 'true')
  expect(screen.getByRole('button', { name: 'Delete a' })).not.toHaveAttribute('data-armed')
})

test('disabled blocks clicks', () => {
  const onClick = vi.fn<() => void>()
  render(<IconButton action="add" label="Add" disabled onClick={onClick} />)
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(onClick).not.toHaveBeenCalled()
})

test('unmounting clears the arm timer', () => {
  const { unmount } = render(<IconButton action="remove" label="Delete x" confirm onClick={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete x' }))
  unmount()
  expect(vi.getTimerCount()).toBe(0)
})
