import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { SimTrainer } from '../devices/sim/simTrainer'
import { useLiveStore } from '../state/liveStore'
import TrainerControls from './TrainerControls'

afterEach(() => {
  cleanup()
  useLiveStore.getState().detach('trainer')
})

test('grade slider sends only on value-changing keys and only when the value changed', async () => {
  const trainer = new SimTrainer()
  await trainer.connect()
  const spy = vi.spyOn(trainer, 'setSimulation')
  useLiveStore.getState().attach(trainer)
  render(<TrainerControls />)
  const slider = screen.getByLabelText('Grade')

  fireEvent.keyUp(slider, { key: 'Tab' })
  fireEvent.keyUp(slider, { key: 'Shift' })
  expect(spy).not.toHaveBeenCalled()

  fireEvent.change(slider, { target: { value: '5' } })
  await act(async () => { fireEvent.keyUp(slider, { key: 'ArrowRight' }) })
  expect(spy).toHaveBeenCalledTimes(1)
  expect(spy).toHaveBeenCalledWith(5)

  fireEvent.keyUp(slider, { key: 'ArrowRight' }) // unchanged value
  fireEvent.pointerUp(slider)
  expect(spy).toHaveBeenCalledTimes(1)
})

test('slider resets and re-sends for a replaced trainer; a refused send can be retried', async () => {
  const first = new SimTrainer()
  await first.connect()
  const refuse = vi.spyOn(first, 'setSimulation').mockRejectedValueOnce(new Error('refused'))
  useLiveStore.getState().attach(first)
  render(<TrainerControls />)
  const slider = screen.getByLabelText('Grade')

  fireEvent.change(slider, { target: { value: '5' } })
  await act(async () => { fireEvent.pointerUp(slider) })
  await act(async () => { fireEvent.pointerUp(slider) }) // retry at the same value
  expect(refuse).toHaveBeenCalledTimes(2)

  const second = new SimTrainer()
  await second.connect()
  const spy = vi.spyOn(second, 'setSimulation')
  await act(async () => { useLiveStore.getState().attach(second) })
  expect((screen.getByLabelText('Grade') as HTMLInputElement).value).toBe('0')
  fireEvent.change(screen.getByLabelText('Grade'), { target: { value: '5' } })
  await act(async () => { fireEvent.pointerUp(screen.getByLabelText('Grade')) })
  expect(spy).toHaveBeenCalledWith(5)
})

test('grade is sent when the drag ends outside the slider (lost capture / cancel), once', async () => {
  const trainer = new SimTrainer()
  await trainer.connect()
  const spy = vi.spyOn(trainer, 'setSimulation')
  useLiveStore.getState().attach(trainer)
  render(<TrainerControls />)
  const slider = screen.getByLabelText('Grade')

  fireEvent.pointerDown(slider)
  fireEvent.change(slider, { target: { value: '7' } })
  await act(async () => {
    fireEvent.pointerUp(slider)
    fireEvent.lostPointerCapture(slider)
  })
  expect(spy).toHaveBeenCalledTimes(1)

  fireEvent.change(slider, { target: { value: '3' } })
  await act(async () => { fireEvent.pointerCancel(slider) })
  expect(spy).toHaveBeenCalledTimes(2)
  expect(spy).toHaveBeenLastCalledWith(3)

  // Only lostpointercapture fires (release outside, no pointerup on the slider).
  fireEvent.change(slider, { target: { value: '4' } })
  await act(async () => { fireEvent.lostPointerCapture(slider) })
  expect(spy).toHaveBeenLastCalledWith(4)
})
