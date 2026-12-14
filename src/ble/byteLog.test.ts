import { expect, test, vi } from 'vitest'
import { ByteLog, type ByteLogEntry } from './byteLog'

const entry = (t: number): ByteLogEntry => ({
  t,
  device: 'd',
  direction: 'in',
  characteristic: 'c',
  hex: '00',
})

test('keeps only the last N entries, oldest first', () => {
  const log = new ByteLog(3)
  for (let i = 1; i <= 5; i++) log.add(entry(i))
  expect(log.entries().map((e) => e.t)).toEqual([3, 4, 5])
})

test('clear empties the log and notifies', () => {
  const log = new ByteLog()
  const cb = vi.fn<() => void>()
  const off = log.onChange(cb)
  log.add(entry(1))
  log.clear()
  expect(log.entries()).toEqual([])
  expect(cb).toHaveBeenCalledTimes(2)
  off()
  log.add(entry(2))
  expect(cb).toHaveBeenCalledTimes(2)
})
