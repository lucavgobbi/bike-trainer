import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { RideMeta, RideSample } from '../record/types'
import { resetSettingsStore, useSettingsStore } from '../state/settingsStore'
import { rideMeta, rideSamples } from './ride.test-util'
import RideSummary from './RideSummary'

const encodeRideFit = vi.hoisted(() => vi.fn<(meta: RideMeta, samples: readonly RideSample[]) => Promise<Uint8Array>>())
const downloadBytes = vi.hoisted(() => vi.fn<(bytes: Uint8Array, fileName: string) => void>())
vi.mock('../record/fitExport', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../record/fitExport')>()),
  encodeRideFit,
}))
vi.mock('../record/download', () => ({ downloadBytes }))

const meta = rideMeta
const samples = rideSamples

beforeEach(() => {
  resetSettingsStore()
  encodeRideFit.mockReset()
  downloadBytes.mockReset()
})
afterEach(cleanup)

test('shows totals, laps and charts', () => {
  render(<RideSummary meta={meta()} samples={samples(120)} onDone={() => {}} />)
  expect(screen.getByRole('heading', { name: 'Lake loop' })).toBeInTheDocument()
  const tile = (label: string) => screen.getAllByText(label)[0].nextElementSibling
  expect(tile('Moving time')).toHaveTextContent('2:00')
  expect(tile('Distance')).toHaveTextContent('1.2 km')
  expect(tile('Avg power')).toHaveTextContent('200 W')
  expect(tile('NP')).toHaveTextContent('200 W')
  expect(tile('Avg heart rate')).toHaveTextContent('140 bpm')
  expect(tile('Avg cadence')).toHaveTextContent('90 rpm')
  expect(tile('Elevation gain')).toHaveTextContent('119 m')
  const laps = screen.getByRole('table', { name: 'Laps' })
  expect(within(laps).getByText('Ride')).toBeInTheDocument()
  for (const name of ['Power chart', 'Heart rate chart', 'Speed chart', 'Elevation chart']) {
    expect(screen.getByRole('img', { name })).toBeInTheDocument()
  }
})

test('a workout ride has no elevation chart or gain, and gaps show as dashes', () => {
  const w = meta({ mode: 'workout' })
  render(<RideSummary meta={w} samples={samples(60, () => ({ powerW: null, hrBpm: null, cadenceRpm: null, eleM: null }))} onDone={() => {}} />)
  expect(screen.queryByText('Elevation gain')).toBeNull()
  expect(screen.queryByRole('img', { name: 'Elevation chart' })).toBeNull()
  expect(screen.queryByRole('img', { name: 'Power chart' })).toBeNull()
  expect(screen.getAllByText('Avg power')[0].nextElementSibling).toHaveTextContent('—')
})

test('uses imperial units', () => {
  useSettingsStore.setState({ unitSystem: 'imperial' })
  render(<RideSummary meta={meta()} samples={samples(120)} onDone={() => {}} />)
  expect(screen.getByText('Distance').nextElementSibling).toHaveTextContent('0.7 mi')
  expect(screen.getByText('Elevation gain').nextElementSibling).toHaveTextContent('ft')
})

test('Export FIT encodes this ride and downloads it under its file name', async () => {
  const bytes = new Uint8Array([1, 2, 3])
  encodeRideFit.mockResolvedValue(bytes)
  const m = meta()
  const s = samples(10)
  render(<RideSummary meta={m} samples={s} onDone={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Export FIT' }))
  await waitFor(() => expect(downloadBytes).toHaveBeenCalledWith(bytes, '2026-12-14-1830-Lake-loop.fit'))
  expect(encodeRideFit).toHaveBeenCalledWith(m, s)
})

test('an export failure is shown', async () => {
  encodeRideFit.mockRejectedValue(new Error('boom'))
  render(<RideSummary meta={meta()} samples={samples(10)} onDone={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Export FIT' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not export: boom')
  expect(downloadBytes).not.toHaveBeenCalled()
})

test('Close summary calls onDone', () => {
  const onDone = vi.fn<() => void>()
  render(<RideSummary meta={meta()} samples={samples(10)} onDone={onDone} />)
  fireEvent.click(screen.getByRole('button', { name: 'Close summary' }))
  expect(onDone).toHaveBeenCalledOnce()
})
