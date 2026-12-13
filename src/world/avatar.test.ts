import { Mesh, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { Avatar, BB, HIP, SHIN_M, THIGH_M, type AvatarInput } from './avatar'
import { pedalPosition } from './avatarMath'
import { createDisposalLedger } from './disposalLedger.test-util'

const base: AvatarInput = {
  pose: { x: 0, y: 0, z: 0, headingRad: 0 },
  gradePct: 0, curvaturePerM: 0, speedMs: 0, cadenceRpm: null, dtS: 0.1,
}

function run(avatar: Avatar, input: Partial<AvatarInput>, steps: number) {
  for (let i = 0; i < steps; i++) avatar.update({ ...base, ...input })
}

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
    a.update({ ...base, pose: { ...base.pose, headingRad: Math.PI / 2 } })
    const f = fwd(a)
    expect(f.x).toBeCloseTo(1, 6)
    expect(f.y).toBeCloseTo(0, 6)
    expect(f.z).toBeCloseTo(0, 6)
    a.dispose()
  })

  it('pitches with grade', () => {
    const a = new Avatar()
    run(a, { gradePct: 10 }, 50)
    expect(Math.abs(fwd(a).y - 0.0995)).toBeLessThan(0.002)
    run(a, { gradePct: -10 }, 50)
    expect(Math.abs(fwd(a).y + 0.0995)).toBeLessThan(0.002)
    a.dispose()
  })

  it('leans into turns', () => {
    const a = new Avatar()
    run(a, { curvaturePerM: 0.01, speedMs: 10 }, 50)
    expect(Math.abs(up(a).x - 0.1519)).toBeLessThan(0.003)
    const b = new Avatar()
    run(b, { curvaturePerM: -0.01, speedMs: 10 }, 50)
    expect(Math.abs(up(b).x + 0.1519)).toBeLessThan(0.003)
    a.dispose()
    b.dispose()
  })

  it('spins wheels and crank', () => {
    const a = new Avatar()
    a.update({ ...base, speedMs: 10, dtS: 0.1 })
    expect(a.object.getObjectByName('wheelFront')!.rotation.x).toBeCloseTo(-2.9412, 3)
    expect(a.object.getObjectByName('wheelRear')!.rotation.x).toBeCloseTo(-2.9412, 3)
    a.update({ ...base, cadenceRpm: 90, dtS: 0.5 })
    expect(a.object.getObjectByName('crank')!.rotation.x).toBeCloseTo(-4.7124, 3)
    const angle = a.crankAngle
    a.update({ ...base, cadenceRpm: null })
    expect(a.crankAngle).toBe(angle)
    a.dispose()
  })

  it('keeps the feet on the pedals with bones of constant length', () => {
    const a = new Avatar()
    let maxReach = 0
    for (let deg = 0; deg < 360; deg += 5) {
      const b = new Avatar()
      // 1 rpm for dt = deg/6 s advances the crank by exactly deg degrees
      b.update({ ...base, cadenceRpm: 1, dtS: deg / 6 })
      const j = b.joints
      const pr = pedalPosition(b.crankAngle, BB)
      const pl = pedalPosition(b.crankAngle + Math.PI, BB)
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
      pose: { x: NaN, y: NaN, z: NaN, headingRad: NaN },
      gradePct: NaN, curvaturePerM: NaN, speedMs: NaN, cadenceRpm: NaN, dtS: NaN,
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
