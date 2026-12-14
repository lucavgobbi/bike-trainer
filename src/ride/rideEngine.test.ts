import { describe, expect, it } from 'vitest'
import { buildRoute } from '../route/profile'
import type { GpxPoint } from '../route/types'
import { RideEngine } from './rideEngine'

function line(n: number, dLat: number, ele: (i: number) => number | null): GpxPoint[] {
  return Array.from({ length: n }, (_, i) => ({ lat: i * dLat, lon: 0, eleM: ele(i) }))
}
const P = { totalMassKg: 84 }
const climb = () => buildRoute('climb', line(11, 0.0009, (i) => 100 + 5 * i))
const flat = () => buildRoute('flat', line(6, 0.0009, () => 100))

describe('RideEngine', () => {
  it('rides a 5% climb at 200 W', () => {
    const e = new RideEngine(climb())
    for (let i = 0; i < 240; i++) e.step(0.25, 200, P)
    expect(e.state.distanceM).toBeGreaterThan(0)
    expect(e.state.speedMs).toBeGreaterThan(0)
    expect(e.state.elapsedS).toBeCloseTo(60, 6)
    expect(e.state.gradePct).toBeGreaterThan(4.5)
    expect(e.state.gradePct).toBeLessThan(5.5)
  })

  it('distance is the integral of speed', () => {
    const e = new RideEngine(climb())
    let sum = 0
    for (let i = 0; i < 40; i++) {
      const before = e.state.speedMs
      e.step(0.25, 200, P)
      sum += ((before + e.state.speedMs) / 2) * 0.25
    }
    expect(e.state.distanceM).toBeGreaterThan(sum * 0.98)
    expect(e.state.distanceM).toBeLessThan(sum * 1.02)
  })

  it('bounds the step and ignores NaN or negative dt', () => {
    const a = new RideEngine(climb())
    const b = new RideEngine(climb())
    a.step(60, 200, P)
    b.step(2, 200, P)
    expect(a.state).toEqual(b.state)
    expect(a.state.elapsedS).toBeCloseTo(2, 6)
    const c = new RideEngine(climb())
    const before = c.state
    c.step(NaN, 200, P)
    c.step(-1, 200, P)
    expect(c.state).toEqual(before)
  })

  it('finishes exactly at the route end and then stops', () => {
    const route = flat()
    const e = new RideEngine(route)
    for (let i = 0; i < 2000 && !e.state.finished; i++) e.step(0.25, 400, P)
    expect(e.state.finished).toBe(true)
    expect(e.state.distanceM).toBe(route.lengthM)
    const done = e.state
    e.step(1, 400, P)
    expect(e.state).toEqual(done)
  })

  it('pause zeroes speed and freezes state until resume', () => {
    const e = new RideEngine(climb())
    e.step(2, 300, P)
    expect(e.state.speedMs).toBeGreaterThan(0)
    e.pause()
    expect(e.state.speedMs).toBe(0)
    const paused = e.state
    e.step(1, 300, P)
    expect(e.state).toEqual(paused)
    e.resume()
    e.step(1, 300, P)
    expect(e.state.distanceM).toBeGreaterThan(paused.distanceM)
  })

  it('null, NaN and negative power behave like 0 W with finite state', () => {
    const run = (w: number | null) => {
      const e = new RideEngine(climb())
      e.step(1, 200, P)
      for (let i = 0; i < 8; i++) e.step(0.25, w, P)
      return e.state
    }
    const zero = run(0)
    for (const w of [null, NaN, -50]) {
      const s = run(w)
      expect(s).toEqual(zero)
      const nonFinite = Object.entries(s)
        .filter(([, v]) => typeof v === 'number' && !Number.isFinite(v))
        .map(([k]) => k)
      expect(nonFinite).toEqual([])
    }
  })

  it('holdAtEnd clamps at the end of the road and never finishes', () => {
    const road = flat()
    const e = new RideEngine(road, { holdAtEnd: true })
    for (let i = 0; i < 2000; i++) e.step(0.25, 400, P)
    expect(e.state.distanceM).toBe(road.lengthM)
    expect(e.state.finished).toBe(false)
    expect(e.state.speedMs).toBe(0)
    expect(e.state.elapsedS).toBeCloseTo(500, 6) // time keeps counting
  })
})
