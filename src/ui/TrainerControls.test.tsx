import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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
  fireEvent.keyUp(slider, { key: 'ArrowRight' })
  expect(spy).toHaveBeenCalledTimes(1)
  expect(spy).toHaveBeenCalledWith(5)

  fireEvent.keyUp(slider, { key: 'ArrowRight' }) // unchanged value
  fireEvent.pointerUp(slider)
  expect(spy).toHaveBeenCalledTimes(1)
})
