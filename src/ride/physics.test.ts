import { describe, expect, it } from 'vitest'
import {
  AIR_DENSITY,
  DEFAULT_CDA,
  DEFAULT_CRR,
  DRIVETRAIN_EFFICIENCY,
  GRAVITY,
  MAX_SPEED_MS,
  stepSpeed,
} from './physics'

const P = { totalMassKg: 84 }

function run(v0: number, power: number, grade: number, seconds: number, p = P): number {
  let v = v0
  for (let i = 0; i < Math.round(seconds / 0.1); i++) v = stepSpeed(v, power, grade, 0.1, p)
  return v
}

/** Steady-state speed (m/s): bisect η·P − F(v)·v = 0 on [0, 40]. */
function steady(power: number, grade: number, m = 84): number {
  const th = Math.atan(grade / 100)
  const f = (v: number) =>
    DRIVETRAIN_EFFICIENCY * power -
    (0.5 * AIR_DENSITY * DEFAULT_CDA * v * v + DEFAULT_CRR * m * GRAVITY * Math.cos(th) + m * GRAVITY * Math.sin(th)) * v
  let lo = 0
  let hi = 40
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2
    if (f(mid) > 0) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

const kmh = (v: number) => v * 3.6

describe('stepSpeed', () => {
  it('flat 200 W converges to the steady-state speed', () => {
    const v = run(0, 200, 0, 300)
    expect(Math.abs(v - steady(200, 0)) / steady(200, 0)).toBeLessThan(0.005)
    expect(kmh(v)).toBeGreaterThan(32)
    expect(kmh(v)).toBeLessThan(36)
  })

  it('8% climb at 250 W', () => {
    const v = run(0, 250, 8, 300)
    expect(Math.abs(v - steady(250, 8)) / steady(250, 8)).toBeLessThan(0.005)
    expect(kmh(v)).toBeGreaterThan(11.5)
    expect(kmh(v)).toBeLessThan(13)
  })

  it('accelerates down a -5% descent from a standstill', () => {
    const v = kmh(run(0, 0, -5, 300))
    expect(v).toBeGreaterThan(45)
    expect(v).toBeLessThan(55)
  })

  it('has momentum when coasting', () => {
    const a = run(10, 0, 0, 3)
    const b = run(10, 0, 0, 5)
    expect(a).toBeGreaterThan(9.0)
    expect(a).toBeLessThan(9.5)
    expect(b).toBeGreaterThan(8.5)
    expect(b).toBeLessThan(9.0)
    expect(a).toBeLessThan(10)
    expect(b).toBeLessThan(a)
  })

  it('does not overshoot steady state', () => {
    const limit = steady(1000, 0)
    let v = 0
    for (let i = 0; i < 1200; i++) {
      v = stepSpeed(v, 1000, 0, 0.1, P)
      expect(v).toBeLessThanOrEqual(limit * 1.02)
    }
    expect(Math.abs(v - limit) / limit).toBeLessThan(0.01)
  })

  it('never rolls backwards uphill', () => {
    let v = 0
    for (let i = 0; i < 100; i++) {
      v = stepSpeed(v, 0, 10, 0.1, P)
      expect(v).toBe(0)
    }
  })

  it('caps speed on a steep descent', () => {
    expect(run(0, 0, -10, 600)).toBeLessThanOrEqual(MAX_SPEED_MS)
  })

  it('sanitises garbage input', () => {
    const base = run(5, 0, 0, 2)
    expect(run(5, NaN, 0, 2)).toBe(base)
    expect(run(5, -300, 0, 2)).toBe(base)
    expect(run(5, 5000, 0, 2)).toBe(run(5, 2500, 0, 2))
    expect(run(5, 150, NaN, 2)).toBe(run(5, 150, 0, 2))
    expect(Number.isFinite(stepSpeed(NaN, NaN, NaN, 0.1, P))).toBe(true)
  })

  it('heavier rider climbs slower', () => {
    expect(run(0, 250, 8, 300, { totalMassKg: 110 })).toBeLessThan(run(0, 250, 8, 300, { totalMassKg: 79 }))
  })
})
