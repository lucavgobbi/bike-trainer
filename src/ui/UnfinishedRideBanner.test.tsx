import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { IDBFactory, IDBKeyRange as FakeKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useViewStore } from '../record/viewStore'
import { openAppDb } from '../storage/idb'
import { RideLibrary } from '../storage/rideLibrary'
import { rideMeta, rideSamples } from './ride.test-util'
import { useRideStore } from '../ride/rideStore'
import RidesPanel from './RidesPanel'
import UnfinishedRideBanner from './UnfinishedRideBanner'

const makeLib = () => {
  const factory = new IDBFactory()
  return new RideLibrary(() => openAppDb(factory))
}

/** A ride that was recording when the page went away: 150 samples, the last chunk partial. */
async function storeUnfinished(lib: RideLibrary, id = 'u1') {
  await lib.saveMeta(rideMeta({ id, name: 'Interrupted', status: 'recording', endT: null }))
  await lib.appendSamples(id, 0, rideSamples(150))
}

/** Discard is two-step: the first click arms it, the second discards. */
async function discardRide() {
  const btn = await screen.findByRole('button', { name: /^Discard unfinished ride from / })
  fireEvent.click(btn)
  expect(btn).toHaveAttribute('data-armed', 'true')
  fireEvent.click(btn)
}

beforeEach(() => {
  vi.stubGlobal('IDBKeyRange', FakeKeyRange)
  useViewStore.getState().close()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('shows nothing when there is no unfinished ride', async () => {
  const lib = makeLib()
  await lib.saveMeta(rideMeta())
  const { container } = render(<UnfinishedRideBanner library={lib} />)
  await new Promise((r) => setTimeout(r, 20))
  expect(container).toBeEmptyDOMElement()
})

test('announces an unfinished ride with its start time and length', async () => {
  const lib = makeLib()
  await storeUnfinished(lib)
  render(<UnfinishedRideBanner library={lib} />)
  expect(await screen.findByText(/^Unfinished ride from \d{1,2}:30.* \(3 min\)$/)).toBeInTheDocument()
})

test('Save finishes the ride from what was autosaved and opens its summary', async () => {
  const lib = makeLib()
  await storeUnfinished(lib)
  const saved = (await lib.load('u1'))!.samples
  render(<UnfinishedRideBanner library={lib} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
  await waitFor(() => expect(useViewStore.getState().viewed).not.toBeNull())
  const viewed = useViewStore.getState().viewed!
  expect(viewed.samples).toEqual(saved)
  expect(viewed.meta.status).toBe('finished')
  expect(viewed.meta.endT).toBe(saved.at(-1)!.t)
  expect(viewed.meta.distanceM).toBe(1500)
  const stored = await lib.load('u1')
  expect(stored!.meta.status).toBe('finished')
  expect(stored!.samples).toEqual(saved)
  expect(await lib.unfinished()).toEqual([])
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
})

test('Discard deletes the ride and all its samples', async () => {
  const lib = makeLib()
  await storeUnfinished(lib)
  render(<UnfinishedRideBanner library={lib} />)
  await discardRide()
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Discard unfinished ride/ })).toBeNull())
  expect(await lib.load('u1')).toBeNull()
  expect(await lib.list()).toEqual([])
  expect(useViewStore.getState().viewed).toBeNull()
})

test('a recovered ride appears in the Rides list right after Save', async () => {
  const lib = makeLib()
  await storeUnfinished(lib)
  render(
    <>
      <UnfinishedRideBanner library={lib} />
      <RidesPanel library={lib} />
    </>,
  )
  expect(await screen.findByText('No saved rides yet')).toBeInTheDocument()
  fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('button', { name: 'Open Interrupted' })).toBeInTheDocument()
})

test('a discarded ride triggers a list refresh', async () => {
  const lib = makeLib()
  await storeUnfinished(lib)
  const before = useRideStore.getState().savedCount
  render(<UnfinishedRideBanner library={lib} />)
  await discardRide()
  await waitFor(() => expect(useRideStore.getState().savedCount).toBe(before + 1))
})

test('each unfinished ride gets its own entry', async () => {
  const lib = makeLib()
  await storeUnfinished(lib, 'a')
  await storeUnfinished(lib, 'b')
  render(<UnfinishedRideBanner library={lib} />)
  expect(await screen.findAllByRole('button', { name: 'Save' })).toHaveLength(2)
})
