import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ControlPointError, ControlPointQueue } from './controlPointQueue'

const dv = (b: number[]) => new DataView(new Uint8Array(b).buffer)
const flush = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function setup() {
  const write = vi.fn<(b: Uint8Array) => Promise<void>>(async () => {})
  return { write, q: new ControlPointQueue(write) }
}

test('second command is not written until the first is answered', async () => {
  const { write, q } = setup()
  const p1 = q.send(new Uint8Array([0x00]))
  const p2 = q.send(new Uint8Array([0x07]))
  await flush()
  expect(write).toHaveBeenCalledTimes(1)
  q.handleResponse(dv([0x80, 0x00, 0x01]))
  await expect(p1).resolves.toEqual({ requestOpCode: 0, result: 'success' })
  await flush()
  expect(write).toHaveBeenCalledTimes(2)
  q.handleResponse(dv([0x80, 0x07, 0x01]))
  await expect(p2).resolves.toMatchObject({ result: 'success' })
})

test('a refusal rejects with ControlPointError and does not deadlock', async () => {
  const { write, q } = setup()
  const p1 = q.send(new Uint8Array([0x00]))
  const rejection = p1.catch((e: unknown) => e)
  q.handleResponse(dv([0x80, 0x00, 0x05]))
  expect(await rejection).toMatchObject({
    name: 'ControlPointError',
    requestOpCode: 0,
    result: 'controlNotPermitted',
  })
  expect((await p1.catch((e) => e)) instanceof ControlPointError).toBe(true)

  const p2 = q.send(new Uint8Array([0x07]))
  await flush()
  expect(write).toHaveBeenCalledTimes(2)
  q.handleResponse(dv([0x80, 0x07, 0x01]))
  await expect(p2).resolves.toMatchObject({ result: 'success' })
})

test('no response → timeout after 3000 ms, next command is written', async () => {
  const { write, q } = setup()
  const p1 = q.send(new Uint8Array([0x05, 0xc8, 0x00]))
  const p2 = q.send(new Uint8Array([0x07]))
  const a1 = p1.catch((e: unknown) => e)
  await vi.advanceTimersByTimeAsync(2999)
  expect(write).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(await a1).toMatchObject({ result: 'timeout', requestOpCode: 5 })
  expect(write).toHaveBeenCalledTimes(2)
  q.handleResponse(dv([0x80, 0x07, 0x01]))
  await expect(p2).resolves.toMatchObject({ result: 'success' })
})

test('a late response after a timeout does not resolve the next command', async () => {
  const { q } = setup()
  const p1 = q.send(new Uint8Array([0x05, 0xc8, 0x00]))
  const a1 = p1.catch((e: unknown) => e)
  const p2 = q.send(new Uint8Array([0x07]))
  await vi.advanceTimersByTimeAsync(3000)
  expect(await a1).toMatchObject({ result: 'timeout' })
  let settled = false
  p2.then(() => (settled = true), () => (settled = true))
  q.handleResponse(dv([0x80, 0x05, 0x01])) // late answer to the timed-out command
  await flush()
  expect(settled).toBe(false)
  q.handleResponse(dv([0x80, 0x07, 0x01]))
  await expect(p2).resolves.toMatchObject({ requestOpCode: 7 })
})

test('reset rejects in-flight and queued commands, and the queue keeps working', async () => {
  const { write, q } = setup()
  const p1 = q.send(new Uint8Array([0x00]))
  const p2 = q.send(new Uint8Array([0x07]))
  const a1 = p1.catch((e: unknown) => e)
  const a2 = p2.catch((e: unknown) => e)
  q.reset()
  expect(await a1).toBeInstanceOf(ControlPointError)
  expect(await a2).toBeInstanceOf(ControlPointError)
  expect(write).toHaveBeenCalledTimes(1) // the queued command was never written
  const p3 = q.send(new Uint8Array([0x00]))
  await flush()
  expect(write).toHaveBeenCalledTimes(2)
  q.handleResponse(dv([0x80, 0x00, 0x01]))
  await expect(p3).resolves.toMatchObject({ result: 'success' })
})

test('a failing write rejects and moves on', async () => {
  const write = vi
    .fn<(b: Uint8Array) => Promise<void>>()
    .mockRejectedValueOnce(new Error('gatt'))
    .mockResolvedValue(undefined)
  const q = new ControlPointQueue(write)
  const p1 = q.send(new Uint8Array([0x00]))
  const a1 = p1.catch((e: unknown) => e)
  const p2 = q.send(new Uint8Array([0x07]))
  expect(await a1).toBeInstanceOf(ControlPointError)
  await flush()
  expect(write).toHaveBeenCalledTimes(2)
  q.handleResponse(dv([0x80, 0x07, 0x01]))
  await expect(p2).resolves.toMatchObject({ result: 'success' })
})
