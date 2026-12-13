import { describe, expect, it } from 'vitest'
import { RiderMotion, damp, dampAngle, predictDistance, wrapAngle, type Pace } from './motion'

describe('damp / dampAngle / wrapAngle', () => {
  it('damps exponentially', () => {
    expect(damp(0, 10, 0.1, 0.25)).toBeCloseTo(3.2968, 4)
    expect(damp(3, 10, 0, 0.25)).toBe(3)
    expect(damp(3, 10, 0.1, 0)).toBe(10)
    expect(damp(3, 10, NaN, 0.25)).toBe(3)
  })
  it('is framerate independent', () => {
    const once = damp(0, 10, 0.1, 0.25)
    const twice = damp(damp(0, 10, 0.05, 0.25), 10, 0.05, 0.25)
    expect(twice).toBeCloseTo(once, 12)
  })
  it('wraps angles', () => {
    expect(wrapAngle((3 * Math.PI) / 2)).toBeCloseTo(-Math.PI / 2, 12)
    expect(wrapAngle(Math.PI)).toBeCloseTo(Math.PI, 12)
    expect(wrapAngle(-Math.PI)).toBeCloseTo(Math.PI, 12)
  })
  it('damps angles the short way', () => {
    expect(dampAngle(3.0, -3.0, 0.1, 0.25)).toBeCloseTo(3.0934, 4)
    expect(dampAngle(0, Math.PI / 2, 0.1, 0.4)).toBeCloseTo(0.3475, 4)
  })
})

describe('predictDistance', () => {
  const p: Pace = { distanceM: 100, speedMs: 10, atMs: 1000 }
  it('extrapolates, capped at 0.6 s', () => {
    expect(predictDistance(p, 1100)).toBeCloseTo(101, 9)
    expect(predictDistance(p, 2000)).toBeCloseTo(106, 9)
    expect(predictDistance(p, 500)).toBe(100)
  })
  it('ignores bad speed', () => {
    expect(predictDistance({ ...p, speedMs: NaN }, 1100)).toBe(100)
    expect(predictDistance({ ...p, speedMs: -3 }, 1100)).toBe(100)
  })
})

describe('RiderMotion', () => {
  it('follows the fixture sequence and never goes back', () => {
    const m = new RiderMotion(4000)
    m.reset(100)
    const p: Pace = { distanceM: 100, speedMs: 10, atMs: 0 }
    expect(m.update(p, 100, 0.1)).toBeCloseTo(100.6321, 3)
    expect(m.update(p, 200, 0.1)).toBeCloseTo(101.4968, 3)
    expect(m.update(p, 300, 0.1)).toBeCloseTo(102.447, 3)
    expect(m.update({ distanceM: 101, speedMs: 0, atMs: 300 }, 400, 0.1)).toBeGreaterThanOrEqual(102.447 - 1e-3)
    expect(m.update({ distanceM: 0, speedMs: 0, atMs: 400 }, 500, 0.1)).toBe(0)
    expect(m.justReset).toBe(true)
    m.update({ distanceM: 0, speedMs: 0, atMs: 500 }, 600, 0.1)
    expect(m.justReset).toBe(false)
  })

  it('clamps to the route length', () => {
    const m = new RiderMotion(100)
    m.reset(99.9)
    let atMs = 0
    for (let i = 0; i < 50; i++) {
      atMs = i * 100
      const d = m.update({ distanceM: m.distanceM, speedMs: 20, atMs }, atMs + 100, 0.1)
      expect(d).toBeLessThanOrEqual(100)
    }
    expect(m.distanceM).toBeCloseTo(100, 3)
  })

  it('handles null pace and setLength', () => {
    const m = new RiderMotion(100)
    m.reset(80)
    expect(m.update(null, 0, 0.1)).toBe(80)
    m.setLength(50)
    expect(m.distanceM).toBe(50)
    expect(m.update(null, 0, 0.1)).toBe(50)
    expect(m.update({ distanceM: 80, speedMs: 10, atMs: 0 }, 100, 0.1)).toBeLessThanOrEqual(50)
  })

  function simulate(lateEverySecond: boolean): number[] {
    const m = new RiderMotion(4000)
    const speed = 10
    const frameMs = 1000 / 60
    const shown: number[] = []
    let pace: Pace = { distanceM: 0, speedMs: speed, atMs: 0 }
    let tickIndex = 0
    let nextTickMs = 250
    for (let t = frameMs; t <= 10_000; t += frameMs) {
      const lateMs = lateEverySecond && tickIndex % 2 === 1 ? 40 : 0
      if (t >= nextTickMs + lateMs) {
        pace = { distanceM: (nextTickMs / 1000) * speed, speedMs: speed, atMs: nextTickMs + lateMs }
        tickIndex++
        nextTickMs += 250
      }
      shown.push(m.update(pace, t, frameMs / 1000))
    }
    return shown
  }

  it('is smooth at 60 fps with 4 Hz snapshots', () => {
    const shown = simulate(false)
    for (let i = 31; i < shown.length; i++) {
      const delta = shown[i] - shown[i - 1]
      expect(delta).toBeGreaterThanOrEqual(0)
      expect(Math.abs(delta - 0.1667)).toBeLessThan(0.01)
    }
  })

  it('stays bounded with late snapshots', () => {
    const shown = simulate(true)
    for (let i = 1; i < shown.length; i++) {
      const delta = shown[i] - shown[i - 1]
      expect(delta).toBeGreaterThanOrEqual(0)
      expect(delta).toBeLessThanOrEqual(0.5)
    }
  })
})
