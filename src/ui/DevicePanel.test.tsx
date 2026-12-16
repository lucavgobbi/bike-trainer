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

const trainerRow = () => document.querySelector('[data-kind="trainer"]') as HTMLElement

test('no device: Pair and Use simulated, no Disconnect, plain Not connected', () => {
  render(<DevicePanel />)
  const row = within(trainerRow())
  expect(row.getByRole('button', { name: 'Pair' })).toBeInTheDocument()
  expect(row.getByRole('button', { name: 'Use simulated' })).toBeInTheDocument()
  expect(row.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument()
  expect(row.getByText('Not connected')).toBeInTheDocument()
  expect(trainerRow().querySelector('.chip')).toBeNull()
})

test('attached: Disconnect only, one Connected badge', async () => {
  render(<DevicePanel />)
  await act(async () => {
    fireEvent.click(within(trainerRow()).getByRole('button', { name: 'Use simulated' }))
  })
  const row = within(trainerRow())
  expect(row.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument()
  expect(row.queryByRole('button', { name: 'Pair' })).not.toBeInTheDocument()
  expect(row.queryByRole('button', { name: 'Use simulated' })).not.toBeInTheDocument()
  expect(row.queryByText('Not connected')).not.toBeInTheDocument()
  expect(trainerRow().querySelectorAll('.chip')).toHaveLength(1)
  expect(row.getByText('Connected')).toBeInTheDocument()
})

test('attached but dropped: Connection lost', async () => {
  render(<DevicePanel />)
  await act(async () => {
    fireEvent.click(within(trainerRow()).getByRole('button', { name: 'Use simulated' }))
  })
  act(() => {
    useLiveStore.setState((st) => ({ status: { ...st.status, trainer: 'disconnected' } }))
  })
  expect(within(trainerRow()).getByText('Connection lost')).toBeInTheDocument()
})
