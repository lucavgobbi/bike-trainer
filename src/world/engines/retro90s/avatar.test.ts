import { Mesh, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { Avatar, BB, HIP, SHIN_M, THIGH_M, type AvatarPose } from './avatar'
import { pedalPosition } from '../../avatarMath'
import { createDisposalLedger } from '../../disposalLedger.test-util'

const base: AvatarPose = { x: 0, y: 0, z: 0, headingRad: 0, pitchRad: 0, leanRad: 0, crankRad: 0, wheelRad: 0 }

const fwd = (a: Avatar) => new Vector3(0, 0, -1).applyQuaternion(a.object.quaternion)
const up = (a: Avatar) => new Vector3(0, 1, 0).applyQuaternion(a.object.quaternion)

describe('Avatar', () => {
  it('has the named parts and a small triangle budget', () => {
    const a = new Avatar()
    for (const n of ['wheelFront', 'wheelRear', 'crank', 'rider']) expect(a.object.getObjectByName(n)).toBeDefined()
    let tris = 0
    a.object.traverse((o) => {
      if (o instanceof Mesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.getAttribute('position').count) / 3
    })
    expect(tris).toBeLessThanOrEqual(3000)
    a.dispose()
  })

  it('disposes every geometry and material exactly once', () => {
    const a = new Avatar()
    const ledger = createDisposalLedger()
    ledger.observe(a.object)
    expect(ledger.geometriesSeen).toBeGreaterThan(0)
    expect(ledger.materialsSeen).toBeGreaterThan(0)
    a.dispose()
    a.dispose()
    expect(ledger.geometriesDisposed()).toBe(ledger.geometriesSeen)
    expect(ledger.geometryDisposeEvents()).toBe(ledger.geometriesSeen)
    expect(ledger.materialsDisposed()).toBe(ledger.materialsSeen)
    expect(ledger.materialDisposeEvents()).toBe(ledger.materialsSeen)
    expect(ledger.undisposedGeometries()).toBe(0)
  })

  it('faces the heading', () => {
    const a = new Avatar()
    a.update({ ...base, headingRad: Math.PI / 2 })
    const f = fwd(a)
    expect(f.x).toBeCloseTo(1, 6)
    expect(f.y).toBeCloseTo(0, 6)
    expect(f.z).toBeCloseTo(0, 6)
    a.dispose()
  })

  it('places the rider where it is told, with no smoothing of its own', () => {
    const a = new Avatar()
    a.update({ ...base, x: 1, y: 2, z: 3, pitchRad: 0.1, leanRad: 0.2 })
    expect(a.object.position.toArray()).toEqual([1, 2, 3])
    expect(a.object.rotation.x).toBe(0.1)
    expect(a.object.rotation.z).toBe(-0.2)
    a.update({ ...base })
    expect(a.object.rotation.x).toBe(0)
    expect(a.object.rotation.z).toBe(-0)
    a.dispose()
  })

  it('pitches with the pose', () => {
    const a = new Avatar()
    a.update({ ...base, pitchRad: Math.atan(0.1) })
    expect(fwd(a).y).toBeCloseTo(0.0995, 4)
    a.update({ ...base, pitchRad: -Math.atan(0.1) })
    expect(fwd(a).y).toBeCloseTo(-0.0995, 4)
    a.dispose()
  })

  it('leans with the pose', () => {
    const a = new Avatar()
    a.update({ ...base, leanRad: 0.1527 })
    expect(up(a).x).toBeCloseTo(Math.sin(0.1527), 6)
    a.update({ ...base, leanRad: -0.1527 })
    expect(up(a).x).toBeCloseTo(-Math.sin(0.1527), 6)
    a.dispose()
  })

  it('spins wheels and crank', () => {
    const a = new Avatar()
    a.update({ ...base, wheelRad: 2.9412 })
    expect(a.object.getObjectByName('wheelFront')!.rotation.x).toBeCloseTo(-2.9412, 3)
    expect(a.object.getObjectByName('wheelRear')!.rotation.x).toBeCloseTo(-2.9412, 3)
    a.update({ ...base, crankRad: 4.7124 })
    expect(a.object.getObjectByName('crank')!.rotation.x).toBeCloseTo(-4.7124, 3)
    a.dispose()
  })

  it('keeps the feet on the pedals with bones of constant length', () => {
    const a = new Avatar()
    let maxReach = 0
    for (let deg = 0; deg < 360; deg += 5) {
      const b = new Avatar()
      const crankRad = (deg * Math.PI) / 180
      b.update({ ...base, crankRad })
      const j = b.joints
      const pr = pedalPosition(crankRad, BB)
      const pl = pedalPosition(crankRad + Math.PI, BB)
      expect(j.footR.distanceTo(new Vector3(0, pr.y, -pr.x))).toBeLessThan(1e-6)
      expect(j.footL.distanceTo(new Vector3(0, pl.y, -pl.x))).toBeLessThan(1e-6)
      for (const [hip, knee, foot] of [[j.hipR, j.kneeR, j.footR], [j.hipL, j.kneeL, j.footL]]) {
        expect(Math.abs(knee.distanceTo(hip) - THIGH_M)).toBeLessThan(1e-6)
        expect(Math.abs(foot.distanceTo(knee) - SHIN_M)).toBeLessThan(1e-6)
        expect(knee.z).toBeLessThan((hip.z + foot.z) / 2)
        maxReach = Math.max(maxReach, hip.distanceTo(foot))
      }
      b.dispose()
    }
    expect(maxReach).toBeLessThanOrEqual(0.97 * (THIGH_M + SHIN_M))
    expect(Math.hypot(HIP.x - BB.x, HIP.y - BB.y)).toBeGreaterThan(0)
    a.dispose()
  })

  it('never produces NaN', () => {
    const a = new Avatar()
    a.update({
      x: NaN, y: NaN, z: NaN, headingRad: NaN, pitchRad: NaN, leanRad: NaN, crankRad: NaN, wheelRad: NaN,
    })
    const values = [
      ...a.object.position.toArray(), a.object.rotation.x, a.object.rotation.y, a.object.rotation.z,
      ...Object.values(a.joints).flatMap((v) => v.toArray()),
    ]
    for (const v of values) expect(Number.isFinite(v)).toBe(true)
    a.object.traverse((o) => {
      for (const v of [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()]) expect(Number.isFinite(v)).toBe(true)
    })
    a.dispose()
  })
})
