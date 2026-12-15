import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useRouteSelection } from '../route/selection'
import { resetSettingsStore } from '../state/settingsStore'
import { openAppDb } from '../storage/idb'
import { RouteLibrary } from '../storage/routeLibrary'
import RoutePanel from './RoutePanel'

const trk = (pts: [number, number, number][]) =>
  `<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Morning Loop</name><trkseg>${pts
    .map(([lat, lon, ele]) => `<trkpt lat="${lat}" lon="${lon}"><ele>${ele}</ele></trkpt>`)
    .join('')}</trkseg></trk></gpx>`
const VALID = trk([[51.5, -0.1, 10], [51.501, -0.1, 12], [51.502, -0.1, 15], [51.503, -0.1, 14]])
const SHORT = trk([[51.5, -0.1, 10], [51.50054, -0.1, 11]]) // ≈ 60 m
const ONE = trk([[51.5, -0.1, 10]])

const file = (text: string, name = 'loop.gpx') => new File([text], name, { type: 'application/gpx+xml' })
function makeLib() {
  const factory = new IDBFactory()
  return new RouteLibrary(() => openAppDb(factory))
}
function upload(f: File) {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [f] } })
}

beforeEach(() => {
  resetSettingsStore()
  useRouteSelection.getState().select(null)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('a valid GPX is stored, listed, selected and drawn', async () => {
  const library = makeLib()
  render(<RoutePanel library={library} />)
  upload(file(VALID))
  expect(await screen.findByText(/Morning Loop ·/)).toBeInTheDocument()
  expect(await library.list()).toHaveLength(1)
  expect(screen.getByRole('img', { name: 'Elevation profile' })).toBeInTheDocument()
  expect(useRouteSelection.getState().route?.name).toBe('Morning Loop')
})

test.each([
  ['not xml <<', /not valid GPX/],
  [ONE, /too short|No track/],
  [SHORT, /too short/],
])('bad file %#: alert and nothing stored', async (text, pattern) => {
  const library = makeLib()
  render(<RoutePanel library={library} />)
  upload(file(text))
  expect(await screen.findByRole('alert')).toHaveTextContent(pattern)
  expect(await library.list()).toEqual([])
  expect(useRouteSelection.getState().route).toBeNull()
})

test('delete needs a second click', async () => {
  const library = makeLib()
  render(<RoutePanel library={library} />)
  upload(file(VALID))
  await screen.findByText(/Morning Loop ·/)
  const item = screen.getByText(/Morning Loop ·/).closest('li') as HTMLElement
  const del = within(item).getByRole('button', { name: 'Delete route Morning Loop' })
  fireEvent.click(del)
  expect(await library.list()).toHaveLength(1)
  expect(del).toHaveAttribute('data-armed', 'true')
  fireEvent.click(del)
  await waitFor(() => expect(screen.queryByText(/Morning Loop ·/)).toBeNull())
  expect(await library.list()).toEqual([])
})

test('arming delete on one route then clicking delete on another arms the second and deletes neither', async () => {
  const library = makeLib()
  render(<RoutePanel library={library} />)
  upload(file(VALID))
  await screen.findByText(/Morning Loop ·/)
  upload(file(trk([[52.5, -0.1, 10], [52.501, -0.1, 12], [52.502, -0.1, 15], [52.503, -0.1, 14]]).replace('Morning Loop', 'Evening Loop'), 'evening.gpx'))
  await screen.findByText(/Evening Loop ·/)
  const a = screen.getByRole('button', { name: 'Delete route Morning Loop' })
  const b = screen.getByRole('button', { name: 'Delete route Evening Loop' })
  fireEvent.click(a)
  expect(a).toHaveAttribute('data-armed', 'true')
  // A real click moves focus, so the first button blurs before the second one is clicked.
  fireEvent.blur(a)
  fireEvent.click(b)
  expect(b).toHaveAttribute('data-armed', 'true')
  expect(a).not.toHaveAttribute('data-armed')
  expect(await library.list()).toHaveLength(2)
})

test('select loads a stored route', async () => {
  const library = makeLib()
  render(<RoutePanel library={library} />)
  upload(file(VALID))
  await screen.findByText(/Morning Loop ·/)
  useRouteSelection.getState().select(null)
  fireEvent.click(screen.getByRole('button', { name: 'Select' }))
  await waitFor(() => expect(useRouteSelection.getState().route?.name).toBe('Morning Loop'))
})

test('without storage the demo route and file loading still work', async () => {
  vi.stubGlobal('indexedDB', undefined)
  render(<RoutePanel />)
  expect(await screen.findByText(/can't be saved/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Ride demo route' }))
  expect(useRouteSelection.getState().route?.name).toBe('Demo route')
  expect(screen.getByRole('img', { name: 'Elevation profile' })).toBeInTheDocument()
  upload(file(VALID))
  await waitFor(() => expect(useRouteSelection.getState().route?.name).toBe('Morning Loop'))
})
