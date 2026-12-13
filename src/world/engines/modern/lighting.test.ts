import { Scene } from 'three'
import { describe, expect, it } from 'vitest'
import { createLighting, LIGHT_BASIS, SHADOW_SOFTNESS_TEXELS, SHADOW_TEXEL_M } from './lighting'

const pos = (a: number, b: number, c: number) => {
  const { x, y, z } = LIGHT_BASIS
  return [x.x * a + y.x * b + z.x * c, x.y * a + y.y * b + z.y * c, x.z * a + y.z * b + z.z * c] as const
}

function centre(follow: (x: number, y: number, z: number) => void, sunPos: { x: number; y: number; z: number }, p: readonly number[]) {
  follow(p[0], p[1], p[2])
  return [sunPos.x, sunPos.y, sunPos.z]
}

describe('shadow setup', () => {
  it('has soft edges from the PCF radius, and a texel no coarser than 0.12 m', () => {
    const lighting = createLighting(new Scene())
    expect(lighting.sun.shadow.radius).toBe(SHADOW_SOFTNESS_TEXELS)
    expect(lighting.sun.shadow.camera.right - lighting.sun.shadow.camera.left).toBeGreaterThanOrEqual(120)
    expect(SHADOW_TEXEL_M).toBeLessThanOrEqual(0.12)
    expect(lighting.sun.shadow.mapSize.x).toBe(1024)
    lighting.dispose()
  })

  it('does not push a lit white surface past 1.0 (no tone mapping)', () => {
    const lighting = createLighting(new Scene())
    // toon: albedo/π × (sun × top band 1.0 + hemisphere)
    expect((lighting.sun.intensity + lighting.hemisphere.intensity) / Math.PI).toBeLessThanOrEqual(1.0)
    lighting.dispose()
  })
})

describe('shadow camera snapping', () => {
  it('has an orthonormal light basis', () => {
    const { x, y, z } = LIGHT_BASIS
    const dot = (a: typeof x, b: typeof x) => a.x * b.x + a.y * b.y + a.z * b.z
    expect(dot(x, x)).toBeCloseTo(1)
    expect(dot(y, y)).toBeCloseTo(1)
    expect(dot(z, z)).toBeCloseTo(1)
    expect(dot(x, y)).toBeCloseTo(0)
    expect(dot(x, z)).toBeCloseTo(0)
    expect(dot(y, z)).toBeCloseTo(0)
  })

  it('two rider positions within one texel give the same shadow camera position', () => {
    const lighting = createLighting(new Scene())
    const k = 1000
    const a = centre(lighting.follow, lighting.sun.position, pos((k + 0.1) * SHADOW_TEXEL_M, (k + 0.1) * SHADOW_TEXEL_M, 30))
    const b = centre(lighting.follow, lighting.sun.position, pos((k + 0.4) * SHADOW_TEXEL_M, (k - 0.3) * SHADOW_TEXEL_M, 30))
    b.forEach((v, i) => expect(v).toBeCloseTo(a[i], 9)) // equal up to float rounding of the depth component
    const c = centre(lighting.follow, lighting.sun.position, pos((k + 1.1) * SHADOW_TEXEL_M, (k + 0.1) * SHADOW_TEXEL_M, 30))
    expect(Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2])).toBeGreaterThan(SHADOW_TEXEL_M / 2)
    lighting.dispose()
  })

  it('still follows depth exactly and keeps the sun offset', () => {
    const lighting = createLighting(new Scene())
    lighting.follow(10, 5, -20)
    const t = lighting.sun.target.position
    const depth = (v: { x: number; y: number; z: number }) => v.x * LIGHT_BASIS.z.x + v.y * LIGHT_BASIS.z.y + v.z * LIGHT_BASIS.z.z
    expect(depth(t)).toBeCloseTo(depth({ x: 10, y: 5, z: -20 }), 6)
    expect(Math.hypot(t.x - 10, t.y - 5, t.z + 20)).toBeLessThan(SHADOW_TEXEL_M * 2)
    lighting.dispose()
  })
})
