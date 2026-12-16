import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { IDLE_SNAPSHOT, useRideStore } from '../ride/rideStore'
import { useRouteSelection } from '../route/selection'
import { resetSettingsStore } from '../state/settingsStore'
import { openAppDb } from '../storage/idb'
import { WorkoutLibrary } from '../storage/workoutLibrary'
import { BUILT_IN_WORKOUTS } from '../workout/builtins'
import OptionsDialog from './options/OptionsDialog'
import { useOptionsStore } from './options/optionsStore'
import WorkoutPanel from './WorkoutPanel'

const ZWO = `<workout_file><name>Zwift Thing</name><workout>
  <SteadyState Duration="600" Power="0.8"/><Warmup Duration="-1" PowerLow="0.4" PowerHigh="0.7"/><textevent message="hi"/>
</workout></workout_file>`
const CLEAN = `<workout_file><name>Clean</name><workout><SteadyState Duration="600" Power="0.8"/></workout></workout_file>`

const makeLib = () => {
  const factory = new IDBFactory()
  return new WorkoutLibrary(() => openAppDb(factory))
}
const file = (text: string, name = 'w.zwo') => new File([text], name, { type: 'application/xml' })
const upload = (f: File) =>
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [f] } })

beforeEach(() => {
  resetSettingsStore()
  useRouteSelection.getState().select(null)
})
afterEach(() => {
  cleanup()
  useOptionsStore.setState({ open: false, tab: 'sensors' })
  useRideStore.setState({ snapshot: IDLE_SNAPSHOT })
  vi.unstubAllGlobals()
})

test('lists the built-ins with charts and selects one', async () => {
  render(<WorkoutPanel library={makeLib()} />)
  const list = screen.getByRole('list', { name: 'Workout list' })
  expect(within(list).getAllByRole('listitem')).toHaveLength(BUILT_IN_WORKOUTS.length)
  expect(within(list).getAllByRole('img', { name: /^Chart of / })).toHaveLength(BUILT_IN_WORKOUTS.length)
  expect(within(list).getByRole('img', { name: 'Chart of Ramp Test' })).toBeInTheDocument()
  expect(screen.getByText('Endurance 45 · 45:00')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Select Endurance 45' }))
  expect(useRouteSelection.getState().workout?.id).toBe('builtin-endurance-45')
  expect(useRouteSelection.getState().route).not.toBeNull()
  expect(screen.getByText('Endurance 45', { selector: 'strong' })).toBeInTheDocument()
})

test('imports a .zwo, saves it, lists it and notes ignored elements', async () => {
  const library = makeLib()
  render(<WorkoutPanel library={library} />)
  upload(file(ZWO))
  expect(await screen.findByText('Imported · ignored 2 elements')).toBeInTheDocument()
  expect(screen.getByText('Zwift Thing · 10:00')).toBeInTheDocument()
  expect(await library.list()).toHaveLength(1)
  upload(file(CLEAN))
  expect(await screen.findByText('Imported')).toBeInTheDocument()
})

test('an invalid .zwo shows its message and stores nothing', async () => {
  const library = makeLib()
  render(<WorkoutPanel library={library} />)
  upload(file('not xml <<'))
  expect(await screen.findByRole('alert')).toHaveTextContent("isn't valid XML")
  upload(file('<workout_file><workout><FreeRide Duration="0"/></workout></workout_file>'))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('no valid steps'))
  expect(await library.list()).toEqual([])
})

