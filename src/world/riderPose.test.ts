import { describe, expect, it } from 'vitest'
import { MAX_LEAN_RAD, pitchRad } from './avatarMath'
import { RiderPose, type RiderPoseInput } from './riderPose'

const base: RiderPoseInput = { gradePct: 0, curvaturePerM: 0, speedMs: 0, cadenceRpm: null, dtS: 0.1 }
const run = (pose: RiderPose, input: Partial<RiderPoseInput>, steps: number) => {
  for (let i = 0; i < steps; i++) pose.update({ ...base, ...input })
}

describe('RiderPose', () => {
  it('starts at zero and reset() returns to it', () => {
    const p = new RiderPose()
    expect([p.crankRad, p.wheelRad, p.pitchRad, p.leanRad]).toEqual([0, 0, 0, 0])
    run(p, { gradePct: 8, speedMs: 6, curvaturePerM: 0.01, cadenceRpm: 80 }, 5)
    p.reset()
    expect([p.crankRad, p.wheelRad, p.pitchRad, p.leanRad]).toEqual([0, 0, 0, 0])
  })

  it('advances the crank 1.5 turns per second at 90 rpm', () => {
    const p = new RiderPose()
    p.update({ ...base, cadenceRpm: 90, dtS: 0.5 })
    expect(p.crankRad).toBeCloseTo(0.75 * 2 * Math.PI, 9)
  })

  it('holds the crank when coasting (null cadence)', () => {
    const p = new RiderPose()
    p.update({ ...base, cadenceRpm: 60, dtS: 0.1 })
    const angle = p.crankRad
    p.update({ ...base, cadenceRpm: null })
    expect(p.crankRad).toBe(angle)
  })

  it('spins the wheel with speed', () => {
    const p = new RiderPose()
    p.update({ ...base, speedMs: 10, dtS: 0.1 })
    expect(p.wheelRad).toBeCloseTo(2.9412, 3)
  })

  it('pitch converges to the grade angle, from either side', () => {
    const p = new RiderPose()
    run(p, { gradePct: 10 }, 50)
    expect(p.pitchRad).toBeCloseTo(pitchRad(10), 3)
    run(p, { gradePct: -10 }, 50)
    expect(p.pitchRad).toBeCloseTo(pitchRad(-10), 3)
  })

  it('lean converges and clamps at the maximum', () => {
    const p = new RiderPose()
    run(p, { curvaturePerM: 0.01, speedMs: 10 }, 50)
    expect(p.leanRad).toBeCloseTo(0.1527, 2)
    run(p, { curvaturePerM: 0.2, speedMs: 20 }, 100)
    expect(p.leanRad).toBeCloseTo(MAX_LEAN_RAD, 3)
    expect(p.leanRad).toBeLessThanOrEqual(MAX_LEAN_RAD)
  })

  it('smooths: one step moves part of the way', () => {
    const p = new RiderPose()
    p.update({ ...base, gradePct: 10, dtS: 0.016 })
    expect(p.pitchRad).toBeGreaterThan(0)
    expect(p.pitchRad).toBeLessThan(pitchRad(10) / 2)
  })

  it('stays finite with NaN inputs and ignores negative dt', () => {
    const p = new RiderPose()
    p.update({ gradePct: NaN, curvaturePerM: NaN, speedMs: NaN, cadenceRpm: NaN, dtS: NaN })
    for (const v of [p.crankRad, p.wheelRad, p.pitchRad, p.leanRad]) expect(Number.isFinite(v)).toBe(true)
    const q = new RiderPose()
    q.update({ ...base, gradePct: 10, speedMs: 10, cadenceRpm: 90, dtS: -1 })
    expect([q.crankRad, q.wheelRad, q.pitchRad, q.leanRad]).toEqual([0, 0, 0, 0])
  })
})
