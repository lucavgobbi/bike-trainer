import { Mesh, type ShaderMaterial } from 'three'
import { describe, expect, it, vi } from 'vitest'

// Count every Vector3 that code importing 'three' constructs (three's own internals are not counted).
const counter = vi.hoisted(() => ({ vector3: 0 }))
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>()
  class CountingVector3 extends actual.Vector3 {
    constructor(x?: number, y?: number, z?: number) {
      super(x, y, z)
      counter.vector3++
    }
  }
  return { ...actual, Vector3: CountingVector3 }
})

import { createDisposalLedger } from '../../disposalLedger.test-util'
import { Avatar } from '../retro90s/avatar' // tests may cross engines; the engines themselves may not
import { ModernMaterials } from './materials'
import { ModernRider } from './rider'
import { waterfront } from './themes/waterfront'
import { recordingCanvas } from './testing'
import { createTextures } from './textures'

function make() {
  const textures = createTextures(1, recordingCanvas())
  const materials = new ModernMaterials(textures, waterfront)
  return { textures, materials, rider: new ModernRider(materials) }
}

const poses = [
  { x: 0, y: 0, z: 0, headingRad: 0, pitchRad: 0, leanRad: 0, crankRad: 0, wheelRad: 0 },
  { x: 3, y: 1, z: -40, headingRad: 0.7, pitchRad: 0.08, leanRad: 0.2, crankRad: 1.3, wheelRad: 2 },
  { x: -9, y: 5, z: 12, headingRad: -2, pitchRad: -0.1, leanRad: -0.3, crankRad: 3.9, wheelRad: 5 },
  { x: 0, y: 0, z: 0, headingRad: 0, pitchRad: 0, leanRad: 0, crankRad: 5.9, wheelRad: 6 },
]

describe('ModernRider', () => {
  it('joints match the 90s avatar for the same pose', () => {
    const { rider, materials, textures } = make()
    const avatar = new Avatar()
    for (const pose of poses) {
      rider.update(pose)
      avatar.update(pose)
      for (const key of Object.keys(avatar.joints) as (keyof typeof avatar.joints)[]) {
        expect(rider.joints[key].distanceTo(avatar.joints[key]), key).toBeLessThan(1e-6)
      }
      expect(rider.object.position.distanceTo(avatar.object.position)).toBeLessThan(1e-9)
      expect(rider.object.rotation.y).toBeCloseTo(avatar.object.rotation.y, 9)
      expect(rider.object.rotation.x).toBeCloseTo(avatar.object.rotation.x, 9)
      expect(rider.object.rotation.z).toBeCloseTo(avatar.object.rotation.z, 9)
    }
    avatar.dispose()
    rider.dispose()
    materials.dispose()
    textures.dispose()
  })

  it('feet follow the pedals: the left foot is half a turn behind the right', () => {
    const { rider, materials, textures } = make()
    rider.update(poses[0])
    expect(rider.joints.footR.y).toBeGreaterThan(rider.joints.footL.y) // crank at 0: right pedal on top
    rider.dispose()
    materials.dispose()
    textures.dispose()
  })

  it('constructs no Vector3 per update after warm-up', () => {
    const { rider, materials, textures } = make()
    const pose = { ...poses[1] }
    for (let i = 0; i < 10; i++) rider.update(pose)
    const before = counter.vector3
    for (let i = 0; i < 100; i++) {
      pose.x += 0.1
      pose.crankRad += 0.2
      pose.wheelRad += 0.1
      rider.update(pose)
    }
    expect(counter.vector3 - before).toBe(0)
    rider.dispose()
    materials.dispose()
    textures.dispose()
  })

  it('keeps every mesh unscaled so outlines are even', () => {
    const { rider, materials, textures } = make()
    rider.update(poses[1])
    rider.object.traverse((o) => {
      expect([o.scale.x, o.scale.y, o.scale.z]).toEqual([1, 1, 1])
    })
    rider.dispose()
    materials.dispose()
    textures.dispose()
  })

  it('every body mesh casts a shadow; outlines cast none; thin parts get a thinner outline than the body', () => {
    const { rider, materials, textures } = make()
    const body = materials.get('outlineRider') as ShaderMaterial
    const thin = materials.get('outlineRiderThin') as ShaderMaterial
    const thinParents = new Set<string>()
    const meshes: Mesh[] = []
    rider.object.traverse((o) => {
      if (o instanceof Mesh) meshes.push(o)
    })
    const outlines = meshes.filter((o) => o.name === 'outline')
    const bodies = meshes.filter((o) => o.name !== 'outline')
    for (const o of outlines) {
      expect(o.castShadow).toBe(false)
      expect([body, thin]).toContain(o.material)
    }
    for (const o of outlines.filter((x) => x.material === thin)) thinParents.add(o.parent!.name || o.parent!.parent!.name)
    for (const o of bodies) expect(o.castShadow).toBe(true)
    expect(bodies.length).toBeGreaterThanOrEqual(10)
    // the frame (tubes of 0.018 m) and the tyres are thin-outlined; torso, head, helmet and thigh keep the body outline
    expect(thin.uniforms.thickness.value).toBeLessThanOrEqual(0.018 * 0.4)
    expect(body.uniforms.thickness.value).toBeGreaterThan(thin.uniforms.thickness.value)
    const frame = rider.object.getObjectByName('frame') as Mesh
    expect(frame.children[0].name).toBe('outline')
    expect((frame.children[0] as Mesh).material).toBe(thin)
    for (const wheel of ['wheelFront', 'wheelRear']) {
      const tyre = rider.object.getObjectByName(wheel)!.children[0] as Mesh
      expect((tyre.children[0] as Mesh).material).toBe(thin)
    }
    let bodyOutlined = 0
    rider.object.traverse((o) => {
      if (o.name === 'outline' && (o as Mesh).material === body) bodyOutlined++
    })
    expect(bodyOutlined).toBeGreaterThanOrEqual(4) // upper body, head, helmet, two thighs
    rider.dispose()
    materials.dispose()
    textures.dispose()
  })

  it('dispose frees every geometry once and the shared materials are freed with their owner', () => {
    const { rider, materials, textures } = make()
    const ledger = createDisposalLedger()
    rider.update(poses[1])
    ledger.observe(rider.object)
    expect(ledger.geometriesSeen).toBeGreaterThanOrEqual(10)
    rider.dispose()
    rider.dispose()
    expect(ledger.undisposedGeometries()).toBe(0)
    expect(ledger.geometryDisposeEvents()).toBe(ledger.geometriesSeen)
    expect(rider.object.parent).toBeNull()
    ledger.observe(rider.object)
    materials.dispose()
    expect(ledger.materialsDisposed()).toBe(ledger.materialsSeen)
    textures.dispose()
  })
})
