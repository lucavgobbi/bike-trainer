import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { backoffMs, Reconnector, type ConnectionStatus } from './reconnector'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

test('backoffMs', () => {
  expect(backoffMs(0)).toBe(1000)
  expect(backoffMs(3)).toBe(8000)
  expect(backoffMs(10)).toBe(30000)
})

test('start connects; a first-attempt failure rethrows and ends disconnected', async () => {
  const ok = new Reconnector(async () => {})
  const seen: ConnectionStatus[] = []
  ok.onStatus((s) => seen.push(s))
  await ok.start()
  expect(seen).toEqual(['connecting', 'connected'])

  const bad = new Reconnector(async () => {
    throw new Error('nope')
  })
  await expect(bad.start()).rejects.toThrow('nope')
  expect(bad.status).toBe('disconnected')
})

test('reconnects with backoff after an unexpected drop (+1000, +3000, +7000 ms)', async () => {
  const attempts: number[] = []
  let calls = 0
  const t0 = Date.now()
  const connectOnce = vi.fn<() => Promise<void>>(async () => {
    calls++
    if (calls === 1) return // initial start
    attempts.push(Date.now() - t0)
    if (calls < 4) throw new Error('still away')
  })
  const r = new Reconnector(connectOnce)
  await r.start()
  const seen: ConnectionStatus[] = []
  r.onStatus((s) => seen.push(s))

  r.handleDisconnect()
  expect(r.status).toBe('reconnecting')
  await vi.advanceTimersByTimeAsync(7000)
  expect(attempts).toEqual([1000, 3000, 7000])
  expect(seen).toEqual(['reconnecting', 'connected'])
  expect(r.status).toBe('connected')
})

test('stop() while reconnecting cancels further attempts', async () => {
  const connectOnce = vi.fn<() => Promise<void>>(async () => {})
  const r = new Reconnector(connectOnce)
  await r.start()
  connectOnce.mockRejectedValue(new Error('away'))
  r.handleDisconnect()
  await vi.advanceTimersByTimeAsync(1000) // first retry fails
  expect(connectOnce).toHaveBeenCalledTimes(2)
  r.stop()
  expect(r.status).toBe('disconnected')
  await vi.advanceTimersByTimeAsync(60000)
  expect(connectOnce).toHaveBeenCalledTimes(2)
  expect(r.status).toBe('disconnected')
})

test('stop() during an in-flight reconnect attempt does not flip status back to connected', async () => {
  let release!: () => void
  const connectOnce = vi
    .fn<() => Promise<void>>()
    .mockResolvedValueOnce(undefined)
    .mockImplementationOnce(() => new Promise<void>((res) => (release = res)))
  const r = new Reconnector(connectOnce)
  await r.start()
  r.handleDisconnect()
  await vi.advanceTimersByTimeAsync(1000)
  r.stop()
  release()
  await vi.advanceTimersByTimeAsync(0)
  expect(r.status).toBe('disconnected')
})
