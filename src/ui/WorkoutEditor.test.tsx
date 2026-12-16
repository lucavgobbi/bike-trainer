import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { Workout } from '../workout/types'
import WorkoutEditor from './WorkoutEditor'
import { parseMmSs } from './workoutTime'

afterEach(cleanup)

const base: Workout = { id: 'id1', name: 'Mine', blocks: [{ kind: 'steady', durationS: 600, targetPct: 75 }] }

function setup(initial: Workout = base) {
  const onSave = vi.fn<(w: Workout) => void>()
  const onCancel = vi.fn<() => void>()
  render(<WorkoutEditor initial={initial} ftpW={200} onSave={onSave} onCancel={onCancel} />)
  return { onSave, onCancel }
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
/** Remove buttons ask first: click it, then confirm in the popover. */
const del = (name: string) => {
  click(name)
  click('Delete')
}
const addStep = (kind: string, menu = 'Add step') => {
  click(menu)
  fireEvent.click(screen.getByRole('menuitem', { name: kind }))
}
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

test('parseMmSs reads m:ss and plain seconds, NaN otherwise', () => {
  expect(parseMmSs('5:30')).toBe(330)
  expect(parseMmSs('0:45')).toBe(45)
  expect(parseMmSs('90')).toBe(90)
  expect(parseMmSs('1:75')).toBeNaN()
  expect(parseMmSs('abc')).toBeNaN()
  expect(parseMmSs('')).toBeNaN()
})

test('shows watts from FTP, the total and a chart; saves the workout', () => {
  const { onSave } = setup()
  expect(screen.getByText('= 150 W')).toBeInTheDocument()
  expect(screen.getByText('Total 10:00')).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Workout chart' })).toBeInTheDocument()
  type('step 1 target % FTP', '100')
  expect(screen.getByText('= 200 W')).toBeInTheDocument()
  type('step 1 duration', '2:30')
  expect(screen.getByText('Total 2:30')).toBeInTheDocument()
  click('Save')
  expect(onSave).toHaveBeenCalledWith({ id: 'id1', name: 'Mine', blocks: [{ kind: 'steady', durationS: 150, targetPct: 100 }] })
})

test('adds, reorders with buttons and deletes steps', () => {
  const { onSave } = setup()
  addStep('Ramp')
  addStep('Free')
  expect(screen.getByLabelText('step 3 duration')).toBeInTheDocument()
  click('Move step 3 up') // free before ramp
  click('Move step 1 down') // steady after free
  del('Delete step 3') // drops the ramp
  expect(screen.queryByLabelText('step 3 duration')).not.toBeInTheDocument()
  click('Save')
  const saved = onSave.mock.calls[0][0] as Workout
  expect(saved.blocks.map((b) => b.kind)).toEqual(['free', 'steady'])
})

test('a repeat holds its own steps and expands to the chart', () => {
  const { onSave } = setup({ ...base, blocks: [] })
  addStep('Repeat block')
  const repeat = screen.getByRole('group', { name: 'Repeat 1' })
  expect(within(repeat).getByLabelText('repeat 1 step 2 duration')).toBeInTheDocument()
  type('Repeat 1 count', '4')
  type('repeat 1 step 1 duration', '1:00')
  type('repeat 1 step 2 duration', '0:30')
  addStep('Ramp', 'Add step to repeat 1')
  del('Delete repeat 1 step 3')
  click('Move repeat 1 step 2 up')
  expect(screen.getByText('Total 6:00')).toBeInTheDocument()
  click('Save')
  const saved = onSave.mock.calls[0][0] as Workout
  expect(saved.blocks).toEqual([
    {
      kind: 'repeat',
      count: 4,
      steps: [
        { kind: 'steady', durationS: 30, targetPct: 75 },
        { kind: 'steady', durationS: 60, targetPct: 75 },
      ],
    },
  ])
})

test('validation messages block saving', () => {
  const { onSave } = setup()
  type('step 1 duration', '0:00')
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  expect(screen.getByRole('list', { name: 'Problems' })).toHaveTextContent(/duration/)
  expect(screen.getByRole('img', { name: 'Workout chart' })).toBeInTheDocument() // last valid chart stays
  type('step 1 duration', '1:00')
  type('step 1 target % FTP', '400')
  expect(screen.getByRole('list', { name: 'Problems' })).toHaveTextContent(/target/)
  type('step 1 target % FTP', '80')
  type('Workout name', '  ')
  expect(screen.getByRole('list', { name: 'Problems' })).toHaveTextContent(/name/)
  type('Workout name', 'Fine')
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(onSave).toHaveBeenCalledTimes(1)
  // Empty workout.
  del('Delete step 1')
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  expect(screen.getByRole('list', { name: 'Problems' })).toHaveTextContent(/at least one step/)
})

test('drag and drop reorders top-level steps', () => {
  const { onSave } = setup({ ...base, blocks: [{ kind: 'steady', durationS: 60, targetPct: 50 }, { kind: 'free', durationS: 60 }] })
  const rows = document.querySelectorAll('.editor-rows > .editor-row')
  fireEvent.dragStart(rows[0])
  fireEvent.dragOver(rows[1])
  fireEvent.drop(rows[1])
  click('Save')
  expect((onSave.mock.calls[0][0] as Workout).blocks.map((b) => b.kind)).toEqual(['free', 'steady'])
})

test('a drag from another scope is not accepted, and drag end clears the drag', () => {
  const { onSave } = setup({
    ...base,
    blocks: [
      { kind: 'free', durationS: 60 },
      { kind: 'repeat', count: 2, steps: [{ kind: 'steady', durationS: 30, targetPct: 50 }, { kind: 'free', durationS: 30 }] },
    ],
  })
  const top = document.querySelector('.editor-rows > .editor-row') as HTMLElement
  const inner = document.querySelectorAll('.editor-repeat .editor-rows > .editor-row')
  // top-level step over a repeat's inner row: dragover is not cancelled (so the drop is refused)
  fireEvent.dragStart(top)
  expect(fireEvent.dragOver(inner[1])).toBe(true) // true = default not prevented
  fireEvent.drop(inner[1])
  // a stale drag does nothing after dragend
  fireEvent.dragEnd(top)
  fireEvent.drop(document.querySelectorAll('.editor-rows > .editor-row')[0])
  // same-scope dragover is accepted
  fireEvent.dragStart(inner[0])
  expect(fireEvent.dragOver(inner[1])).toBe(false)
  fireEvent.dragEnd(inner[0])
  click('Save')
  const saved = onSave.mock.calls[0][0] as Workout
  expect(saved.blocks.map((b) => b.kind)).toEqual(['free', 'repeat'])
  expect(saved.blocks[1].kind === 'repeat' && saved.blocks[1].steps.map((s) => s.kind)).toEqual(['steady', 'free'])
})

test('cancel reports back', () => {
  const { onCancel } = setup()
  click('Cancel editing')
  expect(onCancel).toHaveBeenCalled()
})

test('the Add step menu adds each kind', () => {
  const { onSave } = setup({ ...base, blocks: [] })
  addStep('Steady')
  addStep('Ramp')
  addStep('Free')
  addStep('Repeat block')
  click('Save')
  expect((onSave.mock.calls[0][0] as Workout).blocks.map((b) => b.kind)).toEqual(['steady', 'ramp', 'free', 'repeat'])
})

test('the repeat menu only offers steady and ramp', () => {
  setup({ ...base, blocks: [{ kind: 'repeat', count: 2, steps: [{ kind: 'steady', durationS: 60, targetPct: 75 }] }] })
  click('Add step to repeat 1')
  expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Steady', 'Ramp'])
})

test('Esc closes the add menu without adding anything', () => {
  setup()
  click('Add step')
  expect(screen.getByRole('menu')).toBeInTheDocument()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('step 2 duration')).not.toBeInTheDocument()
})

test('an outside click closes the add menu', () => {
  setup()
  click('Add step')
  fireEvent.mouseDown(document.body)
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
})
