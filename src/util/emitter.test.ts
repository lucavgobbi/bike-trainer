import { expect, test, vi } from 'vitest'
import { Emitter } from './emitter'

test('delivers to subscribers and stops after unsubscribe', () => {
  const e = new Emitter<number>()
  const cb = vi.fn<(v: number) => void>()
  const off = e.on(cb)
  e.emit(1)
  off()
  e.emit(2)
  expect(cb).toHaveBeenCalledTimes(1)
  expect(cb).toHaveBeenCalledWith(1)
})
