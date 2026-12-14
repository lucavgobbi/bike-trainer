import { describe, expect, it } from 'vitest'
import { BUILT_IN_WORKOUTS } from './builtins'
import { hashSeed, workoutRoad, workoutRoadPoints } from './road'
import { totalDurationS } from './timeline'

const bearing = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.atan2((b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat)

describe('workout road', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(workoutRoadPoints(7, 3000)).toEqual(workoutRoadPoints(7, 3000))
    expect(workoutRoadPoints(7, 3000)).not.toEqual(workoutRoadPoints(8, 3000))
    expect(hashSeed('a')).toBe(hashSeed('a'))
    expect(hashSeed('a')).not.toBe(hashSeed('b'))
  })

  it('keeps every grade within ±4 % across many seeds', () => {
    for (let seed = 0; seed < 40; seed++) {
      const grades = workoutRoad({ ...BUILT_IN_WORKOUTS[0], id: `w${seed}` }).samples.map((s) => s.gradePct)
      expect(Math.max(...grades)).toBeLessThanOrEqual(4)
      expect(Math.min(...grades)).toBeGreaterThanOrEqual(-4)
    }
  })

  it('bends gently: at most 2° per 25 m', () => {
    const pts = workoutRoadPoints(3, 20_000)
    for (let i = 2; i < pts.length; i++) {
      const turn = Math.abs(bearing(pts[i - 1], pts[i]) - bearing(pts[i - 2], pts[i - 1])) * (180 / Math.PI)
      expect(turn).toBeLessThanOrEqual(2.05)
    }
  })

  it('is long enough: duration × 20 m/s + 2 km', () => {
    for (const w of BUILT_IN_WORKOUTS) {
      const route = workoutRoad(w)
      expect(route.lengthM).toBeGreaterThanOrEqual(totalDurationS(w) * 20 + 2000 - 25)
      expect(route.name).toBe(w.name)
    }
    expect(workoutRoadPoints(1, 5000).length).toBeGreaterThanOrEqual(5000 / 25)
  })
})
