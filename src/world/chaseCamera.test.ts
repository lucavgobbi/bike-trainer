import { describe, expect, it } from 'vitest'
import { initChaseCamera, stepChaseCamera, type RiderPose } from './chaseCamera'
import { wrapAngle } from './motion'

function mulberry32(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const origin: RiderPose = { x: 0, y: 0, z: 0, headingRad: 0 }

describe('chase camera', () => {
  it('starts behind the rider', () => {
    expect(initChaseCamera(origin)).toEqual({ yawRad: 0, baseY: 0 })
  })

  it('unclamped step', () => {
    const { state, view } = stepChaseCamera(initChaseCamera(origin), { ...origin, headingRad: 0.3 }, 0.1)
    expect(state.yawRad).toBeCloseTo(0.0664, 4)
    expect(view.position.x).toBeCloseTo(-0.3979, 3)
    expect(view.position.y).toBeCloseTo(2.2, 3)
    expect(view.position.z).toBeCloseTo(5.9868, 3)
    expect(view.lookAt.x).toBeCloseTo(0.2652, 3)
    expect(view.lookAt.y).toBeCloseTo(1, 3)
    expect(view.lookAt.z).toBeCloseTo(-3.9912, 3)
  })

  it('clamped step', () => {
    const { view } = stepChaseCamera(initChaseCamera(origin), { ...origin, headingRad: Math.PI / 2 }, 0.1)
    expect(view.position.x).toBeCloseTo(-4.952, 3)
    expect(view.position.y).toBeCloseTo(2.2, 3)
    expect(view.position.z).toBeCloseTo(3.3879, 3)
    expect(view.lookAt.x).toBeCloseTo(3.3013, 3)
    expect(view.lookAt.y).toBeCloseTo(1, 3)
    expect(view.lookAt.z).toBeCloseTo(-2.2586, 3)
  })

  it('softens a height jump', () => {
    const { state, view } = stepChaseCamera(initChaseCamera(origin), { ...origin, y: 10 }, 0.1)
    expect(state.baseY).toBeCloseTo(2.8347, 3)
    expect(view.position.y).toBeCloseTo(5.0347, 3)
  })

  it('keeps 6 m behind the rider and finite over random frames', () => {
    const rnd = mulberry32(7)
    let s = initChaseCamera(origin)
    for (let i = 0; i < 600; i++) {
      const r: RiderPose = { x: rnd() * 1000, y: rnd() * 50, z: rnd() * 1000, headingRad: (rnd() - 0.5) * 2 * Math.PI }
      const out = stepChaseCamera(s, r, 1 / 60)
      s = out.state
      expect(Math.hypot(out.view.position.x - r.x, out.view.position.z - r.z)).toBeCloseTo(6, 9)
      for (const v of [...Object.values(out.view.position), ...Object.values(out.view.lookAt), s.yawRad, s.baseY]) {
        expect(Number.isFinite(v)).toBe(true)
      }
    }
  })

  it('limits the yaw lag after a heading jump of π', () => {
    const { state } = stepChaseCamera(initChaseCamera(origin), { ...origin, headingRad: Math.PI }, 1 / 60)
    expect(Math.abs(wrapAngle(state.yawRad - Math.PI))).toBeCloseTo(0.6, 9)
  })

  it('converges on a constant heading', () => {
    let s = initChaseCamera(origin)
    const r: RiderPose = { ...origin, headingRad: 1 }
    for (let i = 0; i < 1200; i++) s = stepChaseCamera(s, r, 1 / 60).state
    expect(Math.abs(s.yawRad - 1)).toBeLessThan(1e-3)
  })
})
