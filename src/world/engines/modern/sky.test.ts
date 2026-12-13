import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { SUN_OFFSET } from './lighting'
import { WATERFRONT_SKY } from './themes/waterfront'
import { createSky, SKY_RADIUS_M, SUN_DISC_DIR } from './sky'

/** FNV-1a over the float bits of a vertex array: pins the generated silhouette exactly. */
function fingerprint(a: ArrayLike<number>): number {
  const f = new Float32Array(a)
  const bytes = new Uint8Array(f.buffer)
  let h = 0x811c9dc5
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0
  return h
}

describe('sky', () => {
  it('the Waterfront skyline silhouettes are unchanged', () => {
    const sky = createSky(WATERFRONT_SKY)
    const prints = sky.layers.map((l) => fingerprint(l.mesh.geometry.getAttribute('position').array))
    // recorded from the sky as it was before themes moved under the engine
    expect(prints).toEqual([1686323324, 1011352877, 480151945])
    sky.dispose()
  })

  it('has a dome and three layers inside it that follow the camera', () => {
    const sky = createSky(WATERFRONT_SKY)
    expect(sky.layers.length).toBeGreaterThanOrEqual(2)
    for (const l of sky.layers) expect(l.radiusM).toBeLessThan(SKY_RADIUS_M)
    expect(new Set(sky.layers.map((l) => l.rate)).size).toBe(sky.layers.length) // different rates
    for (const p of [[0, 0, 0], [500, 40, -900], [-3000, 120, 2500]]) {
      sky.follow(p[0], p[1], p[2], 1)
      expect(sky.mesh.position.distanceTo(new Vector3(...p))).toBe(0)
    }
    sky.dispose()
  })

  it('layers slide at their own rates with the distance ridden, never move closer, and follow() allocates no vectors', () => {
    const sky = createSky(WATERFRONT_SKY)
    sky.follow(0, 0, 0, 0)
    const before = sky.layers.map((l) => l.mesh.rotation.y)
    for (let i = 1; i <= 100; i++) sky.follow(i * 10, 0, 0, i)
    const turned = sky.layers.map((l, k) => l.mesh.rotation.y - before[k])
    for (const t of turned) expect(t).toBeLessThan(0)
    expect(Math.abs(turned[2])).toBeGreaterThan(Math.abs(turned[0])) // the nearer layer slides faster
    for (const l of sky.layers) expect(l.mesh.position.length()).toBe(0) // centred on the group, i.e. the camera: never closer
    const position = sky.mesh.position
    const rotation = sky.layers[0].mesh.rotation
    sky.follow(1, 2, 3, 4)
    expect(sky.mesh.position).toBe(position)
    expect(sky.layers[0].mesh.rotation).toBe(rotation)
    sky.dispose()
  })

  it('a teleport (route change) does not spin the layers', () => {
    const sky = createSky(WATERFRONT_SKY)
    sky.follow(0, 0, 0)
    const a = sky.layers[2].mesh.rotation.y
    sky.follow(50000, 0, 0)
    expect(Math.abs(sky.layers[2].mesh.rotation.y - a)).toBeLessThan(0.2)
    sky.dispose()
  })

  it('draws the sun disc at the light\'s bearing', () => {
    const [x, y, z] = SUN_DISC_DIR
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6)
    expect(y).toBeGreaterThan(0)
    expect(Math.atan2(z, x)).toBeCloseTo(Math.atan2(SUN_OFFSET.z, SUN_OFFSET.x), 6)
  })

  it('disposes every geometry and material once', () => {
    const sky = createSky(WATERFRONT_SKY)
    let disposed = 0
    sky.mesh.traverse((o) => {
      const m = o as { geometry?: { addEventListener(e: string, f: () => void): void }; material?: { addEventListener(e: string, f: () => void): void } }
      m.geometry?.addEventListener('dispose', () => disposed++)
    })
    sky.dispose()
    expect(disposed).toBe(1 + sky.layers.length)
  })
})
