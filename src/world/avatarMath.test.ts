import { describe, expect, it } from 'vitest'
import { advanceCrank, advanceWheel, leanRad, pedalPosition, pitchRad, solveKnee } from './avatarMath'

describe('advanceCrank', () => {
  it('advances and wraps', () => {
    expect(advanceCrank(0, 90, 0.5)).toBeCloseTo(4.7124, 4)
    expect(advanceCrank(advanceCrank(0, 90, 0.5), 90, 0.5)).toBeCloseTo(Math.PI, 4)
  })
  it('ignores bad input', () => {
    expect(advanceCrank(1, null, 0.5)).toBe(1)
    expect(advanceCrank(1, NaN, 0.5)).toBe(1)
    expect(advanceCrank(1, -10, 0.5)).toBe(1)
    expect(advanceCrank(1, 90, NaN)).toBe(1)
  })
  it('clamps to 200 rpm', () => {
    expect(advanceCrank(0, 400, 0.1)).toBeCloseTo(2.0944, 4)
  })
})

describe('advanceWheel', () => {
  it('spins with speed', () => {
    expect(advanceWheel(0, 10, 0.1)).toBeCloseTo(2.9412, 4)
    const w = advanceWheel(6, 10, 0.1)
    expect(w).toBeGreaterThanOrEqual(0)
    expect(w).toBeLessThan(2 * Math.PI)
  })
  it('stays put without valid speed', () => {
    expect(advanceWheel(1, 0, 0.1)).toBe(1)
    expect(advanceWheel(1, -3, 0.1)).toBe(1)
    expect(advanceWheel(1, NaN, 0.1)).toBe(1)
  })
})

describe('pitchRad / leanRad', () => {
  it('pitches with grade', () => {
    expect(pitchRad(10)).toBeCloseTo(0.099669, 6)
    expect(pitchRad(-20)).toBeCloseTo(-0.197396, 6)
    expect(pitchRad(NaN)).toBe(0)
  })
  it('leans into turns', () => {
    expect(leanRad(10, 0.01)).toBeCloseTo(0.15243, 5)
    expect(leanRad(10, -0.01)).toBeCloseTo(-0.15243, 5)
    expect(leanRad(0, 0.1)).toBe(0)
    expect(leanRad(30, 0.05)).toBeCloseTo(0.44, 9)
    expect(leanRad(NaN, 0.01)).toBe(0)
  })
})

describe('pedalPosition', () => {
  it('goes round the bottom bracket', () => {
    const bb = { x: 0, y: 0.3 }
    const top = pedalPosition(0, bb)
    expect(top.x).toBeCloseTo(0, 9)
    expect(top.y).toBeCloseTo(0.4725, 9)
    const front = pedalPosition(Math.PI / 2, bb)
    expect(front.x).toBeCloseTo(0.1725, 9)
    expect(front.y).toBeCloseTo(0.3, 9)
    const bottom = pedalPosition(Math.PI, bb)
    expect(bottom.x).toBeCloseTo(0, 9)
    expect(bottom.y).toBeCloseTo(0.1275, 9)
  })
})

describe('solveKnee', () => {
  it('bends forward', () => {
    const k = solveKnee({ x: 0, y: 0 }, { x: 0, y: -0.6 }, 0.42, 0.42)
    expect(k.x).toBeCloseTo(0.2939, 4)
    expect(k.y).toBeCloseTo(-0.3, 4)
  })
  it('keeps bone lengths', () => {
    const hip = { x: 0, y: 0 }
    const foot = { x: 0.2, y: -0.55 }
    const k = solveKnee(hip, foot, 0.42, 0.4)
    expect(k.x).toBeCloseTo(0.3745, 4)
    expect(k.y).toBeCloseTo(-0.1901, 4)
    expect(Math.hypot(k.x - hip.x, k.y - hip.y)).toBeCloseTo(0.42, 9)
    expect(Math.hypot(foot.x - k.x, foot.y - k.y)).toBeCloseTo(0.4, 9)
  })
  it('handles out of reach and degenerate feet', () => {
    const far = solveKnee({ x: 0, y: 0 }, { x: 0, y: -2 }, 0.42, 0.42)
    expect(Math.abs(far.x)).toBeLessThan(1e-3)
    expect(far.y).toBeCloseTo(-0.42, 3)
    const same = solveKnee({ x: 0, y: 0 }, { x: 0, y: 0 }, 0.42, 0.42)
    expect(Number.isFinite(same.x) && Number.isFinite(same.y)).toBe(true)
  })
})
