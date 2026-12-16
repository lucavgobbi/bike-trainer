import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { IDBFactory, IDBKeyRange as FakeKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { RideMeta, RideSample } from '../record/types'
import { useViewStore } from '../record/viewStore'
import { useRideStore } from '../ride/rideStore'
import { resetSettingsStore } from '../state/settingsStore'
import { openAppDb } from '../storage/idb'
import { RideLibrary } from '../storage/rideLibrary'
import { rideMeta, rideSamples, START } from './ride.test-util'
import RidesPanel from './RidesPanel'

const encodeRideFit = vi.hoisted(() => vi.fn<(meta: RideMeta, samples: readonly RideSample[]) => Promise<Uint8Array>>())
const downloadBytes = vi.hoisted(() => vi.fn<(bytes: Uint8Array, fileName: string) => void>())
vi.mock('../record/fitExport', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../record/fitExport')>()),
  encodeRideFit,
}))
vi.mock('../record/download', () => ({ downloadBytes }))

const makeLib = () => {
  const factory = new IDBFactory()
  return new RideLibrary(() => openAppDb(factory))
}

async function store(lib: RideLibrary, id: string, startT: number, n = 30) {
  const s = rideSamples(n)
  await lib.saveMeta(rideMeta({ id, name: `Ride ${id}`, startT, endT: startT + n * 1000, distanceM: n * 10 }))
  await lib.appendSamples(id, 0, s)
}

beforeEach(() => {
  vi.stubGlobal('IDBKeyRange', FakeKeyRange)
  resetSettingsStore()
  encodeRideFit.mockReset()
  downloadBytes.mockReset()
  useViewStore.getState().close()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('lists finished rides newest first with duration and distance, skipping unfinished ones', async () => {
  const lib = makeLib()
  await store(lib, 'old', START)
  await store(lib, 'new', START + 86_400_000)
  await lib.saveMeta(rideMeta({ id: 'open', name: 'Unfinished', status: 'recording', endT: null }))
  render(<RidesPanel library={lib} />)
  const items = await screen.findAllByRole('listitem')
  expect(items).toHaveLength(2)
  expect(items[0]).toHaveTextContent('Ride new')
  expect(items[0]).toHaveTextContent('0:30')
  expect(items[0]).toHaveTextContent('0.3 km')
  expect(items[0]).toHaveTextContent('Route')
  expect(items[1]).toHaveTextContent('Ride old')
  expect(screen.queryByText(/Unfinished/)).toBeNull()
})

test('Open shows the ride in the summary view', async () => {
  const lib = makeLib()
  await store(lib, 'a', START)
  render(<RidesPanel library={lib} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Open Ride a' }))
  await waitFor(() => expect(useViewStore.getState().viewed?.meta.id).toBe('a'))
  expect(useViewStore.getState().viewed?.samples).toHaveLength(30)
})

test('Export FIT encodes the stored ride and downloads it', async () => {
  const lib = makeLib()
  await store(lib, 'a', START)
  const bytes = new Uint8Array([9])
  encodeRideFit.mockResolvedValue(bytes)
  render(<RidesPanel library={lib} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Export Ride a' }))
  await waitFor(() => expect(downloadBytes).toHaveBeenCalledWith(bytes, '2026-12-14-1830-Ride-a.fit'))
  expect(encodeRideFit.mock.calls[0][0].id).toBe('a')
  expect(encodeRideFit.mock.calls[0][1]).toHaveLength(30)
})

test('Delete asks first, then removes the ride and its samples', async () => {
  const lib = makeLib()
  await store(lib, 'a', START)
  render(<RidesPanel library={lib} />)
  const del = await screen.findByRole('button', { name: 'Delete ride Ride a' })
  fireEvent.click(del)
  expect(await lib.list()).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(screen.queryByRole('listitem')).toBeNull())
  expect(await lib.load('a')).toBeNull()
  expect(screen.getByText(/^No saved rides yet/)).toBeInTheDocument()
})

test('refreshes when a ride finishes saving', async () => {
  const lib = makeLib()
  render(<RidesPanel library={lib} />)
  expect(await screen.findByText(/^No saved rides yet/)).toBeInTheDocument()
  await store(lib, 'a', START)
  act(() => useRideStore.setState((s) => ({ savedCount: s.savedCount + 1 })))
  expect(await screen.findByText(/Ride a/)).toBeInTheDocument()
})

test('says so when storage is unavailable', async () => {
  vi.stubGlobal('indexedDB', undefined)
  render(<RidesPanel library={new RideLibrary(() => openAppDb(undefined))} />)
  expect(await screen.findByText("Rides can't be saved in this browser")).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Rides' })).queryByRole('listitem')).toBeNull()
})