test('duplicating a built-in saves an editable copy that can be edited and deleted with a confirm step', async () => {
  const library = makeLib()
  render(<WorkoutPanel library={library} />)
  fireEvent.click(screen.getByRole('button', { name: 'Duplicate Ramp Test' }))
  expect(await screen.findByText(/^Ramp Test \(copy\)/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Edit Ramp Test' })).not.toBeInTheDocument() // built-ins are read-only
  const [copy] = await library.list()
  expect(copy.builtIn).toBeUndefined()

  fireEvent.click(screen.getByRole('button', { name: 'Edit Ramp Test (copy)' }))
  fireEvent.change(screen.getByLabelText('Workout name'), { target: { value: 'Renamed' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText(/^Renamed · /)).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Workout editor' })).not.toBeInTheDocument()

  const del = screen.getByRole('button', { name: 'Delete workout Renamed' })
  fireEvent.click(del)
  expect(await library.list()).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await waitFor(async () => expect(await library.list()).toEqual([]))
})

test('New workout opens the editor and saving lists it', async () => {
  const library = makeLib()
  render(<WorkoutPanel library={library} />)
  fireEvent.click(screen.getByRole('button', { name: 'New workout' }))
  fireEvent.change(screen.getByLabelText('Workout name'), { target: { value: 'Fresh' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Fresh · 10:00')).toBeInTheDocument()
  expect((await library.list())[0].id).toMatch(/.+/)
})

test('saving an edit of the selected workout re-selects the edited version; import is gated while editing', async () => {
  const library = makeLib()
  await library.save({ id: 'mine', name: 'Mine', blocks: [{ kind: 'steady', durationS: 60, targetPct: 50 }] })
  render(<WorkoutPanel library={library} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Select Mine' }))
  const before = useRouteSelection.getState().workout
  fireEvent.click(screen.getByRole('button', { name: 'Edit Mine' }))
  expect(document.querySelector('input[type="file"]')).toBeDisabled()
  fireEvent.change(screen.getByLabelText('step 1 target % FTP'), { target: { value: '90' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(useRouteSelection.getState().workout).not.toBe(before))
  const now = useRouteSelection.getState().workout!
  expect(now.id).toBe('mine')
  expect(now.blocks).toEqual([{ kind: 'steady', durationS: 60, targetPct: 90 }])
  expect(document.querySelector('input[type="file"]')).toBeEnabled()
})

test('deleting the selected workout clears the selection', async () => {
  const library = makeLib()
  await library.save({ id: 'mine', name: 'Mine', blocks: [{ kind: 'steady', durationS: 60, targetPct: 50 }] })
  render(<WorkoutPanel library={library} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Select Mine' }))
  expect(useRouteSelection.getState().workout?.id).toBe('mine')
  const del = screen.getByRole('button', { name: 'Delete workout Mine' })
  fireEvent.click(del)
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(useRouteSelection.getState().workout).toBeNull())
})

test('deleting a workout needs a confirmation', async () => {
  const library = makeLib()
  await library.save({ id: 'mine', name: 'Mine', blocks: [{ kind: 'steady', durationS: 60, targetPct: 50 }] })
  render(<WorkoutPanel library={library} />)
  const del = await screen.findByRole('button', { name: 'Delete workout Mine' })
  fireEvent.click(del)
  expect(await library.list()).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await waitFor(async () => expect(await library.list()).toEqual([]))
})

test('the editor opens as a modal over Options and Esc closes only the editor', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  render(<OptionsDialog />)
  act(() => useOptionsStore.getState().show('workouts'))
  const newWorkout = screen.getByRole('button', { name: 'New workout' })
  await waitFor(() => expect(newWorkout).toBeEnabled())
  fireEvent.click(newWorkout)
  const editor = screen.getByRole('dialog', { name: 'Workout editor' })
  expect(within(editor).getByLabelText('Workout name')).toBeInTheDocument()
  fireEvent(editor, new Event('cancel', { cancelable: true }))
  expect(screen.queryByRole('dialog', { name: 'Workout editor' })).not.toBeInTheDocument()
  expect(screen.getByRole('dialog', { name: 'Options' })).toBeInTheDocument()
  expect(useOptionsStore.getState()).toMatchObject({ open: true, tab: 'workouts' })
  expect(screen.getByRole('tab', { name: 'Workouts' })).toHaveAttribute('aria-selected', 'true')
})

test('everything is disabled while a ride is riding or paused', async () => {
  render(<WorkoutPanel library={makeLib()} />)
  act(() => useRideStore.setState({ snapshot: { ...IDLE_SNAPSHOT, status: 'riding' } }))
  expect(screen.getByRole('button', { name: 'Select Endurance 45' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'New workout' })).toBeDisabled()
  expect(document.querySelector('input[type="file"]')).toBeDisabled()
  expect(screen.getByText('Stop the ride to change workouts')).toBeInTheDocument()
  act(() => useRideStore.setState({ snapshot: { ...IDLE_SNAPSHOT, status: 'paused' } }))
  expect(screen.getByRole('button', { name: 'Select Endurance 45' })).toBeDisabled()
})

test('without browser storage built-ins still work', async () => {
  vi.stubGlobal('indexedDB', undefined)
  render(<WorkoutPanel library={new WorkoutLibrary()} />)
  expect(await screen.findByText("Workouts can't be saved in this browser")).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Select Endurance 45' })).toBeEnabled()
})
