import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useLiveStore } from '../state/liveStore'
import ByteInspector from './ByteInspector'

const entry = (n: number) => ({
  t: n, device: 'Dev', direction: 'in' as const, characteristic: 'X', hex: '00', decoded: `p${n}`,
})

beforeEach(() => {
  vi.useFakeTimers()
  useLiveStore.getState().byteLog.clear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

test('does not read the log while collapsed, or when it has not changed', () => {
  const log = useLiveStore.getState().byteLog
  const spy = vi.spyOn(log, 'entries')
  const { container } = render(<ByteInspector />)
  spy.mockClear()

  act(() => {
    log.add(entry(1))
    vi.advanceTimersByTime(1000)
  })
  expect(spy).not.toHaveBeenCalled() // collapsed

  const details = container.querySelector('details')!
  act(() => {
    details.open = true
    fireEvent(details, new Event('toggle'))
  })
  const afterOpen = spy.mock.calls.length
  expect(afterOpen).toBeGreaterThan(0)

  act(() => {
    vi.advanceTimersByTime(2000)
  })
  expect(spy.mock.calls.length).toBe(afterOpen) // unchanged log: no refresh

  act(() => {
    log.add(entry(2))
    vi.advanceTimersByTime(300)
  })
  expect(spy.mock.calls.length).toBeGreaterThan(afterOpen)
})
