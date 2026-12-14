import { describe, expect, it, vi } from 'vitest'
import type { TrainerDevice } from '../devices/types'
import { ERG_EASY_W, ERG_MAX_W, ErgSender } from './ergSender'

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

function makeFake(status = 'connected') {
  const writes: { w: number; at: number }[] = []
  const sims: number[] = []
  let now = 0
  const fake = {
    status,
    setTargetPower: vi.fn<(w: number) => Promise<void>>((w) => {
      writes.push({ w, at: now })
      return Promise.resolve()
    }),
    setSimulation: vi.fn<(g: number) => Promise<void>>((g) => {
      sims.push(g)
      return Promise.resolve()
    }),
  }
  return { fake, writes, sims, setNow: (t: number) => (now = t), trainer: fake as unknown as TrainerDevice }
}

/** Drive update() once per `stepMs` of fake time. */
async function run(erg: ErgSender, h: ReturnType<typeof makeFake>, target: number, fromMs: number, toMs: number, stepMs = 250) {
  for (let t = fromMs; t <= toMs; t += stepMs) {
    h.setNow(t)
    erg.update(target, t)
    await flush()
  }
}

describe('ErgSender', () => {
  it('rises 50 W per second from the easy-spin base, one write per second', async () => {
    const h = makeFake()
    const erg = new ErgSender(h.trainer)
    erg.rebase(null)
    await run(erg, h, 300, 0, 6000)
    expect(h.writes.map((x) => x.w)).toEqual([100, 150, 200, 250, 300])
    expect(h.writes.map((x) => x.at)).toEqual([0, 1000, 2000, 3000, 4000])
    expect(erg.lastSentW).toBe(300)
  })

  it('rebases from the trainer power', async () => {
    const h = makeFake()
    const erg = new ErgSender(h.trainer)
    erg.rebase(180)
    await run(erg, h, 300, 0, 3000)
    expect(h.writes.map((x) => x.w)).toEqual([230, 280, 300])
  })

  it('sends falls at once, even inside the interval', async () => {
    const h = makeFake()
    const erg = new ErgSender(h.trainer)
    erg.rebase(300)
    h.setNow(0)
    erg.update(301, 0)
    await flush()
    h.setNow(100)
    erg.update(ERG_EASY_W, 100)
    await flush()
    expect(h.writes).toEqual([{ w: 301, at: 0 }, { w: 50, at: 100 }])
  })

  it('clamps to 0..1500 W and ignores NaN', async () => {
    const h = makeFake()
    const erg = new ErgSender(h.trainer)
    erg.rebase(1480)
    erg.update(5000, 0)
    await flush()
    erg.update(NaN, 2000)
    erg.update(Infinity - Infinity, 2000)
    expect(h.writes.map((x) => x.w)).toEqual([ERG_MAX_W])
    erg.update(-40, 2100)
    await flush()
    expect(h.writes.map((x) => x.w)).toEqual([ERG_MAX_W, 0])
  })

  it('rounds to 1 W and skips unchanged values', async () => {
    const h = makeFake()
    const erg = new ErgSender(h.trainer)
    erg.rebase(100)
    erg.update(120.4, 0)
    await flush()
    erg.update(120.2, 1000)
    await flush()
    expect(h.writes.map((x) => x.w)).toEqual([120])
  })

  it('does nothing while the trainer is not connected', async () => {
    const h = makeFake('disconnected')
    const erg = new ErgSender(h.trainer)
    erg.update(200, 0)
    expect(h.fake.setTargetPower).not.toHaveBeenCalled()
  })

  it('retries from the old level when a write fails', async () => {
    const h = makeFake()
    h.fake.setTargetPower.mockRejectedValueOnce(new Error('busy'))
    const erg = new ErgSender(h.trainer)
    erg.rebase(100)
    erg.update(200, 0)
    await flush()
    expect(erg.lastSentW).toBeNull()
    erg.update(200, 500)
    expect(h.fake.setTargetPower).toHaveBeenCalledTimes(1) // inside the interval
    erg.update(200, 1000)
    await flush()
    expect(h.writes.map((x) => x.w)).toEqual([150])
  })

  it('free and release go to SIM 0 %', async () => {
    const h = makeFake()
    const erg = new ErgSender(h.trainer)
    await erg.free()
    await erg.release()
    expect(h.sims).toEqual([0, 0])
  })

  it('always sends the first write after a rebase, even when it equals the rebase level', async () => {
    const h = makeFake()
    const erg = new ErgSender(h.trainer)
    erg.rebase(150)
    await run(erg, h, 150, 0, 2000)
    expect(h.writes.map((x) => x.w)).toEqual([150]) // once: afterwards it is engaged
    erg.rebase(null)
    await run(erg, h, 50, 3000, 4000)
    expect(h.writes.map((x) => x.w)).toEqual([150, 50])
  })

  it('leaving a free step at exactly the target engages ERG again', async () => {
    const h = makeFake()
    const erg = new ErgSender(h.trainer)
    erg.rebase(null)
    await run(erg, h, 100, 0, 0)
    await erg.free()
    erg.rebase(150)
    await run(erg, h, 150, 2000, 2000)
    expect(h.writes.map((x) => x.w)).toEqual([100, 150])
  })

  it('hold writes at once, ignoring the rise limit and interval', async () => {
    const h = makeFake()
    const erg = new ErgSender(h.trainer)
    erg.rebase(0)
    h.setNow(0)
    erg.update(50, 0)
    await flush()
    h.setNow(100)
    erg.hold(50, 100) // same value, inside the interval: still written
    erg.hold(40, 100)
    await flush()
    expect(h.writes).toEqual([{ w: 50, at: 0 }, { w: 50, at: 100 }, { w: 40, at: 100 }])
    erg.hold(NaN, 200)
    await flush()
    expect(h.writes).toHaveLength(3)
  })

  it('writes never overlap: a fall waits for the rise in flight', async () => {
    let open = 0
    let maxOpen = 0
    const order: number[] = []
    const releases: (() => void)[] = []
    const trainer = {
      status: 'connected',
      setSimulation: vi.fn<() => Promise<void>>(() => Promise.resolve()),
      setTargetPower: vi.fn<(w: number) => Promise<void>>((w) => {
        open++
        maxOpen = Math.max(maxOpen, open)
        order.push(w)
        return new Promise<void>((resolve) => releases.push(() => { open--; resolve() }))
      }),
    } as unknown as TrainerDevice
    const erg = new ErgSender(trainer)
    erg.rebase(100)
    erg.update(300, 0) // rise to 150, in flight
    await flush()
    erg.update(60, 100) // fall while the rise is in flight
    await flush()
    expect(order).toEqual([150])
    releases[0]()
    await flush()
    expect(order).toEqual([150, 60])
    releases[1]()
    await flush()
    expect(maxOpen).toBe(1)
  })

  it('a failed fall is retried only after the interval', async () => {
    const h = makeFake()
    const erg = new ErgSender(h.trainer)
    erg.rebase(300)
    h.fake.setTargetPower.mockRejectedValueOnce(new Error('busy'))
    erg.update(50, 0)
    await flush()
    erg.update(50, 250)
    erg.update(50, 500)
    await flush()
    expect(h.fake.setTargetPower).toHaveBeenCalledTimes(1)
    h.setNow(1000)
    erg.update(50, 1000)
    await flush()
    expect(h.writes).toEqual([{ w: 50, at: 1000 }])
  })

  it('never rises more than 50 W, never rises twice within a second (random targets)', async () => {
    let seed = 12345
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    for (let round = 0; round < 20; round++) {
      const h = makeFake()
      const erg = new ErgSender(h.trainer)
      erg.rebase(null)
      let t = 0
      for (let i = 0; i < 300; i++) {
        t += 50 + Math.floor(rand() * 1500)
        h.setNow(t)
        erg.update(rand() < 0.1 ? rand() * 3000 - 200 : rand() * 450, t)
        await flush()
      }
      expect(h.writes.length).toBeGreaterThan(10)
      const rises = h.writes
        .map((cur, k) => ({ w: cur.w, at: cur.at, prevW: k === 0 ? ERG_EASY_W : h.writes[k - 1].w, prevAt: k === 0 ? -Infinity : h.writes[k - 1].at }))
        .filter((r) => r.w > r.prevW)
      for (const r of rises) {
        expect(r.w - r.prevW).toBeLessThanOrEqual(50)
        expect(r.at - r.prevAt).toBeGreaterThanOrEqual(1000)
      }
    }
  })
})
