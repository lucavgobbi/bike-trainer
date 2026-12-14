import { describe, expect, it, vi } from 'vitest'
import type { TrainerDevice } from '../devices/types'
import { GradeSender } from './gradeSender'

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

function makeFake(status = 'connected') {
  const calls: number[] = []
  const fake = {
    status,
    setSimulation: vi.fn<(g: number) => Promise<void>>((g) => {
      calls.push(g)
      return Promise.resolve()
    }),
  }
  return { fake, calls, trainer: fake as unknown as TrainerDevice }
}

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((r) => (resolve = r))
  return { promise, resolve }
}

describe('GradeSender', () => {
  it('begin sends a 0% baseline and later updates ramp', async () => {
    const { calls, trainer } = makeFake()
    const s = new GradeSender(trainer)
    expect(s.lastSentPct).toBeNull()
    expect(await s.begin(0)).toBe(true)
    expect(calls).toEqual([0])
    expect(s.lastSentPct).toBe(0)
  })

  it('sends no route grade before the baseline succeeded', async () => {
    const { calls, trainer } = makeFake()
    const s = new GradeSender(trainer)
    s.update(8, 100, 0) // no baseline yet: only the 0% baseline goes out
    await flush()
    expect(calls).toEqual([0])
  })

  it('slews 2 points per second and rate-limits', async () => {
    const { calls, trainer } = makeFake()
    const s = new GradeSender(trainer)
    await s.begin(0)
    s.update(12, 100, 1000)
    await flush()
    expect(calls).toEqual([0, 2])
    s.update(12, 100, 1500)
    await flush()
    expect(calls).toEqual([0, 2])
    s.update(12, 100, 2000)
    await flush()
    s.update(12, 100, 3000)
    await flush()
    expect(calls).toEqual([0, 2, 4, 6])
  })

  it('never jumps on a 40% wall', async () => {
    const { calls, trainer } = makeFake()
    const s = new GradeSender(trainer)
    await s.begin(0)
    const times: number[] = [0]
    for (let t = 250; t <= 30_000; t += 250) {
      const before = calls.length
      s.update(40, 100, t)
      await flush()
      if (calls.length > before) times.push(t)
    }
    for (let i = 1; i < calls.length; i++) {
      expect(Math.abs(calls[i] - calls[i - 1])).toBeLessThanOrEqual(2)
      expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(1000)
    }
    expect(Math.max(...calls)).toBeLessThanOrEqual(20)
    expect(calls[calls.length - 1]).toBe(20)
  })

  it('scales by difficulty', async () => {
    const a = makeFake()
    const s = new GradeSender(a.trainer)
    await s.begin(0)
    for (let t = 1000; t <= 10_000; t += 1000) {
      s.update(10, 50, t)
      await flush()
    }
    expect(a.calls[a.calls.length - 1]).toBe(5)

    const b = makeFake()
    const z = new GradeSender(b.trainer)
    await z.begin(0)
    for (let t = 1000; t <= 10_000; t += 1000) {
      z.update(10, 0, t)
      await flush()
    }
    expect(b.calls).toEqual([0])
  })

  it('descents bottom out at -10', async () => {
    const { calls, trainer } = makeFake()
    const s = new GradeSender(trainer)
    await s.begin(0)
    for (let t = 1000; t <= 12_000; t += 1000) {
      s.update(-15, 100, t)
      await flush()
    }
    expect(calls[calls.length - 1]).toBe(-10)
    expect(Math.min(...calls)).toBe(-10)
  })

  it('treats NaN as 0 and ignores tiny changes', async () => {
    const { calls, trainer } = makeFake()
    const s = new GradeSender(trainer)
    await s.begin(0)
    s.update(NaN, 100, 1000)
    await flush()
    expect(calls).toEqual([0])
    for (let t = 1000; t <= 4000; t += 1000) {
      s.update(5, 100, t)
      await flush()
    }
    expect(s.lastSentPct).toBe(5)
    const n = calls.length
    s.update(5.2, 100, 6000)
    await flush()
    expect(calls.length).toBe(n)
    s.update(5.4, 100, 7000)
    await flush()
    expect(calls.length).toBe(n + 1)
  })

  it('retries the baseline after a rejection', async () => {
    const { fake, calls, trainer } = makeFake()
    fake.setSimulation.mockImplementationOnce(() => Promise.reject(new Error('no')))
    const s = new GradeSender(trainer)
    expect(await s.begin(0)).toBe(false)
    expect(s.lastSentPct).toBeNull()
    s.update(8, 100, 500)
    await flush()
    expect(calls).toEqual([])
    s.update(8, 100, 1000)
    await flush()
    expect(calls).toEqual([0])
    s.update(8, 100, 2000)
    await flush()
    expect(calls).toEqual([0, 2])
  })

  it('picks up the baseline once a reconnecting trainer is connected', async () => {
    const { fake, calls, trainer } = makeFake('reconnecting')
    const s = new GradeSender(trainer)
    expect(await s.begin(0)).toBe(false)
    expect(calls).toEqual([])
    fake.status = 'connected'
    s.update(8, 100, 100)
    await flush()
    expect(calls).toEqual([0])
    s.update(8, 100, 1100)
    await flush()
    s.update(8, 100, 2100)
    await flush()
    expect(calls).toEqual([0, 2, 4])
  })

  it('survives a failure after the baseline', async () => {
    const { fake, calls, trainer } = makeFake()
    const s = new GradeSender(trainer)
    await s.begin(0)
    fake.setSimulation.mockImplementationOnce(() => Promise.reject(new Error('no')))
    s.update(8, 100, 1000)
    await flush()
    expect(s.lastSentPct).toBe(0)
    s.update(8, 100, 1500)
    await flush()
    expect(calls).toEqual([0])
    s.update(8, 100, 2000)
    await flush()
    expect(s.lastSentPct).toBe(2)
  })

  it('allows one write in flight', async () => {
    const { fake, trainer } = makeFake()
    const s = new GradeSender(trainer)
    await s.begin(0)
    const d = deferred()
    fake.setSimulation.mockImplementationOnce(() => d.promise)
    s.update(8, 100, 1000)
    s.update(8, 100, 2500)
    s.update(8, 100, 4000)
    await flush()
    expect(fake.setSimulation).toHaveBeenCalledTimes(2)
    d.resolve()
    await flush()
    s.update(8, 100, 5000)
    await flush()
    expect(fake.setSimulation).toHaveBeenCalledTimes(3)
  })

  it('pauses while reconnecting and resumes from the last value', async () => {
    const { fake, calls, trainer } = makeFake()
    const s = new GradeSender(trainer)
    await s.begin(0)
    s.update(8, 100, 1000)
    await flush()
    fake.status = 'reconnecting'
    s.update(8, 100, 2000)
    await flush()
    expect(calls).toEqual([0, 2])
    fake.status = 'connected'
    s.update(8, 100, 3000)
    await flush()
    expect(calls).toEqual([0, 2, 4])
  })

  it('release sends 0 after the in-flight write and never rejects', async () => {
    const { fake, calls, trainer } = makeFake()
    const s = new GradeSender(trainer)
    await s.begin(0)
    const d = deferred()
    fake.setSimulation.mockImplementationOnce((g: number) => {
      calls.push(g)
      return d.promise
    })
    s.update(8, 100, 1000)
    await flush()
    const r = s.release()
    await flush()
    expect(calls).toEqual([0, 2])
    d.resolve()
    await r
    expect(calls).toEqual([0, 2, 0])

    fake.setSimulation.mockImplementation(() => Promise.reject(new Error('gone')))
    await expect(s.release()).resolves.toBeUndefined()
  })
})
