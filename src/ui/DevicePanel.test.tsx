import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { useLiveStore } from '../state/liveStore'
import DevicePanel from './DevicePanel'

afterEach(() => {
  cleanup()
  useLiveStore.getState().detach('trainer')
  vi.unstubAllGlobals()
})

test("'Use simulated' clears the row's previous error", async () => {
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('navigator', {
    ...navigator,
    bluetooth: { requestDevice: () => Promise.reject(new Error('boom')) },
  })
  render(<DevicePanel />)
  const row = document.querySelector('[data-kind="trainer"]') as HTMLElement

  await act(async () => {
    fireEvent.click(within(row).getByRole('button', { name: 'Pair' }))
  })
  expect(within(row).getByText('boom')).toBeInTheDocument()

  fireEvent.click(within(row).getByRole('button', { name: 'Use simulated' }))
  expect(within(row).queryByText('boom')).not.toBeInTheDocument()
  expect(screen.getByText('Sim Trainer')).toBeInTheDocument()
})
